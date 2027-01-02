import { describe, expect, it } from "vitest";
import {
  readLocalLlm, readLocalLlmImage, readLocalLlmJob,
  receiveLocalLlm, receiveLocalLlmJob,
} from "../src/local_llm";
import { pairingDevices } from "../src/pairing";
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
    async head() {
      return { etag: "e1" };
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
      genStats: { ms: 3200, tokens: 186 },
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
          status?: string; genMs?: number;
          genTokens?: number }>;
        power: { pc: string; llm: string };
      };
    expect(all.messages.map(m => m.text))
      .toEqual(["やあ", "やあ、ゆうき"]);
    expect(all.messages[0]?.status).toBe("done");
    // llm-speed-bubble-v1
    expect(all.messages[1]).toMatchObject({
      genMs: 3200, genTokens: 186 });
    expect(all.power).toMatchObject({
      pc: "on", llm: "on", phase: "responding",
      model: "" });
  });

  it("job wait=0 returns immediately and pending jobs bypass wait",
    async () => {
      const env = makeEnv();
      const started = Date.now();
      const empty = await (await readLocalLlmJob(env,
        new Request("https://example.test/v1/local-llm/job?wait=0")))
        .json() as { pending: unknown[] };
      expect(empty.pending).toEqual([]);
      expect(Date.now() - started).toBeLessThan(500);

      await receiveLocalLlm(post({
        id: "wait1", kind: "chat", text: "待機中の質問",
      }), env);
      const pendingStarted = Date.now();
      const pending = await (await readLocalLlmJob(env,
        new Request("https://example.test/v1/local-llm/job?wait=5")))
        .json() as { pending: Array<{ id: string }> };
      expect(pending.pending.map(m => m.id)).toEqual(["wait1"]);
      expect(Date.now() - pendingStarted).toBeLessThan(500);
    });

  it("watched job wait still waits when there is no pending item",
    async () => {
      const env = makeEnv();
      await receiveLocalLlm(
        post({ id: "w-wait", kind: "watch" }), env);
      const started = Date.now();
      const job = await (await readLocalLlmJob(env,
        new Request("https://example.test/v1/local-llm/job?wait=0.05")))
        .json() as { pending: unknown[] };
      expect(job.pending).toEqual([]);
      expect(Date.now() - started).toBeGreaterThanOrEqual(40);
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
      expect(job.pending[0]?.model).toBe("gemma4");
      expect(job.pending[0]?.text)
        .toBe("Gemma-4-26B-A4B Platoに切り替え");
    });

  it("queues verified pc-restart", async () => {
    // pc-power-strict-v1
    const env = makeEnv();
    const r = await receiveLocalLlm(post({
      id: "r1", kind: "power", action: "pc-restart",
    }), env);
    expect(r.status).toBe(200);
    const job = await (await readLocalLlmJob(env))
      .json() as {
        pending: Array<{ action?: string;
          text: string }> };
    expect(job.pending[0]?.action).toBe("pc-restart");
    expect(job.pending[0]?.text).toBe("PC再起動");
  });

  it("separates PC power and LLM toggles",
    async () => {
      // llm-power-toggle-v1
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
      // pc-on alone does not start the LLM: no clear.
      await receiveLocalLlm(post({
        id: "t1", kind: "power", action: "pc-on",
      }), env);
      expect(await texts()).toEqual([
        "前の質問", "PC電源オン"]);
      // llm-off queues without clearing either.
      await receiveLocalLlm(post({
        id: "t2", kind: "power", action: "llm-off",
      }), env);
      expect(await texts()).toEqual([
        "前の質問", "PC電源オン", "LLMオフ"]);
      // llm-keep-log-v1: llm-on keeps the log.
      await receiveLocalLlm(post({
        id: "t3", kind: "power", action: "llm-on",
      }), env);
      expect(await texts()).toEqual([
        "前の質問", "PC電源オン", "LLMオフ",
        "LLMオン"]);
      await receiveLocalLlm(post({
        id: "t4", kind: "power", action: "pc-off",
      }), env);
      const job = await (await readLocalLlmJob(env))
        .json() as {
          pending: Array<{ action?: string }> };
      expect(job.pending.map(m => m.action))
        .toEqual([undefined, "pc-on", "llm-off",
          "llm-on", "pc-off"]);
      // llm-keep-log-v1: pc-off keeps the log.
      await receiveLocalLlmJob(post({
        id: "t4", answer: "PCをシャットダウンするよ",
      }), env);
      expect((await texts()).at(-1))
        .toBe("PCをシャットダウンするよ");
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

  it("keeps the chat log across LLM starts",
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
      // llm-keep-log-v1: power on keeps log.
      await receiveLocalLlm(post({
        id: "p1", kind: "power", action: "on",
      }), env);
      expect(await texts()).toEqual([
        "前の質問", "前の答え", "PC電源オン"]);
      await receiveLocalLlmJob(post({
        id: "p1", answer: "PCとLLMを起動したよ",
      }), env);
      await receiveLocalLlm(post({
        id: "c2", kind: "chat", text: "新しい質問",
      }), env);
      // llm-keep-log-v1: switch keeps log too.
      await receiveLocalLlm(post({
        id: "s1", kind: "power", action: "switch",
        model: "llm-jp",
      }), env);
      expect(await texts()).toEqual([
        "前の質問", "前の答え", "PC電源オン",
        "PCとLLMを起動したよ", "新しい質問",
        "Gemma-4-26B-A4B Platoに切り替え"]);
      // llm-keep-log-v1: auto-start keeps past.
      await receiveLocalLlm(post({
        id: "c3", kind: "chat", text: "自動起動の質問",
      }), env);
      await receiveLocalLlmJob(post({
        clearExceptId: "c3",
      }), env);
      expect((await texts()).at(-1))
        .toBe("自動起動の質問");
      const job = await (await readLocalLlmJob(env))
        .json() as {
          context: Array<{ text: string }> };
      expect(job.context.map(m => m.text))
        .toEqual(["前の質問", "前の答え",
          "新しい質問"]);
      // llm-keep-log-v1: off completion keeps.
      await receiveLocalLlm(post({
        id: "p2", kind: "power", action: "off",
      }), env);
      expect((await texts()).slice(-2)).toEqual([
        "自動起動の質問", "PC電源オフ"]);
      await receiveLocalLlmJob(post({
        id: "p2", answer: "PCをシャットダウンするよ",
      }), env);
      expect((await texts()).at(-1))
        .toBe("PCをシャットダウンするよ");
    });

  // llm-log-transition-v1: the bridge clears the
  // cloud mailbox when the LAN session clears, using
  // a sentinel id that matches no row.
  it("sentinel clearExceptId is ignored",
    async () => {
      const env = makeEnv();
      await receiveLocalLlm(post({
        id: "c1", kind: "chat", text: "外の質問",
      }), env);
      await receiveLocalLlmJob(post({
        id: "c1", answer: "外の答え",
      }), env);
      const before = await (await readLocalLlm(
        new Request(
          "https://example.test/v1/local-llm?after=0"),
        env)).json() as {
          session: number;
          messages: Array<{ text: string }> };
      expect(before.messages).toHaveLength(2);
      await receiveLocalLlmJob(post({
        clearExceptId: "__llm-clear__",
      }), env);
      const after = await (await readLocalLlm(
        new Request(
          "https://example.test/v1/local-llm?after=0"),
        env)).json() as {
          session: number;
          messages: Array<{ text: string }> };
      expect(after.messages).toHaveLength(2);
      expect(after.session).toBe(before.session);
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

// llm-image-gen-v1
describe("local llm image generation mailbox", () => {
  function makeImageEnv() {
    const store = new Map<string, unknown>();
    const meta = new Map<string, string>();
    const bucket = {
      async get(key: string) {
        const value = store.get(key);
        return value === undefined ? null : {
          text: async () => value as string,
          body: value,
          arrayBuffer: async () =>
            value instanceof Uint8Array
              ? value.buffer.slice(
                  value.byteOffset,
                  value.byteOffset + value.byteLength)
              : new TextEncoder().encode(
                  String(value)).buffer,
          etag: "e1",
          httpMetadata: {
            contentType: meta.get(key) || "image/png",
          },
        };
      },
      async put(key: string, value: unknown,
          opts?: { httpMetadata?: {
            contentType?: string } }) {
        store.set(key, value);
        if (opts?.httpMetadata?.contentType) {
          meta.set(key, opts.httpMetadata.contentType);
        }
        return {};
      },
      async delete(key: string) {
        store.delete(key);
      },
    };
    return {
      env: { DATA_BUCKET: bucket } as unknown as Env,
      store,
    };
  }

  it("queues image job with validated params", async () => {
    const { env } = makeImageEnv();
    const bad = await receiveLocalLlm(post({
      id: "i0", kind: "image", text: "  ",
    }), env);
    expect(bad.status).toBe(400);
    await receiveLocalLlm(post({
      id: "i1", kind: "image", text: "1girl, smile",
      negative: "lowres", width: 832, height: 1216,
      steps: 99,
    }), env);
    await receiveLocalLlm(post({
      id: "i2", kind: "image", text: "cat",
      width: 9999, height: 1, steps: 1,
    }), env);
    const job = await (await readLocalLlmJob(env))
      .json() as { pending: Array<Record<
        string, unknown>>; context: unknown[] };
    expect(job.pending[0]).toMatchObject({
      kind: "image", text: "1girl, smile",
      negative: "lowres", width: 832, height: 1216,
      steps: 99,
    });
    // Off-list size / tiny steps fall back safely.
    expect(job.pending[1]).toMatchObject({
      width: 2048, height: 256, steps: 1,
    });
    // Image prompts never enter the chat context.
    expect(job.context).toEqual([]);
  });

  it("imageModel falls back for deleted anima-cpu ids (llm-anima-cpu-del-v1)",
    async () => {
      // llm-anima-orig-v1: original Anima is accepted.
      // llm-moss-only-v1: deleted image ids from
      // an old app all land on moss-image, steps
      // and negative intact.
      const { env } = makeImageEnv();
      for (const [id, imageModel] of [
        ["l1", "realistic-vision"],
        ["l2", "cyberrealistic"],
        ["l3", "chroma"],
        ["l4", "moss-image"], // llm-moss-image-v1
        ["l5", "anima"],
        ["l6", "anima-orig"],
        ["l7", "krea2-nsfw"],
      ] as const) {
        await receiveLocalLlm(post({
          id, kind: "image", text: "cat",
          imageModel, negative: "lowres", steps: 28,
        }), env);
      }
      const job = await (await readLocalLlmJob(env))
        .json() as { pending: Array<Record<
          string, unknown>> };
      expect(job.pending.map((j) => j.imageModel))
        .toEqual(["moss-image", "moss-image",
          "moss-image", "moss-image", "moss-image", "anima-orig",
          "krea2-nsfw"]);
      for (const j of job.pending) {
        expect(j).toMatchObject({
          negative: "lowres", steps: 28,
        });
      }
    });

  it("stores image, serves it, keeps only newest few",
    async () => {
      const { env, store } = makeImageEnv();
      const png = Buffer.from(
        [0x89, 0x50, 0x4e, 0x47]).toString("base64");
      for (let n = 1; n <= 5; n++) {
        await receiveLocalLlm(post({
          id: "g" + n, kind: "image", text: "p" + n,
        }), env);
        const res = await receiveLocalLlmJob(post({
          id: "g" + n, answer: "",
          genStats: { ms: 20000, tokens: 0,
            steps: 28 },
          image: { dataBase64: png,
            contentType: "image/png" },
          power: { pc: "on", llm: "on", detail: "",
            ts: 1, phase: "idle",
            model: "moss-image" },
        }), env);
        expect(res.status).toBe(200);
      }
      const all = await (await readLocalLlm(new Request(
        "https://example.test/v1/local-llm?after=0"),
        env)).json() as {
          messages: Array<{ imageId?: string;
          text?: string; genMs?: number;
          genSteps?: number }>;
          power: { model: string } };
      const kept = all.messages
        .map(m => m.imageId).filter(Boolean);
      // llm-session-log-v2: newest 4 images are kept
      // for the session.
      expect(kept).toEqual(["g2", "g3", "g4", "g5"]);
      // llm-image-nobubble-v1: image rows carry no
      // boilerplate text, but do carry gen stats.
      const imgRows = all.messages.filter(
        m => m.imageId);
      expect(imgRows.every(
        m => m.text === "")).toBe(true);
      expect(imgRows.every(
        m => m.genMs === 20000
          && m.genSteps === 28)).toBe(true);
      // llm-image-preset-v1: image model name id
      // reaches the app status line.
      expect(all.power.model).toBe("moss-image");
      expect(store.has("local-llm/images/g1"))
        .toBe(false);
      expect(store.has("local-llm/images/g5"))
        .toBe(true);
      const ok = await readLocalLlmImage(new Request(
        "https://example.test/v1/local-llm/image"
        + "?id=g5"), env);
      expect(ok.status).toBe(200);
      expect(ok.headers.get("Content-Type"))
        .toBe("image/png");
      // llm-session-log-v2: reading does not delete;
      // reopening the tab shows the image again.
      expect(store.has("local-llm/images/g5"))
        .toBe(true);
      const again = await readLocalLlmImage(new Request(
        "https://example.test/v1/local-llm/image"
        + "?id=g5"), env);
      expect(again.status).toBe(200);
      // Dropped / unknown ids are not served.
      const gone = await readLocalLlmImage(new Request(
        "https://example.test/v1/local-llm/image"
        + "?id=g1"), env);
      expect(gone.status).toBe(404);
      // llm-keep-log-v1: start keeps images.
      await receiveLocalLlm(post({
        id: "p1", kind: "power", action: "on",
      }), env);
      expect(store.has("local-llm/images/g5"))
        .toBe(true);
    });

  it("charRef flag rides the attachment channel", async () => {
    // llm-charref-v1
    const { env, store } = makeImageEnv();
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
      .toString("base64");
    const res = await receiveLocalLlm(post({
      id: "c1", kind: "image", text: "cafe, sitting",
      charRef: true,
      attachment: { dataBase64: jpg,
        contentType: "image/jpeg" },
    }), env);
    expect(res.status).toBe(200);
    const job = await (await readLocalLlmJob(env))
      .json() as any;
    expect(job.pending[0].charRef).toBe(true);
    expect(job.pending[0].attachment.dataBase64)
      .toBe(jpg);
    const phone = await (await readLocalLlm(
      new Request("https://x/?after=0"), env))
      .json() as any;
    expect(JSON.stringify(phone)).not.toContain(jpg);
    await receiveLocalLlmJob(post({
      id: "c1", answer: "", image: {
        dataBase64: jpg, contentType: "image/jpeg" },
    }), env);
    expect(store.has("local-llm/attach/c1"))
      .toBe(false);
  });

  it("attachment rides job read only, dies on complete",
    async () => {
      // llm-attach-v1
      const { env, store } = makeImageEnv();
      const jpg = Buffer.from(
        [0xff, 0xd8, 0xff, 0xe0]).toString("base64");
      const res = await receiveLocalLlm(post({
        id: "a1", kind: "chat", text: "",
        attachment: { dataBase64: jpg,
          contentType: "image/jpeg" },
      }), env);
      expect(res.status).toBe(200);
      await receiveLocalLlm(post({
        id: "a2", kind: "image", text: "cat ears",
        denoise: 0.55,
        attachment: { dataBase64: jpg,
          contentType: "image/jpeg" },
      }), env);
      const job = await (await readLocalLlmJob(env))
        .json() as { pending: Array<Record<
          string, unknown>> };
      expect(job.pending[0]).toMatchObject({
        hasAttach: true,
        text: "この画像について教えて",
        attachment: { dataBase64: jpg,
          contentType: "image/jpeg" },
      });
      expect(job.pending[1]).toMatchObject({
        hasAttach: true, denoise: 0.55,
        attachment: { dataBase64: jpg },
      });
      // Phone read never carries the bytes.
      const all = await (await readLocalLlm(new Request(
        "https://example.test/v1/local-llm?after=0"),
        env)).json() as { messages: Array<
          Record<string, unknown>> };
      expect(JSON.stringify(all)).not.toContain(jpg);
      expect(all.messages[0]).toMatchObject(
        { hasAttach: true });
      // Completion deletes the attachment object.
      await receiveLocalLlmJob(post({
        id: "a1", answer: "見えたよ",
      }), env);
      expect(store.has("local-llm/attach/a1"))
        .toBe(false);
      expect(store.has("local-llm/attach/a2"))
        .toBe(true);
    });

  it("ack keeps session rows until restart/off",
    async () => {
      // llm-session-log-v2
      const { env } = makeImageEnv();
      await receiveLocalLlm(post({
        id: "c1", kind: "chat", text: "質問",
      }), env);
      await receiveLocalLlmJob(post({
        id: "c1", answer: "答え",
      }), env);
      await receiveLocalLlm(post({
        id: "c2", kind: "chat", text: "次の質問",
      }), env);
      const all = await (await readLocalLlm(new Request(
        "https://example.test/v1/local-llm?after=0"),
        env)).json() as {
          seq: number;
          messages: Array<{ text: string }> };
      expect(all.messages.map(m => m.text)).toEqual([
        "質問", "答え", "次の質問"]);
      await receiveLocalLlm(post({
        id: "ack", kind: "ack", ackSeq: all.seq,
      }), env);
      const after = await (await readLocalLlm(
        new Request(
          "https://example.test/v1/local-llm?after=0"),
        env)).json() as {
          messages: Array<{ text: string }> };
      // Session log stays while running.
      expect(after.messages.map(m => m.text)).toEqual([
        "質問", "答え", "次の質問"]);
    });

  it("pairing devices hashes are job-token only",
    async () => {
      // llm-local-direct-v1: bridge LAN HMAC verify.
      const env = makeEnv() as unknown as
        Record<string, unknown>;
      env.ASSETS_TOKEN = "job-secret";
      const store = new Map<string, unknown>();
      store.set("pairing/state.json", JSON.stringify({
        devices: [{ id: "dev1", secretHash: "abc123",
          label: "フェリス", createdAt: 1 }],
        codes: [],
      }));
      env.DATA_BUCKET = {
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
      const req = (token: string) => new Request(
        "https://example.test/v1/pairing/devices", {
          headers: { Authorization: `Bearer ${token}` },
        });
      const denied = await pairingDevices(
        req("pair.dev1.whatever"), env as never);
      expect(denied.status).toBe(401);
      const ok = await pairingDevices(
        req("job-secret"), env as never);
      expect(ok.status).toBe(200);
      const body = await ok.json() as {
        devices: Array<{ id: string;
          secretHash: string }> };
      expect(body.devices).toEqual([
        { id: "dev1", secretHash: "abc123" }]);
    });

  // sync-strict-v1: late LAN sentinel never deletes
  // rows posted after the clear; duplicate sentinel
  // is a no-op; selection is shared mailbox state.
  it("sync-strict sentinel + selection", async () => {
    const env = makeEnv();
    await receiveLocalLlm(post({
      id: "s1", kind: "chat", text: "古い質問",
      model: "qwen35",
    }), env);
    await new Promise(r => setTimeout(r, 5));
    const clearTs = Date.now();
    await new Promise(r => setTimeout(r, 5));
    await receiveLocalLlm(post({
      id: "s2", kind: "chat", text: "新しい質問",
    }), env);
    await receiveLocalLlmJob(post({
      clearExceptId: "__llm-clear__",
      clearGen: 5, clearTs,
      selectedModel: "qwen35",
    }), env);
    const read = async () => await (await readLocalLlm(
      new Request(
        "https://example.test/v1/local-llm?after=0"),
      env)).json() as {
        session: number; clearGen: number;
        selectedModel: string;
        messages: Array<{ text: string }> };
    const after = await read();
    expect(after.messages.map(m => m.text))
      .toEqual(["古い質問", "新しい質問"]);
    expect(after.clearGen).toBe(0);
    // llm-gemma-only-v1: deleted selection
    // falls back to gemma4.
    expect(after.selectedModel).toBe("gemma4");
    await receiveLocalLlmJob(post({
      clearExceptId: "__llm-clear__",
      clearGen: 5, clearTs,
    }), env);
    const dup = await read();
    expect(dup.session).toBe(after.session);
    expect(dup.messages).toHaveLength(2);
  });
});
