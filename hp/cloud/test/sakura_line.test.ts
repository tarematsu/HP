import { describe, expect, it, vi } from "vitest";
import {
  estimateNeurons, extractClefRoute, extractLine,
  flushWorkersAiLogBuffer, generateSakuraLine,
  parseSakuraLine, pendingWorkersAiLogCount,
  readWorkersAiUsage, recordWorkersAiLog, redactLogText,
  validWorkersAiUsage, WORKERS_AI_LOG_PREFIX,
} from "../src/sakura_line";
import type { Env } from "../src/sources";

// Sakura/Felis one-liners via Workers AI (2026-12-27):
// allowlisted models only, bounded prompt, thinking off,
// usage-based neuron estimate for the daily budget.

const MESSAGES = [
  { role: "system", content: "あなたはサクラ。" },
  { role: "user", content: "フェリスの発話: 大好きだよ。" },
];

function fakeEnv(result: unknown, seen: unknown[]): Env {
  return {
    AI: {
      run: async (model: string, inputs: unknown) => {
        seen.push({ model, inputs });
        return result;
      },
    },
  } as unknown as Env;
}

function post(body: unknown): Request {
  return new Request("https://example.com/v1/sakura-line", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("sakura line", () => {
  it("parses defaults and clamps max_tokens", () => {
    const parsed = parseSakuraLine({
      messages: MESSAGES, max_tokens: 9999,
    });
    expect(parsed?.model).toBe("@cf/google/gemma-4-26b-a4b-it");
    expect(parsed?.maxTokens).toBe(160);
    expect(parseSakuraLine({
      messages: MESSAGES, model: "@cf/evil/model",
    })).toBeNull();
    expect(parseSakuraLine({ messages: [] })).toBeNull();
    expect(parseSakuraLine({
      messages: [{ role: "tool", content: "x" }],
    })).toBeNull();
  });

  it("estimates neurons from the pricing rates", () => {
    // 1500 in / 50 out on glm-4.7-flash.
    expect(estimateNeurons(
      "@cf/zai-org/glm-4.7-flash", 1500, 50))
      .toBeCloseTo(10.07, 2);
    expect(estimateNeurons(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast", 1500, 50))
      .toBeGreaterThan(50);
  });

  it("extracts response and choices shapes, strips think", () => {
    expect(extractLine({ response: "まあ、悪くないね。\n次" }))
      .toBe("まあ、悪くないね。");
    expect(extractLine({ choices: [{ message: {
      content: "<think>考え中</think>あら、速いじゃない。",
    } }] })).toBe("あら、速いじゃない。");
    expect(extractLine({})).toBe("");
  });

  it("runs the model with thinking off and reports usage",
    async () => {
      const seen: unknown[] = [];
      const env = fakeEnv({
        response: "まあ、二人の空気、悪くないね。",
        usage: { prompt_tokens: 1500, completion_tokens: 20 },
      }, seen);
      const res = await generateSakuraLine(
        post({ messages: MESSAGES, temperature: 0.9 }), env);
      expect(res.status).toBe(200);
      const body = await res.json() as Record<string, unknown>;
      expect(body.line).toBe("まあ、二人の空気、悪くないね。");
      expect(body.neurons_est).toBeCloseTo(14.18, 2);
      const call = seen[0] as {
        model: string;
        inputs: Record<string, unknown>;
      };
      expect(call.model).toBe("@cf/google/gemma-4-26b-a4b-it");
      expect(call.inputs.chat_template_kwargs)
        .toEqual({ enable_thinking: false });
      expect(call.inputs.max_tokens).toBe(80);
    });

  it("persists day neurons to R2 for the app header",
    async () => {
      const store = new Map<string, string>();
      const env = {
        AI: {
          run: async () => ({
            response: "まあ、悪くないね。",
            usage: { prompt_tokens: 1500,
              completion_tokens: 20 },
          }),
        },
        DATA_BUCKET: {
          get: async (key: string) => {
            const value = store.get(key);
            return value === undefined ? null
              : { text: async () => value };
          },
          put: async (key: string, value: string) => {
            store.set(key, value);
          },
        },
      } as unknown as Env;
      const res = await generateSakuraLine(
        post({ messages: MESSAGES }), env);
      expect(res.status).toBe(200);
      const body = await res.json() as
        Record<string, unknown>;
      const usage = await readWorkersAiUsage(env);
      expect(usage?.neurons).toBeCloseTo(
        Number(body.neurons_est), 2);
      expect(usage?.limit).toBe(10000);
      expect(body.workers_ai_day_neurons)
        .toBeCloseTo(Number(body.neurons_est), 2);
      expect(validWorkersAiUsage({
        day: "2026-12-27", neurons: -1,
      })).toBeNull();
    });

  it("clef route mode decides workers vs muse", async () => {
    expect(parseSakuraLine({ clef_route: "富士山の高さは？" })
      ?.clefRoute).toBe("富士山の高さは？");
    expect(parseSakuraLine({ clef_route: "" })).toBeNull();
    expect(extractClefRoute({ answers: { route: {
      choice: "workers", confidence: 0.93,
      probabilities: { workers: 0.97, muse: 0.03 },
    } } })?.route).toBe("workers");
    expect(extractClefRoute({ result: { answers: { route: {
      choice: "muse", confidence: 0.6,
      probabilities: { workers: 0.4, muse: 0.6 },
    } } } })?.confidence).toBe(0.6);
    expect(extractClefRoute({})).toBeNull();
    const seen: unknown[] = [];
    const env = fakeEnv({ answers: { route: {
      choice: "workers", confidence: 0.93,
      probabilities: { workers: 0.97, muse: 0.03 },
    } } }, seen);
    const res = await generateSakuraLine(
      post({ clef_route: "富士山の高さは？" }), env);
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.route).toBe("workers");
    expect(body.confidence).toBe(0.93);
    expect((seen[0] as { model: string }).model)
      .toBe("@cf/cloudflare/clef-flash");
  });

  it("batches all logs to R2 every 100 entries",
    async () => {
      const store = new Map<string, string>();
      const env = {
        AI: {
          run: async (model: string) => model.includes("clef")
            ? { answers: { route: {
                choice: "workers", confidence: 0.93,
                probabilities: { workers: 0.97, muse: 0.03 },
              } } }
            : { response: "3776メートルだよ。",
                usage: { prompt_tokens: 100,
                  completion_tokens: 10 } },
        },
        DATA_BUCKET: {
          get: async (key: string) => {
            const value = store.get(key);
            return value === undefined ? null
              : { text: async () => value };
          },
          put: async (key: string, value: string) => {
            store.set(key, value);
          },
        },
      } as unknown as Env;
      const gen = await generateSakuraLine(post({
        messages: [
          { role: "system", content: "あなたはフェリス。" },
          { role: "user", content: "富士山の高さは？" },
        ],
        log_kind: "workers-main-felis", full: true,
      }), env);
      expect(gen.status).toBe(200);
      const route = await generateSakuraLine(
        post({ clef_route: "富士山の高さは？" }), env);
      expect(route.status).toBe(200);
      // Buffered, not written per call.
      expect([...store.keys()].filter(
        (k) => k.startsWith(WORKERS_AI_LOG_PREFIX)))
        .toHaveLength(0);
      expect(pendingWorkersAiLogCount())
        .toBeGreaterThanOrEqual(2);
      await flushWorkersAiLogBuffer(env);
      const batches = [...store.entries()]
        .filter(([k]) => k.startsWith(WORKERS_AI_LOG_PREFIX));
      expect(batches).toHaveLength(1);
      expect(batches[0]?.[0]).toContain("/batch-");
      const parsedBatch = JSON.parse(
        batches[0]?.[1] ?? "[]") as Record<string, unknown>[];
      const logs = parsedBatch
        .filter((l) => l.kind === "workers-main-felis"
          || l.kind === "route-clef");
      expect(logs).toHaveLength(2);
      const main = logs.find(
        (l) => l.kind === "workers-main-felis");
      expect(main?.input).toBe("富士山の高さは？");
      expect(main?.output).toBe("3776メートルだよ。");
      const decision = logs.find(
        (l) => l.kind === "route-clef");
      expect(decision?.route).toBe("workers");
      expect(decision?.confidence).toBe(0.93);
      // Sakura kinds store output only, never the prompt.
      await generateSakuraLine(post({
        messages: MESSAGES, log_kind: "sakura-tsukkomi",
      }), env);
      await flushWorkersAiLogBuffer(env);
      const sakura = [...store.entries()]
        .filter(([k]) => k.startsWith(WORKERS_AI_LOG_PREFIX))
        .flatMap(([, v]) => {
          const rows = JSON.parse(v) as Record<string, unknown>[];
          return rows;
        })
        .find((l) => l.kind === "sakura-tsukkomi");
      expect(sakura?.output).toBe("3776メートルだよ。");
      expect(sakura?.input).toBeUndefined();
      expect(parseSakuraLine({
        messages: MESSAGES, log_kind: "BAD KIND!",
      })?.logKind).toBe("unknown");
      expect(redactLogText("abc12345 を見て"))
        .toBe("[redacted]");
      expect(redactLogText("富士山の高さは？"))
        .toBe("富士山の高さは？");
    });

  it("flushes exactly at 100 buffered entries",
    async () => {
      const store = new Map<string, string>();
      const env = {
        DATA_BUCKET: {
          get: async () => null,
          put: async (key: string, value: string) => {
            store.set(key, value);
          },
        },
      } as unknown as Env;
      await flushWorkersAiLogBuffer(env);
      for (let i = 0; i < 99; i++) {
        await recordWorkersAiLog(env, {
          kind: "check", model: "m", ok: true,
          ms: 1, neurons: 0, output: "x" + i,
        });
      }
      expect(store.size).toBe(0);
      expect(pendingWorkersAiLogCount()).toBe(99);
      const key = await recordWorkersAiLog(env, {
        kind: "check", model: "m", ok: false,
        ms: 1, neurons: 0, error: "boom",
      });
      expect(key).toContain("/batch-");
      expect(key).toContain("-100-");
      expect(store.size).toBe(1);
      expect(pendingWorkersAiLogCount()).toBe(0);
      const batch = JSON.parse(
        [...store.values()][0] ?? "[]") as Record<string, unknown>[];
      expect(batch).toHaveLength(100);
      expect(batch[99]?.ok).toBe(false);
    });

  it("flushes an aged tail on the next record",
    async () => {
      const store = new Map<string, string>();
      const env = {
        DATA_BUCKET: {
          get: async () => null,
          put: async (key: string, value: string) => {
            store.set(key, value);
          },
        },
      } as unknown as Env;
      await flushWorkersAiLogBuffer(env);
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date("2026-12-29T00:00:00Z"));
        await recordWorkersAiLog(env, {
          kind: "check", model: "m", ok: true,
          ms: 1, neurons: 0, output: "old",
        });
        expect(store.size).toBe(0);
        vi.setSystemTime(new Date("2026-12-29T01:00:01Z"));
        const key = await recordWorkersAiLog(env, {
          kind: "check", model: "m", ok: true,
          ms: 1, neurons: 0, output: "new",
        });
        expect(key).toContain("/batch-");
        expect(store.size).toBe(1);
        expect(pendingWorkersAiLogCount()).toBe(0);
        const batch = JSON.parse(
          [...store.values()][0] ?? "[]") as
          Record<string, unknown>[];
        expect(batch.map(b => b.output))
          .toEqual(["old", "new"]);
      } finally {
        vi.useRealTimers();
      }
    });

  it("503s without the AI binding, 502s on empty output",
    async () => {
      const noAi = await generateSakuraLine(
        post({ messages: MESSAGES }), {} as Env);
      expect(noAi.status).toBe(503);
      const empty = await generateSakuraLine(
        post({ messages: MESSAGES }),
        fakeEnv({ response: "" }, []));
      expect(empty.status).toBe(502);
    });
});
