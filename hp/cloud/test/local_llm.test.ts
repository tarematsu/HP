import { describe, expect, it } from "vitest";
import {
  readLocalLlm, readLocalLlmJob,
  receiveLocalLlm, receiveLocalLlmJob,
} from "../src/local_llm";
import type { Env } from "../src/sources";

function makeEnv() {
  const store = new Map<string, unknown>();
  const bucket = {
    async get(key: string) {
      const value = store.get(key);
      return value === undefined ? null : {
        text: async () => value as string,
        etag: "e1",
      };
    },
    async put(key: string, value: unknown) {
      store.set(key, value);
      return {};
    },
  };
  return { DATA_BUCKET: bucket } as unknown as Env;
}

const post = (body: unknown) => new Request(
  "https://example.test/v1/local-llm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("local llm mailbox", () => {
  it("queues chat, dedupes, answers via job", async () => {
    const env = makeEnv();
    await receiveLocalLlm(
      post({ id: "c1", kind: "chat", text: "やあ" }), env);
    await receiveLocalLlm(
      post({ id: "c1", kind: "chat", text: "やあ" }), env);
    const job = await (await readLocalLlmJob(env)).json() as {
      pending: Array<{ id: string }>;
    };
    expect(job.pending.map(m => m.id)).toEqual(["c1"]);
    await receiveLocalLlmJob(post({
      id: "c1", answer: "やあ、ゆうき",
      power: { pc: "on", llm: "on", detail: "", ts: 1,
        phase: "responding", model: "qwen" },
    }), env);
    // Duplicate completion never appends a second answer.
    await receiveLocalLlmJob(post({
      id: "c1", answer: "二重",
    }), env);
    const all = await (await readLocalLlm(
      new Request("https://example.test/v1/local-llm?after=0"),
      env)).json() as {
        messages: Array<{ role: string; text: string;
          status?: string }>;
        power: { pc: string; llm: string };
      };
    expect(all.messages.map(m => m.text))
      .toEqual(["やあ", "やあ、ゆうき"]);
    expect(all.messages[0]?.status).toBe("done");
    expect(all.power).toMatchObject({
      pc: "on", llm: "on", phase: "responding",
      model: "qwen" });
  });

  it("queues power commands and rejects bad actions",
    async () => {
      const env = makeEnv();
      const bad = await receiveLocalLlm(post({
        id: "p0", kind: "power", action: "explode",
      }), env);
      expect(bad.status).toBe(400);
      await receiveLocalLlm(post({
        id: "p1", kind: "power", action: "off",
      }), env);
      const job = await (await readLocalLlmJob(env)).json() as {
        pending: Array<{ action?: string; text: string }>;
        context: unknown[];
      };
      expect(job.pending[0]?.action).toBe("off");
      expect(job.context).toEqual([]);
    });

  it("queues model switch immediately", async () => {
      const env = makeEnv();
      await receiveLocalLlm(post({
        id: "s1", kind: "power", action: "switch",
        model: "llm-jp",
      }), env);
      const job = await (await readLocalLlmJob(env))
        .json() as {
          pending: Array<{ action?: string;
            model?: string; text: string }>;
        };
      expect(job.pending[0]?.action).toBe("switch");
      expect(job.pending[0]?.model).toBe("llm-jp");
      expect(job.pending[0]?.text)
        .toBe("LLM-jpに切り替え");
    });

  it("watch heartbeat gates status, adds no message",
    async () => {
      const env = makeEnv();
      const before = Date.now();
      await receiveLocalLlm(
        post({ id: "w1", kind: "watch" }), env);
      const job = await (await readLocalLlmJob(env))
        .json() as { pending: unknown[];
          watchUntil: number };
      expect(job.pending).toEqual([]);
      expect(job.watchUntil).toBeGreaterThan(before);
      const all = await (await readLocalLlm(
        new Request(
          "https://example.test/v1/local-llm?after=0"),
        env)).json() as { messages: unknown[] };
      expect(all.messages).toEqual([]);
    });

  it("job context ends at the pending prompt",
    async () => {
      const env = makeEnv();
      await receiveLocalLlm(post({
        id: "c1", kind: "chat", text: "最初の質問",
      }), env);
      await receiveLocalLlmJob(post({
        id: "c1", answer: "最初の答え",
      }), env);
      await receiveLocalLlm(post({
        id: "c2", kind: "chat",
        text: "今の質問はこれ",
      }), env);
      await receiveLocalLlm(post({
        id: "c3", kind: "chat", text: "次の質問",
      }), env);
      const job = await (await readLocalLlmJob(env))
        .json() as {
          pending: Array<{ id: string; context: Array<{
            role: string; text: string }> }>;
          context: Array<{ role: string;
            text: string }>;
        };
      // The model must see the current prompt last,
      // and not the future pending one.
      expect(job.context.map(m => m.text)).toEqual([
        "最初の質問", "最初の答え", "今の質問はこれ",
      ]);
      expect(job.pending[1]?.context.map(m => m.text))
        .toEqual([
          "最初の質問", "最初の答え",
          "今の質問はこれ", "次の質問",
        ]);
    });
});
