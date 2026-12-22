import { describe, expect, it, vi, afterEach } from "vitest";
import {
  createClient,
  login,
  pairing,
  roomIdentifier,
  roomTitle,
  submissionId,
  syncPath,
  toggleOption,
} from "./client";

const origin = "https://hive.example:9443";
const ticket = "hmp_" + "x".repeat(43);
const code = origin + "/#superhive-mobile=" + ticket;
const session = { origin, token: "hms_" + "a".repeat(43), expiresAt: "2030-01-01T00:00:00.000Z" };
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("mobile client", () => {
  it.each([
    ["website-release-2026-12-22-cn", "website-release-2026-12-22-en"],
    ["W".repeat(63) + "1", "W".repeat(63) + "2"],
    ["a".repeat(31) + "1" + "a".repeat(32), "a".repeat(31) + "2" + "a".repeat(32)],
  ])("keeps the full duplicate room id %s separate from the visible title", (first, second) => {
    const rooms = [first, second].map((id) => ({ id, name: "界面设计" }));
    for (const room of rooms) {
      expect(roomIdentifier(room, rooms)).toBe(room.id);
      expect(roomTitle(room, rooms)).toBe(room.id + " · " + room.name);
      expect(roomIdentifier(room, [room])).toBeUndefined();
    }
  });

  it("only accepts the dedicated HTTPS code", () => {
    expect(pairing(" " + code + " ")).toEqual({ origin, ticket });
    for (const invalid of [
      "http" + code.slice(5),
      code + "?",
      code.replace("hmp_", "hop_"),
      code.replace(origin, origin + "/sub"),
      code.replace("hive.example", "user@hive.example"),
      code.replace("hive.example", "hive.example?token=1"),
      code.replace("https:", "ftp:"),
      code.replace("9443", "99999"),
      code.replace("hmp_", "hms_"),
      origin + "/?login=" + ticket,
      origin + "/#superhive-mobile=",
      code + code,
    ])
      expect(pairing(invalid)).toBeUndefined();
  });
  it("keeps credentials out of URLs and uses a single login POST", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(session));
    vi.stubGlobal("fetch", fetch);
    await expect(login(code, "Android")).resolves.toEqual(session);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      origin + "/api/mobile/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ ticket, deviceName: "Android" }),
        redirect: "error",
        credentials: "omit",
      }),
    );
  });
  it("reuses a validated snapshot only for the same scope and never masks revocation", async () => {
    const data = { canAct: true, rooms: [] };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(data, { headers: { etag: '"v1"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(Response.json({ ...data, artifacts: [] }))
      .mockResolvedValueOnce(Response.json({ code: "MOBILE_LOGIN_REQUIRED" }, { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    const client = createClient(session);
    const path = syncPath({ room: "studio", before: 41 });
    const first = await client.sync(path);
    expect(await client.sync(path)).toBe(first);
    expect(fetch.mock.calls[1]?.[1].headers["If-None-Match"]).toBe('"v1"');
    expect((await client.sync(syncPath({ artifacts: true }))).artifacts).toEqual([]);
    expect(fetch.mock.calls[2]?.[1].headers["If-None-Match"]).toBeUndefined();
    await expect(client.sync(path)).rejects.toMatchObject({ status: 401 });
    expect(
      fetch.mock.calls.every(
        ([url, opts]) =>
          !url.includes(session.token) && opts.headers.Authorization === "Bearer " + session.token,
      ),
    ).toBe(true);
  });
  it("only retries writes when requested and preserves the id until the payload changes", async () => {
    let seq = 0;
    const ids = submissionId(() => String(++seq));
    const payload = { room: "studio", content: "继续" };
    expect(ids.get(payload)).toBe(ids.get({ ...payload }));
    expect(ids.get({ ...payload, room: "other" })).toBe("2");
    expect(ids.get({ ...payload, room: "other", content: "停止" })).toBe("3");
    ids.clear();
    expect(ids.get({ ...payload, room: "other", content: "停止" })).toBe("4");
    const fetch = vi.fn().mockRejectedValue(Error("offline"));
    vi.stubGlobal("fetch", fetch);
    await expect(
      createClient(session).act("studio", {
        type: "message.send",
        content: "继续",
        clientMessageId: "a",
      }),
    ).rejects.toThrow("offline");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("keeps single and multiple selections separate", () => {
    expect(toggleOption(["A"], "B", false)).toEqual(["B"]);
    expect(toggleOption(["A"], "B", true)).toEqual(["A", "B"]);
    expect(toggleOption(["A", "B"], "A", true)).toEqual(["B"]);
    expect(toggleOption(["A"], "A", false)).toEqual([]);
  });
});
