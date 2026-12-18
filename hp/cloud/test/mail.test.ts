import { describe, expect, it } from "vitest";
import { parseMail, readMail } from "../src/mail";
import type { Env } from "../src/sources";

const NOW = Date.parse("2026-12-19T08:00:00+09:00");

describe("mail ingest payload", () => {
  it("normalizes, sorts newest first and counts unread", () => {
    const payload = parseMail({
      updated_at: "2026-12-19T08:00:00+09:00",
      messages: [
        {
          id: "a", from: "x@example.com", subject: "古い",
          snippet: "s", body: "b", date: "2026-12-18T10:00:00+09:00",
          unread: false,
        },
        {
          id: "b", from: "y@example.com", subject: "新しい",
          date: NOW, unread: true, labels: ["INBOX", "UNREAD"],
          attachments: [{ name: "a.pdf", size: 123 }],
        },
        { id: "b", from: "dup", subject: "dup", date: NOW },
      ],
    }, NOW);
    expect(payload?.messages.map((m) => m.id)).toEqual(["b", "a"]);
    expect(payload?.unreadCount).toBe(1);
    expect(payload?.messages[0]?.attachments)
      .toEqual([{ name: "a.pdf", size: 123 }]);
    expect(payload?.updatedAt).toBe("2026-12-18T23:00:00.000Z");
  });

  it("truncates huge bodies and rejects invalid messages", () => {
    const payload = parseMail({
      messages: [{
        id: "a", from: "x", subject: "s", date: NOW,
        body: "x".repeat(50_000),
      }],
    }, NOW);
    expect(payload?.messages[0]?.body.length).toBe(20_000);
    expect(parseMail({ messages: [{ id: "", date: NOW }] }, NOW))
      .toBeNull();
    expect(parseMail({
      messages: [{ id: "a", from: "x", subject: "s", date: "no" }],
    }, NOW)).toBeNull();
    expect(parseMail({ messages: "x" }, NOW)).toBeNull();
  });

  it("reads back the stored R2 payload", async () => {
    const stored = parseMail({
      messages: [{
        id: "a", from: "x@example.com", subject: "件名",
        snippet: "概要", body: "本文", date: NOW, unread: true,
      }],
    }, NOW);
    const env = {
      DATA_BUCKET: {
        get: async () => ({
          text: async () => JSON.stringify(stored),
        }),
      },
    } as unknown as Env;
    const response = await readMail(env);
    expect(response.status).toBe(200);
    const body = await response.json() as {
      messages: Array<{ subject: string }>; unreadCount: number;
    };
    expect(body.messages[0]?.subject).toBe("件名");
    expect(body.unreadCount).toBe(1);
  });
});
