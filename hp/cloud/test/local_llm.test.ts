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

  it("clears the chat log on every LLM start",
    async () => {
      const env = makeEnv();
      const texts = async () => {
        const all = await (await readLocalLlm(
          new Request(
            "https://example.test/v1/local-llm?after=0"),
          env)).json() as {
            messages: Array<{ text: string }> };
        return all.messages.map(m => m.text);
      };
      await receiveLocalLlm(post({
        id: "c1", kind: "chat", text: "前の質問",
      }), env);
      await receiveLocalLlmJob(post({
        id: "c1", answer: "前の答え",
      }), env);
      // Power on starts fresh.
      await receiveLocalLlm(post({
        id: "p1", kind: "power", action: "on",
      }), env);
      expect(await texts()).toEqual(["PC電源オン"]);
      await receiveLocalLlmJob(post({
        id: "p1", answer: "PCとLLMを起動したよ",
      }), env);
      await receiveLocalLlm(post({
        id: "c2", kind: "chat", text: "新しい質問",
      }), env);
      // Model switch starts fresh too.
      await receiveLocalLlm(post({
        id: "s1", kind: "power", action: "switch",
        model: "llm-jp",
      }), env);
      expect(await texts()).toEqual(["LLM-jpに切り替え"]);
      // A chat that auto-started the LLM clears all
      // but its own prompt; context then has no past.
      await receiveLocalLlm(post({
        id: "c3", kind: "chat", text: "自動起動の質問",
      }), env);
      await receiveLocalLlmJob(post({
        clearExceptId: "c3",
      }), env);
      expect(await texts()).toEqual(["自動起動の質問"]);
      const job = await (await readLocalLlmJob(env))
        .json() as {
          context: Array<{ text: string }> };
      expect(job.context.map(m => m.text))
        .toEqual(["自動起動の質問"]);
      // Power off does not clear; the next start does.
      await receiveLocalLlm(post({
        id: "p2", kind: "power", action: "off",
      }), env);
      expect(await texts()).toEqual([
        "自動起動の質問", "PC電源オフ"]);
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

// llm-error-sanitize-v1
describe("local llm raw error sanitization", () => {
  it("replaces raw ssh exception text with friendly text",
    async () => {
      const env = makeEnv();
      await receiveLocalLlm(
        post({ id: "e1", kind: "chat", text: "はろー" }),
        env);
      const raw = "Command ['ssh', '-i', " +
        "'/home/felis-gadget/.ssh/id_ed25519', " +
        "'yuuki@100.115.218.85', 'powershell -File " +
        "E:\\\\strata\\\\felis-start.ps1'] " +
        "timed out after 90 seconds";
      const res = await receiveLocalLlmJob(
        post({ id: "e1", error: raw }), env);
      expect(res.status).toBe(200);
      const all = await (await readLocalLlm(
        new Request(
          "https://example.test/v1/local-llm?after=0"),
        env)).json() as {
          messages: Array<{ text: string }> };
      const shown = all.messages
        .map(m => m.text).join("\n");
      expect(shown).not.toContain("id_ed25519");
      expect(shown).not.toContain("timed out");
      expect(shown).toContain("うまくいかなかったよ");
    });
});
