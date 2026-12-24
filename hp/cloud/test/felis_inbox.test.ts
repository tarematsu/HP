import { describe, expect, it } from "vitest";
import {
  readFelisInbox, receiveFelisInbox,
} from "../src/felis_inbox";
import type { Env } from "../src/sources";

function makeEnv() {
  const store = new Map<string, string>();
  const bucket = {
    async get(key: string) {
      const value = store.get(key);
      return value === undefined
        ? null : { text: async () => value };
    },
    async put(key: string, value: string) {
      store.set(key, value);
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

  it("rejects empty id/text", async () => {
    const env = makeEnv();
    expect((await receiveFelisInbox(
      post({ id: "", text: "x" }), env)).status).toBe(400);
    expect((await receiveFelisInbox(
      post({ id: "m", text: "  " }), env)).status).toBe(400);
  });
});
