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

  it("abandons stale backlog but advances seq (notif-fresh-drop)", async () => {
    const env = makeEnv();
    const now = Date.now();
    await receiveFelisInbox(post({
      id: "old1", text: "古い", ts: now - 15 * 60_000,
    }), env);
    await receiveFelisInbox(post({
      id: "new1", text: "新しい", ts: now,
    }), env);
    const all = await (await readFelisInbox(get(0), env))
      .json() as {
        seq: number;
        messages: Array<{ id: string }>;
      };
    // Tip advances past the abandoned row; only the
    // realtime row is delivered.
    expect(all.seq).toBe(2);
    expect(all.messages.map(m => m.id)).toEqual(["new1"]);
    // A stale-only read returns immediately (no hold),
    // still carrying the tip.
    const env2 = makeEnv();
    await receiveFelisInbox(post({
      id: "old2", text: "古い", ts: now - 15 * 60_000,
    }), env2);
    const started = Date.now();
    const staleOnly = await (await readFelisInbox(
      new Request(
        "https://example.test/v1/felis-inbox"
        + "?after=0&wait=5"), env2)).json() as {
        seq: number; messages: unknown[];
      };
    expect(staleOnly.seq).toBe(1);
    expect(staleOnly.messages).toEqual([]);
    expect(Date.now() - started).toBeLessThan(2000);
    // Continuation refreshes ts: a final segment
    // landing now is delivered even when the first
    // segment is old.
    await receiveFelisInbox(post({
      id: "old2", text: "古い続きの最終文です",
      ts: Date.now(),
    }), env2);
    const cont = await (await readFelisInbox(get(0), env2))
      .json() as { messages: Array<{ id: string }> };
    expect(cont.messages.map(m => m.id)).toEqual(["old2"]);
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

  it("long-poll ticks head/etag instead of re-parsing R2",
    async () => {
      // 2026-12-26 CPU fix: a held poll must not get+parse
      // the full state every 300ms tick; only etag changes
      // reload the body.
      const store = new Map<string, unknown>();
      const versions = new Map<string, number>();
      let gets = 0;
      let heads = 0;
      const bucket = {
        async get(key: string) {
          gets += 1;
          const value = store.get(key);
          return value === undefined ? null : {
            text: async () => value as string,
            body: value,
            etag: String(versions.get(key) ?? 0),
          };
        },
        async head(key: string) {
          heads += 1;
          return store.has(key)
            ? { etag: String(versions.get(key) ?? 0) }
            : null;
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
        async delete(key: string) {
          store.delete(key);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
      };
      const env = { DATA_BUCKET: bucket } as unknown as Env;
      await receiveFelisInbox(
        post({ id: "seed", text: "既存" }), env);
      gets = 0;
      heads = 0;
      const pending = readFelisInbox(new Request(
        "https://example.test/v1/felis-inbox"
        + "?after=1&vafter=0&wait=5"), env);
      await new Promise(r => setTimeout(r, 1600));
      await receiveFelisInbox(
        post({ id: "lp2", text: "次" }), env);
      const result = await (await pending).json() as
        { messages: Array<{ id: string }> };
      expect(result.messages.map(m => m.id)).toEqual(["lp2"]);
      // ~5 ticks happened; body loads stay at seed-change
      // level (state + voice once, state again on change,
      // plus the post's own loads), far below one get per
      // tick per object (~12 without the etag cache).
      expect(heads).toBeGreaterThanOrEqual(6);
      expect(gets).toBeLessThanOrEqual(6);
    });

  it("shares one poll refresh across concurrent readers",
    async () => {
      // 2026-12-27 CPU fix: concurrent long-polls share
      // the isolate cache, so a second reader inside the
      // tick window adds no head/get of its own.
      const store = new Map<string, unknown>();
      const versions = new Map<string, number>();
      let gets = 0;
      let heads = 0;
      const bucket = {
        async get(key: string) {
          gets += 1;
          const value = store.get(key);
          return value === undefined ? null : {
            text: async () => value as string,
            body: value,
            etag: String(versions.get(key) ?? 0),
          };
        },
        async head(key: string) {
          heads += 1;
          return store.has(key)
            ? { etag: String(versions.get(key) ?? 0) }
            : null;
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
        async delete(key: string) {
          store.delete(key);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
      };
      const env = { DATA_BUCKET: bucket } as unknown as Env;
      await receiveFelisInbox(
        post({ id: "seed", text: "既存" }), env);
      gets = 0;
      heads = 0;
      const [a, b] = await Promise.all([
        readFelisInbox(get(0), env),
        readFelisInbox(get(0), env),
      ]);
      expect(((await a.json()) as {
        messages: Array<{ id: string }>;
      }).messages.map(m => m.id)).toEqual(["seed"]);
      expect(((await b.json()) as {
        messages: Array<{ id: string }>;
      }).messages.map(m => m.id)).toEqual(["seed"]);
      // One shared refresh: state head+get once (voice is
      // not requested without vafter).
      expect(heads).toBe(1);
      expect(gets).toBe(1);
    });

  it("reply poll completion reuses the shared inbox cache",
    async () => {
      // 2026-12-29 CPU fix: GET /reply used to load and
      // parse the full inbox state fresh on every poll
      // completion for lastFelisTs. It now goes through
      // the shared poll cache, so a second completion
      // inside the tick window adds no inbox get.
      const store = new Map<string, unknown>();
      const versions = new Map<string, number>();
      const gets = new Map<string, number>();
      const bucket = {
        async get(key: string) {
          gets.set(key, (gets.get(key) ?? 0) + 1);
          const value = store.get(key);
          return value === undefined ? null : {
            text: async () => value as string,
            body: value,
            etag: String(versions.get(key) ?? 0),
          };
        },
        async head(key: string) {
          return store.has(key)
            ? { etag: String(versions.get(key) ?? 0) }
            : null;
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
        async delete(key: string) {
          store.delete(key);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
      };
      const env = { DATA_BUCKET: bucket } as unknown as Env;
      await receiveFelisInbox(
        post({ id: "seed", text: "既存", ts: 12345 }), env);
      const replyGet = () => new Request(
        "https://example.test/v1/felis-inbox/reply?after=0");
      const first = await (await readFelisReplies(
        replyGet(), env)).json() as { lastFelisTs: number };
      expect(first.lastFelisTs).toBe(12345);
      const inboxGets = gets.get("felis-inbox/state.json") ?? 0;
      const second = await (await readFelisReplies(
        replyGet(), env)).json() as { lastFelisTs: number };
      expect(second.lastFelisTs).toBe(12345);
      expect(gets.get("felis-inbox/state.json") ?? 0)
        .toBe(inboxGets);
    });

  it("does not await another reader's refresh promise",
    async () => {
      // 2026-12-28: awaiting a refresh promise created by
      // another request failed in production once that
      // request ended ("created by a request that has
      // since ended", 243 sampled/24h) and a cancelled
      // creator poisoned the shared cache. A reader that
      // arrives during a refresh that never settles must
      // fall back to the cached value within the bound,
      // without issuing its own head.
      const store = new Map<string, unknown>();
      const versions = new Map<string, number>();
      let heads = 0;
      let gate: (() => void) | null = null;
      const bucket = {
        async get(key: string) {
          const value = store.get(key);
          return value === undefined ? null : {
            text: async () => value as string,
            body: value,
            etag: String(versions.get(key) ?? 0),
          };
        },
        async head(key: string) {
          heads += 1;
          if (gate) {
            await new Promise<void>(r => { gate = r; });
          }
          return store.has(key)
            ? { etag: String(versions.get(key) ?? 0) }
            : null;
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
        async delete(key: string) {
          store.delete(key);
          versions.set(key, (versions.get(key) ?? 0) + 1);
        },
      };
      const env = { DATA_BUCKET: bucket } as unknown as Env;
      await receiveFelisInbox(
        post({ id: "seed", text: "既存" }), env);
      await readFelisInbox(get(0), env);
      // Let the shared check go stale, then hang the next
      // refresh's head as a dead creator would.
      await new Promise(r => setTimeout(r, 300));
      heads = 0;
      gate = () => {};
      const creator = readFelisInbox(get(0), env);
      const started = Date.now();
      const waiter = await readFelisInbox(get(0), env);
      expect(Date.now() - started).toBeLessThan(1800);
      expect(((await waiter.json()) as {
        messages: Array<{ id: string }>;
      }).messages.map(m => m.id)).toEqual(["seed"]);
      expect(heads).toBe(1);
      gate();
      gate = null;
      const creatorRes = await creator;
      expect(((await creatorRes.json()) as {
        messages: Array<{ id: string }>;
      }).messages.map(m => m.id)).toEqual(["seed"]);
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

  it("bridge heartbeat + relay claim (tablet-off)",
      async () => {
    const env = makeEnv();
    const replyPost = (body: unknown) => new Request(
      "https://example.test/v1/felis-inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    await receiveFelisInbox(
      post({ bridgeHeartbeat: true, ts: 123456 }), env);
    await receiveFelisReply(
      replyPost({ id: "r1", text: "聞こえる？" }), env);
    const denied = await receiveFelisReply(
      replyPost({ claimSeq: 1, claimedBy: "relay" }), env);
    expect(denied.status).toBe(403);
    const claimed = await (await receiveFelisReply(
      replyPost({ claimSeq: 1, claimedBy: "relay" }), env,
      { jobToken: true })).json() as { claimed?: number };
    expect(claimed.claimed).toBe(1);
    const queue = await (await readFelisReplies(new Request(
      "https://example.test/v1/felis-inbox/reply?after=0"),
      env)).json() as { bridgeTs: number;
        messages: Array<{ claimedBy?: string }> };
    expect(queue.bridgeTs).toBe(123456);
    expect(queue.messages[0]?.claimedBy).toBe("relay");
  });

  it("keeps Sakura as her own history role", async () => {
    const env = makeEnv();
    await receiveFelisInbox(post(
      { id: "f1", text: "大好きだよ、ゆうき。" }), env);
    // Her own chibi-tts clip rides audio_b64 (2026-12-26);
    // the app plays it behind Felis, never Felis-voiced.
    const wav = btoa("RIFF-sakura-voice");
    await receiveFelisInbox(post(
      { id: "sakura-1", text: "……また甘えてる。",
        speaker: "sakura", audio_b64: wav,
        ts: Date.now() + 1000 }), env);
    const inbox = await (await readFelisInbox(get(0), env))
      .json() as { messages: Array<{
        speaker?: string; audio?: boolean; seq: number }> };
    expect(inbox.messages[1]?.speaker).toBe("sakura");
    expect(inbox.messages[1]?.audio).toBe(true);
    const audio = await readFelisInboxAudio(new Request(
      "https://example.test/v1/felis-inbox/audio?seq="
      + inbox.messages[1]!.seq), env);
    expect(audio.status).toBe(200);
    const history = await (await readFelisHistory(new Request(
      "https://example.test/v1/felis-inbox/history"), env))
      .json() as { messages: Array<
        { role: string; text: string }> };
    expect(history.messages.map(m => `${m.role}:${m.text}`))
      .toEqual(["felis:大好きだよ、ゆうき。",
        "sakura:……また甘えてる。"]);
  });

  it("keeps alternating-reply speaker as history role",
      async () => {
    const env = makeEnv();
    await receiveFelisInbox(post(
      { id: "alt-1", text: "ありがとう。そうするね。",
        speaker: "alt-felis", voice_chunks: 2 }), env);
    const history = await (await readFelisHistory(
      new Request(
        "https://example.test/v1/felis-inbox/history"),
      env)).json() as { messages: Array<
        { role: string; text: string }> };
    expect(history.messages.map(m => `${m.role}:${m.text}`))
      .toEqual(["alt-felis:ありがとう。そうするね。"]);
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

  it("grows a segmented final instead of truncating it",
      async () => {
    const env = makeEnv();
    const history = async () => (await (await readFelisHistory(
      new Request("https://example.test/v1/felis-inbox/history"),
      env)).json()) as { felisSeq: number; partialId: string;
        messages: Array<{ id: string; text: string;
          partial?: boolean }> };
    // First segment completes and posts as final.
    await receiveFelisInbox(
      post({ id: "seg1", text: "直近2件目が途切れてるね。" }), env);
    // Continuation streams as a longer partial: history
    // shows it (one bubble, partial), not the cut final.
    await receiveFelisInbox(post({
      id: "seg1", partial: true, rev: 200, ts: Date.now(),
      text: "直近2件目が途切れてるね。生成中表示の置き換えで",
    }), env);
    let h = await history();
    expect(h.messages).toHaveLength(1);
    expect(h.messages[0]?.partial).toBe(true);
    expect(h.messages[0]?.text).toContain("置き換えで");
    // A shorter out-of-order partial never shrinks it.
    await receiveFelisInbox(post({
      id: "seg1", partial: true, rev: 300, ts: Date.now(),
      text: "直近2件目が途切れてるね。",
    }), env);
    h = await history();
    expect(h.messages[0]?.text).toContain("置き換えで");
    // Completed continuation replaces the stored final and
    // bumps seq so the resident re-notifies with the grown
    // text (renotify on body growth).
    const done = await (await receiveFelisInbox(post({
      id: "seg1",
      text: "直近2件目が途切れてるね。生成中表示の置き換えで切れてたよ。",
    }), env)).json() as { seq: number; updated?: boolean };
    expect(done).toEqual({ ok: true, seq: 2, updated: true });
    h = await history();
    expect(h.felisSeq).toBe(3);
    expect(h.partialId).toBe("");
    expect(h.messages).toHaveLength(1);
    expect(h.messages[0]?.partial).toBeUndefined();
    expect(h.messages[0]?.text).toContain("切れてたよ。");
    const resident = await (await readFelisInbox(get(1), env))
      .json() as { seq: number; messages: unknown[] };
    expect(resident.seq).toBe(3);
    expect(resident.messages).toHaveLength(1);
    // Late shorter partial/final copies cannot resurrect
    // or shrink the completed text.
    await receiveFelisInbox(post({
      id: "seg1", partial: true, rev: 400, ts: Date.now(),
      text: "直近2件目が途切れてるね。",
    }), env);
    const dup = await (await receiveFelisInbox(
      post({ id: "seg1", text: "直近2件目が途切れてるね。" }),
      env)).json() as { deduped?: boolean };
    expect(dup.deduped).toBe(true);
    h = await history();
    expect(h.partialId).toBe("");
    expect(h.messages[0]?.text).toContain("切れてたよ。");
  });

  it("stores the final before clearing its partial",
      async () => {
    // A history poll between the two writes must see
    // the final, never neither copy: clearing the
    // partial first made the streaming bubble vanish
    // for a beat (2026-12-25 flicker report).
    const store = new Map<string, unknown>();
    const ops: string[] = [];
    const bucket = {
      async get(key: string) {
        const value = store.get(key);
        return value === undefined ? null : {
          text: async () => value as string, body: value,
        };
      },
      async put(key: string, value: unknown) {
        ops.push(`put:${key}`);
        store.set(key, value);
      },
      async delete(key: string) {
        ops.push(`delete:${key}`);
        store.delete(key);
      },
    };
    const env = { DATA_BUCKET: bucket } as unknown as Env;
    await receiveFelisInbox(post({
      id: "gap1", text: "生成中だよ。", partial: true,
      rev: 1, ts: Date.now(),
    }), env);
    ops.length = 0;
    await receiveFelisInbox(
      post({ id: "gap1", text: "生成中だよ。完了。" }), env);
    expect(ops.indexOf("put:felis-inbox/state.json"))
      .toBeGreaterThanOrEqual(0);
    expect(ops.indexOf("put:felis-inbox/state.json"))
      .toBeLessThan(
        ops.indexOf("delete:felis-inbox/partial.json"));
    // Segmented continuation final: same ordering.
    await receiveFelisInbox(post({
      id: "gap1", partial: true, rev: 2, ts: Date.now(),
      text: "生成中だよ。完了。続きを生成中",
    }), env);
    ops.length = 0;
    await receiveFelisInbox(post({
      id: "gap1", text: "生成中だよ。完了。続きも完了。",
    }), env);
    expect(ops.indexOf("put:felis-inbox/state.json"))
      .toBeLessThan(
        ops.indexOf("delete:felis-inbox/partial.json"));
  });

  it("a final does not wipe the next message's partial",
      async () => {
    const env = makeEnv();
    await receiveFelisInbox(post({
      id: "next1", partial: true, rev: 500, ts: Date.now(),
      text: "次の返事を生成中",
    }), env);
    // Previous message's final lands late (TTS delay).
    await receiveFelisInbox(post({
      id: "prev1", text: "前の返事だよ。",
      ts: Date.now() - 1000,
    }), env);
    const h = await (await readFelisHistory(new Request(
      "https://example.test/v1/felis-inbox/history"), env))
      .json() as { partialId: string;
        messages: Array<{ id: string; partial?: boolean }> };
    expect(h.partialId).toBe("next1");
    expect(h.messages.map(m => m.id)).toEqual(["prev1", "next1"]);
    expect(h.messages[1]?.partial).toBe(true);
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

  it("carries work activity in history, expires stale", async () => {
    const env = makeEnv();
    const now = Date.now();
    await receiveFelisInbox(post({
      activity: true, rev: 10, ts: now,
      items: [{ id: "t1", title: "くらし修正", state: "作業中",
        started: now - 60_000 },
        { id: "", title: "bad" }, { id: "t2", title: "  " }],
    }), env);
    const history = async (known = "") => (await (await readFelisHistory(
      new Request("https://example.test/v1/felis-inbox/history"
        + `?known=${encodeURIComponent(known)}`), env))
      .json()) as { activityRev: number;
        activity: Array<{ id: string; title: string }> };
    let h = await history();
    expect(h.activityRev).toBe(10);
    expect(h.activity.map(i => i.id)).toEqual(["t1"]);
    // An older rev must not resurrect finished work.
    await receiveFelisInbox(post({
      activity: true, rev: 9, ts: now, items: [],
    }), env);
    h = await history();
    expect(h.activity).toHaveLength(1);
    // Clearing with a newer rev empties the panel.
    await receiveFelisInbox(post({
      activity: true, rev: 11, ts: now, items: [],
    }), env);
    h = await history();
    expect(h.activityRev).toBe(11);
    expect(h.activity).toEqual([]);
    // A stale copy (bridge down, no heartbeat) never shows.
    await receiveFelisInbox(post({
      activity: true, rev: 12, ts: now - 181_000,
      items: [{ id: "t3", title: "古い作業", started: now }],
    }), env);
    h = await history();
    expect(h.activityRev).toBe(0);
    expect(h.activity).toEqual([]);
  });

  it("rejects empty id/text", async () => {
    const env = makeEnv();
    expect((await receiveFelisInbox(
      post({ id: "", text: "x" }), env)).status).toBe(400);
    expect((await receiveFelisInbox(
      post({ id: "m", text: "  " }), env)).status).toBe(400);
  });

  it("keeps 200 per side and long text uncut", async () => {
    // 2026-12-25 report: history 50 -> 200, and the two
    // latest long texts vanished (audio post failure +
    // 4000-char cut). Long text must round-trip whole.
    const env = makeEnv();
    const long = "長".repeat(6000);
    await receiveFelisInbox(post({ id: "long1", text: long }), env);
    for (let i = 0; i < 204; i++) {
      await receiveFelisInbox(
        post({ id: `m${i}`, text: `t${i}` }), env);
    }
    const all = await (await readFelisInbox(get(0), env)).json() as
      { messages: Array<{ id: string; text: string }> };
    expect(all.messages).toHaveLength(200);
    expect(all.messages[all.messages.length - 1]?.id).toBe("m203");
    const env2 = makeEnv();
    await receiveFelisInbox(post({ id: "long1", text: long }), env2);
    const kept = await (await readFelisInbox(get(0), env2)).json() as
      { messages: Array<{ text: string }> };
    expect(kept.messages[0]?.text).toBe(long);
  });

  it("streams voice chunks ahead of the final text", async () => {
    // 2026-12-25: sentence chunks synthesized during
    // generation ride the inbox long-poll (vafter) and
    // dedupe by id+idx; the final carries the total so
    // the phone merges without re-reading.
    const env = makeEnv();
    const wav = btoa("RIFF-fake-wav");
    const c0 = await (await receiveFelisInbox(post({
      id: "s1", idx: 0, text: "一文目だよ。",
      voice_chunk: true, audio_b64: wav,
    }), env)).json() as { vseq: number };
    expect(c0.vseq).toBe(1);
    const dupe = await (await receiveFelisInbox(post({
      id: "s1", idx: 0, text: "一文目だよ。",
      voice_chunk: true, audio_b64: wav,
    }), env)).json() as { deduped?: boolean };
    expect(dupe.deduped).toBe(true);
    await receiveFelisInbox(post({
      id: "s1", idx: 1, text: "二文目だよ。",
      voice_chunk: true,
    }), env);
    const early = await (await readFelisInbox(new Request(
      "https://example.test/v1/felis-inbox?after=0&vafter=0"),
      env)).json() as {
        messages: unknown[];
        voice: Array<{ idx: number; audio?: boolean }>;
        voiceSeq: number;
      };
    expect(early.messages).toEqual([]);
    expect(early.voice.map(c => c.idx)).toEqual([0, 1]);
    expect(early.voice[0]?.audio).toBe(true);
    expect(early.voiceSeq).toBe(2);
    const audio = await readFelisInboxAudio(new Request(
      "https://example.test/v1/felis-inbox/audio?voice=1"),
      env);
    expect(audio.status).toBe(200);
    // Old apps (no vafter) never see voice-only wakes.
    const legacy = await (await readFelisInbox(
      get(0), env)).json() as { voice: unknown[] };
    expect(legacy.voice).toEqual([]);
    await receiveFelisInbox(post({
      id: "s1", text: "一文目だよ。二文目だよ。",
      voice_chunks: 2,
    }), env);
    const done = await (await readFelisInbox(new Request(
      "https://example.test/v1/felis-inbox?after=0&vafter=2"),
      env)).json() as {
        messages: Array<{ voiceChunks?: number }>;
        voice: unknown[];
      };
    expect(done.messages[0]?.voiceChunks).toBe(2);
    expect(done.voice).toEqual([]);
    expect((await receiveFelisInbox(post({
      id: "s1", idx: -1, text: "x", voice_chunk: true,
    }), env)).status).toBe(400);
  });

  it("carries a validated irodori plan on voice chunks (irodori-emotion-v1)",
      async () => {
    const env = makeEnv();
    const plan = {
      emotion: "love", intensity: 1.0,
      style_caption: "とても愛おしそうに話す。",
      tagged_text: "[soft, affectionate]大好きだよ。",
      speed_delta: -0.05,
    };
    await receiveFelisInbox(post({
      id: "i1", idx: 0, text: "大好きだよ。",
      voice_chunk: true, irodori: plan,
    }), env);
    // Invalid emotion: plan dropped, chunk kept.
    await receiveFelisInbox(post({
      id: "i1", idx: 1, text: "二文目だよ。",
      voice_chunk: true,
      irodori: { ...plan, emotion: "rage" },
    }), env);
    // Oversize caption/tagged: plan dropped.
    await receiveFelisInbox(post({
      id: "i1", idx: 2, text: "三文目だよ。",
      voice_chunk: true,
      irodori: { ...plan,
        style_caption: "あ".repeat(201) },
    }), env);
    await receiveFelisInbox(post({
      id: "i1", idx: 3, text: "四文目だよ。",
      voice_chunk: true,
      irodori: { ...plan,
        tagged_text: "あ".repeat(601) },
    }), env);
    // Out-of-range numbers clamp; non-object dropped.
    await receiveFelisInbox(post({
      id: "i1", idx: 4, text: "五文目だよ。",
      voice_chunk: true,
      irodori: { ...plan, emotion: "joy",
        intensity: 9, speed_delta: -9 },
    }), env);
    await receiveFelisInbox(post({
      id: "i1", idx: 5, text: "六文目だよ。",
      voice_chunk: true, irodori: "love",
    }), env);
    const read = await (await readFelisInbox(new Request(
      "https://example.test/v1/felis-inbox?after=0&vafter=0"),
      env)).json() as {
        voice: Array<{ idx: number; irodori?: {
          emotion: string; intensity: number;
          style_caption: string; tagged_text: string;
          speed_delta: number;
        } }>;
      };
    expect(read.voice.map(c => c.idx))
      .toEqual([0, 1, 2, 3, 4, 5]);
    expect(read.voice[0]?.irodori).toEqual(plan);
    expect(read.voice[1]?.irodori).toBeUndefined();
    expect(read.voice[2]?.irodori).toBeUndefined();
    expect(read.voice[3]?.irodori).toBeUndefined();
    expect(read.voice[4]?.irodori?.intensity).toBe(1);
    expect(read.voice[4]?.irodori?.speed_delta)
      .toBe(-0.08);
    expect(read.voice[5]?.irodori).toBeUndefined();
    // Dedupe backfill: a chunk stored without a plan
    // gains it from a later copy, same vseq.
    const dupe = await (await receiveFelisInbox(post({
      id: "i1", idx: 1, text: "二文目だよ。",
      voice_chunk: true, irodori: plan,
    }), env)).json() as {
      vseq: number; deduped?: boolean };
    expect(dupe.deduped).toBe(true);
    expect(dupe.vseq).toBe(2);
    const after = await (await readFelisInbox(new Request(
      "https://example.test/v1/felis-inbox?after=0&vafter=1"),
      env)).json() as {
        voice: Array<{ idx: number;
          irodori?: { emotion: string } }>;
      };
    expect(after.voice[0]?.idx).toBe(1);
    expect(after.voice[0]?.irodori?.emotion).toBe("love");
  });

  it("unions attachment refs across same-id copies",
      async () => {
    // 2026-12-26: media vanished when a ref-only copy
    // and a text final raced under one id.
    const env = makeEnv();
    await receiveFelisInbox(post({
      id: "m1", text: "できたよ、見てね。長めの本文だよ。",
    }), env);
    const refOnly = await (await receiveFelisInbox(post({
      id: "m1",
      text: "![a.png](sandbox://workspace/a.png)",
    }), env)).json() as { deduped?: boolean };
    expect(refOnly.deduped).toBeUndefined();
    let all = await (await readFelisInbox(get(0), env))
      .json() as { messages: Array<{ text: string }> };
    expect(all.messages).toHaveLength(1);
    expect(all.messages[0]?.text).toContain("a.png");
    expect(all.messages[0]?.text).toContain("できたよ");
    // Reverse order: ref-only first, longer text after.
    await receiveFelisInbox(post({
      id: "m2",
      text: "![b.mp4](sandbox://workspace/b.mp4)",
    }), env);
    await receiveFelisInbox(post({
      id: "m2", text: "動画だよ、再生してみてね。",
    }), env);
    all = await (await readFelisInbox(get(0), env))
      .json() as { messages: Array<{ text: string }> };
    expect(all.messages).toHaveLength(2);
    expect(all.messages[1]?.text).toContain("b.mp4");
    expect(all.messages[1]?.text).toContain("動画だよ");
    // Exact repost still dedupes.
    const again = await (await receiveFelisInbox(post({
      id: "m2", text: "動画だよ、再生してみてね。",
    }), env)).json() as { deduped?: boolean };
    expect(again.deduped).toBe(true);
  });

  it("renotifies on continuation growth, pins audioSeq",
      async () => {
    // 2026-12-29 audit: text-only growth and ref-only
    // growth both re-notify; audio stays keyed by the
    // seq it was stored under.
    const env = makeEnv();
    const wav = btoa("RIFF-fake-wav");
    await receiveFelisInbox(post({
      id: "r1", text: "途中までの文だよ。",
      audio_b64: wav,
    }), env);
    await receiveFelisInbox(post({
      id: "r1",
      text: "途中までの文だよ。続きも書けたよ、ゆうき。",
    }), env);
    let all = await (await readFelisInbox(get(1), env))
      .json() as { messages: Array<{
        seq: number; renotify?: boolean;
        audioSeq?: number; text: string }> };
    expect(all.messages).toHaveLength(1);
    expect(all.messages[0]?.renotify).toBe(true);
    expect(all.messages[0]?.seq).toBeGreaterThan(1);
    expect(all.messages[0]?.audioSeq).toBe(1);
    expect(all.messages[0]?.text).toContain("続きも");
    const audio = await readFelisInboxAudio(new Request(
      "https://example.test/v1/felis-inbox/audio?seq="
      + all.messages[0]?.audioSeq), env);
    expect(audio.status).toBe(200);
    // Ref-only continuation also renotifies.
    const before = all.messages[0]?.seq ?? 0;
    await receiveFelisInbox(post({
      id: "r1",
      text: "![ok](sandbox://workspace/"
        + "felis-stamps/ok.webp)",
    }), env);
    all = await (await readFelisInbox(get(before), env))
      .json() as typeof all;
    expect(all.messages).toHaveLength(1);
    expect(all.messages[0]?.renotify).toBe(true);
    expect(all.messages[0]?.text).toContain("ok.webp");
    expect(all.messages[0]?.text).toContain("続きも");
  });

  it("chat-log archive: 100-batch both sides, seed kept",
      async () => {
    const store = new Map<string, unknown>();
    const env = { DATA_BUCKET: {
      async get(key: string) {
        const v = store.get(key);
        return v === undefined ? null
          : { text: async () => v as string, body: v };
      },
      async put(key: string, v: unknown) {
        store.set(key, v);
      },
      async delete(key: string) { store.delete(key); },
    } } as unknown as Env;
    for (let i = 1; i <= 99; i++) {
      await receiveFelisInbox(
        post({ id: "f" + i, text: "返信" + i }), env);
    }
    expect([...store.keys()].filter(
      k => k.startsWith("chat-log/"))).toHaveLength(0);
    await receiveFelisInbox(
      post({ id: "f100", text: "返信100",
        speaker: "workers" }), env);
    const felisBatches = [...store.keys()].filter(
      k => k.startsWith("chat-log/felis/"));
    expect(felisBatches).toHaveLength(1);
    const batch = JSON.parse(
      store.get(felisBatches[0]!) as string) as
      Array<{ id: string; speaker?: string }>;
    expect(batch).toHaveLength(100);
    expect(batch[99]?.speaker).toBe("workers");
    // User side: main + workers-origin replies archive too.
    const replyPost = (body: unknown) => new Request(
      "https://example.test/v1/felis-inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    for (let i = 1; i <= 100; i++) {
      await receiveFelisReply(replyPost({
        id: "u" + i, text: "発言" + i,
        ...(i === 100 ? { origin: "workers" } : {}),
      }), env);
    }
    const userBatches = [...store.keys()].filter(
      k => k.startsWith("chat-log/user/"));
    expect(userBatches).toHaveLength(1);
    const ub = JSON.parse(
      store.get(userBatches[0]!) as string) as
      Array<{ origin?: string }>;
    expect(ub).toHaveLength(100);
    expect(ub[99]?.origin).toBe("workers");
  });

  it("chat-log CAS: concurrent post is not overwritten",
      async () => {
    const store = new Map<string, string>();
    let version = 0;
    let raced = true;
    const env = { DATA_BUCKET: {
      async get(key: string) {
        const v = store.get(key);
        return v === undefined ? null : {
          text: async () => v, body: v,
          etag: "v" + version,
        };
      },
      async put(key: string, v: string,
          opts?: { onlyIf?: { etagMatches?: string } }) {
        if (key === "felis-inbox/state.json" && !raced) {
          raced = true;
          // Concurrent writer lands first.
          const cur = JSON.parse(
            store.get(key) ?? '{"seq":0,"messages":[]}');
          cur.seq += 1;
          cur.messages.push({ seq: cur.seq, id: "other",
            text: "同時投稿", ts: 1 });
          cur.archivePending = [
            ...(cur.archivePending ?? []),
            { seq: cur.seq, id: "other",
              text: "同時投稿", ts: 1 }];
          store.set(key, JSON.stringify(cur));
          version += 1;
          return null;
        }
        if (opts?.onlyIf?.etagMatches !== undefined
            && opts.onlyIf.etagMatches !== "v" + version) {
          return null;
        }
        store.set(key, v);
        version += 1;
        return { etag: "v" + version };
      },
      async delete(key: string) { store.delete(key); },
    } } as unknown as Env;
    await receiveFelisInbox(
      post({ id: "seed", text: "最初" }), env);
    raced = false;
    const res = await receiveFelisInbox(
      post({ id: "mine", text: "自分の投稿" }), env);
    expect(res.status).toBe(200);
    const state = JSON.parse(
      store.get("felis-inbox/state.json")!) as {
        messages: Array<{ id: string }>;
        archivePending: Array<{ id: string }> };
    expect(state.messages.map(m => m.id))
      .toEqual(["seed", "other", "mine"]);
    expect(state.archivePending.map(m => m.id))
      .toEqual(["seed", "other", "mine"]);
  });

  it("chat-log: load failure 503s, never overwrites",
      async () => {
    let puts = 0;
    const env = { DATA_BUCKET: {
      async get() { throw new Error("r2 down"); },
      async put() { puts += 1; },
      async delete() {},
    } } as unknown as Env;
    const res = await receiveFelisInbox(
      post({ id: "x", text: "本文" }), env);
    expect(res.status).toBe(503);
    expect(puts).toBe(0);
  });

  it("chat-log: archive copy redacts secret tokens",
      async () => {
    const store = new Map<string, unknown>();
    const env = { DATA_BUCKET: {
      async get(key: string) {
        const v = store.get(key);
        return v === undefined ? null
          : { text: async () => v as string, body: v };
      },
      async put(key: string, v: unknown) {
        store.set(key, v);
      },
      async delete(key: string) { store.delete(key); },
    } } as unknown as Env;
    await receiveFelisInbox(post({
      id: "s1",
      text: "token: ghp_0123456789abcdefghij です",
    }), env);
    const state = JSON.parse(store.get(
      "felis-inbox/state.json") as string) as {
        messages: Array<{ text: string }>;
        archivePending: Array<{ text: string }> };
    expect(state.messages[0]?.text).toContain("ghp_");
    expect(state.archivePending[0]?.text)
      .not.toContain("ghp_");
    expect(state.archivePending[0]?.text)
      .toContain("[redacted]");
  });
});
