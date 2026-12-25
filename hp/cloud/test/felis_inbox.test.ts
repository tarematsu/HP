import { describe, expect, it } from "vitest";
import {
  normalizeAttachmentPath, readFelisAttachment,
  readFelisHistory, readFelisInbox, readFelisInboxAudio,
  readFelisReplies,
  receiveFelisAttachment, receiveFelisInbox, receiveFelisReply,
} from "../src/felis_inbox";
import type { Env } from "../src/sources";

function makeEnv() {
  const store = new Map<string, unknown>();
  const bucket = {
    async get(key: string) {
      const value = store.get(key);
      return value === undefined ? null : {
        text: async () => value as string,
        body: value,
      };
    },
    async put(key: string, value: unknown) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
  return { DATA_BUCKET: bucket } as unknown as Env;
}

const post = (body: unknown) => new Request(
  "https://example.test/v1/felis-inbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const get = (after: number) => new Request(
  `https://example.test/v1/felis-inbox?after=${after}`);

describe("felis inbox", () => {
  it("appends, dedupes by id, and reads after seq", async () => {
    const env = makeEnv();
    const first = await (await receiveFelisInbox(
      post({ id: "m1", text: "おはよう" }), env)).json() as
      { seq: number };
    expect(first.seq).toBe(1);
    const again = await (await receiveFelisInbox(
      post({ id: "m1", text: "おはよう" }), env)).json() as
      { seq: number; deduped?: boolean };
    expect(again).toEqual({ ok: true, seq: 1, deduped: true });
    await receiveFelisInbox(post({ id: "m2", text: "次" }), env);
    const all = await (await readFelisInbox(get(0), env)).json() as
      { seq: number; messages: Array<{ id: string }> };
    expect(all.seq).toBe(2);
    expect(all.messages.map(m => m.id)).toEqual(["m1", "m2"]);
    const newer = await (await readFelisInbox(get(1), env)).json() as
      { messages: Array<{ id: string }> };
    expect(newer.messages.map(m => m.id)).toEqual(["m2"]);
  });

  it("stores and serves synthesized audio", async () => {
    const env = makeEnv();
    const wav = btoa("RIFF-fake-wav");
    await receiveFelisInbox(
      post({ id: "a1", text: "声", audio_b64: wav }), env);
    const all = await (await readFelisInbox(get(0), env))
      .json() as { messages: Array<{ audio?: boolean }> };
    expect(all.messages[0]?.audio).toBe(true);
    const res = await readFelisInboxAudio(new Request(
      "https://example.test/v1/felis-inbox/audio?seq=1"), env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("audio/wav");
    const missing = await readFelisInboxAudio(new Request(
      "https://example.test/v1/felis-inbox/audio?seq=99"),
      env);
    expect(missing.status).toBe(404);
  });

  it("long-polls until a message arrives", async () => {
    const env = makeEnv();
    const started = Date.now();
    const pending = readFelisInbox(new Request(
      "https://example.test/v1/felis-inbox?after=0&wait=5"),
      env);
    await new Promise(r => setTimeout(r, 1200));
    await receiveFelisInbox(
      post({ id: "lp1", text: "すぐ" }), env);
    const result = await (await pending).json() as
      { messages: Array<{ id: string }> };
    expect(result.messages.map(m => m.id)).toEqual(["lp1"]);
    expect(Date.now() - started).toBeLessThan(4000);
  });

  it("queues phone replies separately from the inbox", async () => {
    const env = makeEnv();
    const replyPost = (body: unknown) => new Request(
      "https://example.test/v1/felis-inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    await receiveFelisReply(
      replyPost({ id: "r1", text: "返信だよ" }), env);
    const dup = await (await receiveFelisReply(
      replyPost({ id: "r1", text: "返信だよ" }), env)).json() as
      { deduped?: boolean };
    expect(dup.deduped).toBe(true);
    const queue = await (await readFelisReplies(new Request(
      "https://example.test/v1/felis-inbox/reply?after=0"),
      env)).json() as { messages: Array<{ text: string }> };
    expect(queue.messages.map(m => m.text)).toEqual(["返信だよ"]);
    const inbox = await (await readFelisInbox(get(0), env))
      .json() as { messages: unknown[] };
    expect(inbox.messages).toEqual([]);
    expect((await receiveFelisReply(
      replyPost({ id: "r2", text: " " }), env)).status).toBe(400);
  });

  it("merges both sides for the Muse tab history", async () => {
    const env = makeEnv();
    const replyPost = (body: unknown) => new Request(
      "https://example.test/v1/felis-inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    await receiveFelisReply(replyPost(
      { id: "u1", text: "質問" }), env);
    await receiveFelisInbox(
      post({ id: "f1", text: "答え", ts: Date.now() + 1000 }), env);
    // Bridge observes the phone reply in the main chat:
    // same text shortly after is an echo, not a duplicate.
    const echo = await (await receiveFelisReply(replyPost(
      { id: "main-u1", text: "質問", ts: Date.now() + 2000,
        origin: "main" }), env)).json() as
      { deduped?: boolean };
    expect(echo.deduped).toBe(true);
    await receiveFelisReply(replyPost(
      { id: "main-u2", text: "アプリから", ts: Date.now() + 3000,
        origin: "main" }), env);
    const history = await (await readFelisHistory(new Request(
      "https://example.test/v1/felis-inbox/history"), env))
      .json() as { felisSeq: number; userSeq: number;
        messages: Array<{ role: string; text: string }> };
    expect(history.felisSeq).toBe(1);
    expect(history.userSeq).toBe(2);
    expect(history.messages.map(m => `${m.role}:${m.text}`))
      .toEqual(["user:質問", "felis:答え", "user:アプリから"]);
  });

  it("streams partials to history only, cleared by final",
      async () => {
    const env = makeEnv();
    await receiveFelisInbox(post({
      id: "s1", text: "生成中だよ。", partial: true,
      rev: 123, ts: Date.now(),
    }), env);
    // Resident seq inbox must not see the partial.
    const inbox = await (await readFelisInbox(get(0), env))
      .json() as { seq: number; messages: unknown[] };
    expect(inbox.seq).toBe(0);
    expect(inbox.messages).toEqual([]);
    const history = await (await readFelisHistory(new Request(
      "https://example.test/v1/felis-inbox/history"), env))
      .json() as { partialId: string; partialRev: number;
        messages: Array<{ text: string; partial?: boolean }> };
    expect(history.partialId).toBe("s1");
    expect(history.partialRev).toBe(123);
    expect(history.messages).toHaveLength(1);
    expect(history.messages[0]?.partial).toBe(true);
    await receiveFelisInbox(
      post({ id: "s1", text: "生成中だよ。完了。" }), env);
    const after = await (await readFelisHistory(new Request(
      "https://example.test/v1/felis-inbox/history"), env))
      .json() as { partialId: string;
        messages: Array<{ text: string; partial?: boolean }> };
    expect(after.partialId).toBe("");
    expect(after.messages).toHaveLength(1);
    expect(after.messages[0]?.partial).toBeUndefined();
  });

  it("stores and serves attachment bytes by chat ref",
      async () => {
    const env = makeEnv();
    const up = await receiveFelisAttachment(post({
      path: "workspace/user/files/a.png",
      mime: "image/png", data_b64: btoa("PNGDATA"),
    }), env);
    expect(up.status).toBe(200);
    for (const ref of ["user/files/a.png",
        "workspace/user/files/a.png",
        "sandbox://workspace/user/files/a.png"]) {
      const res = await readFelisAttachment(new Request(
        "https://example.test/v1/felis-inbox/attachment"
        + `?path=${encodeURIComponent(ref)}`), env);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("image/png");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    const missing = await readFelisAttachment(new Request(
      "https://example.test/v1/felis-inbox/attachment"
      + "?path=user%2Ffiles%2Fnope.png"), env);
    expect(missing.status).toBe(404);
    expect(normalizeAttachmentPath("../secret")).toBe("");
    expect(normalizeAttachmentPath("/etc/passwd")).toBe("");
    expect(normalizeAttachmentPath(
      "sandbox://workspace/your_files/x.mp4"))
      .toBe("your_files/x.mp4");
  });

  it("paired uploads are limited to the kurashi prefix",
      async () => {
    const env = makeEnv();
    const own = await receiveFelisAttachment(post({
      path: "user/kurashi-attachments/20261225-1-photo.jpg",
      mime: "image/jpeg", data_b64: btoa("JPEGDATA"),
    }), env, { pairedDevice: true });
    expect(own.status).toBe(200);
    // A paired phone must not overwrite workspace refs
    // that belong to main-chat files.
    for (const path of ["user/files/a.png",
        "your_files/x.png",
        "user/kurashi-attachments/../files/a.png"]) {
      const res = await receiveFelisAttachment(post({
        path, mime: "image/png", data_b64: btoa("X"),
      }), env, { pairedDevice: true });
      expect(res.status).not.toBe(200);
    }
    const res = await readFelisAttachment(new Request(
      "https://example.test/v1/felis-inbox/attachment"
      + "?path=user%2Fkurashi-attachments%2F"
      + "20261225-1-photo.jpg"), env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type"))
      .toBe("image/jpeg");
  });

  it("rejects empty id/text", async () => {
    const env = makeEnv();
    expect((await receiveFelisInbox(
      post({ id: "", text: "x" }), env)).status).toBe(400);
    expect((await receiveFelisInbox(
      post({ id: "m", text: "  " }), env)).status).toBe(400);
  });
});
