import { describe, expect, it } from "vitest";
import {
  readFelisInbox, readFelisInboxAudio, receiveFelisInbox,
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

  it("rejects empty id/text", async () => {
    const env = makeEnv();
    expect((await receiveFelisInbox(
      post({ id: "", text: "x" }), env)).status).toBe(400);
    expect((await receiveFelisInbox(
      post({ id: "m", text: "  " }), env)).status).toBe(400);
  });
});
