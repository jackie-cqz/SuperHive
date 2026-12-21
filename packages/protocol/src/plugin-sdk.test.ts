import { it, expect, vi } from "vitest";
import { createPluginClient } from "./plugin-sdk.js";

function setup() {
  let listener: ((event: MessageEvent) => void) | undefined;
  const parent = { postMessage: vi.fn() };
  const frame = {
    parent,
    setTimeout,
    clearTimeout,
    addEventListener: (_: string, fn: (event: MessageEvent) => void) => {
      listener = fn;
    },
    removeEventListener: vi.fn(),
  };
  const receive = (data: object, source: object = parent) =>
    listener?.({ source, data: { superhive: 1, ...data } } as MessageEvent);
  return { client: createPluginClient(frame as unknown as Window), receive, parent, frame };
}
it("accepts responses only from its parent and recognizes a legacy host", async () => {
  const { client, receive, parent, frame } = setup();
  const capability = client.host.has("actions.run");
  expect(parent.postMessage).toHaveBeenCalledWith(
    { superhive: 1, id: 1, kind: "request", method: "host.has", params: { method: "actions.run" } },
    "*",
  );
  receive({ kind: "result", id: 1, result: true }, {});
  receive({ kind: "error", id: 1, code: "UNKNOWN_METHOD", message: "No such method" });
  expect(await capability).toBe(false);
  const get = client.records.list({ resource: "issues" });
  const other = client.storage.get("filter");
  receive({ kind: "result", id: 3, result: { value: "x" } });
  expect(await other).toEqual({ value: "x" });
  client.dispose();
  await expect(get).rejects.toMatchObject({ code: "DISCONNECTED" });
  await expect(client.context.get()).rejects.toMatchObject({ code: "DISCONNECTED" });
  expect(frame.removeEventListener).toHaveBeenCalledOnce();
});
it("unsubscribes and removes listeners after a failed subscription", async () => {
  const { client, receive } = setup();
  const listener = vi.fn();
  const event = { kind: "event", event: "plugin.records.changed", data: { type: "resync" } };
  const denied = client.events.subscribe(listener);
  receive({ kind: "error", id: 1, code: "PERMISSION_DENIED" });
  await expect(denied).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
  receive(event);
  expect(listener).not.toHaveBeenCalled();
  const subscription = client.events.subscribe(listener);
  receive({ kind: "result", id: 2 });
  const off = await subscription;
  receive(event);
  off();
  receive(event);
  expect(listener.mock.calls).toEqual([[event.data]]);
  client.dispose();
});
