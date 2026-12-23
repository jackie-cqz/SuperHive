import { describe, expect, it, vi } from "vitest";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { adaptGeminiToolList, geminiToolSchema } from "./gemini-tool-schema.js";

const FORBIDDEN = [
  "$schema",
  "additionalProperties",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "default",
  "$ref",
  "oneOf",
  "allOf",
];

function keys(schema: unknown, found = new Set<string>()): Set<string> {
  if (!schema || typeof schema !== "object") return found;
  if (Array.isArray(schema)) {
    for (const item of schema) keys(item, found);
    return found;
  }
  for (const [key, value] of Object.entries(schema)) {
    found.add(key === "format" && value === "uuid" ? "format:uuid" : key);
    keys(value, found);
  }
  return found;
}

describe("Gemini 工具清单", () => {
  it("去掉网关会拒收的字段，保留说明、必填和取值范围", () => {
    const schema = geminiToolSchema({
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object",
      additionalProperties: false,
      required: ["content"],
      properties: {
        content: { type: "string", minLength: 1, maxLength: 100000, description: "正文" },
        messageId: { type: "string", format: "uuid", description: "消息 ID" },
        slot: { type: "string", enum: ["ready", "blocked"] },
        room: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
        assigneeId: {
          anyOf: [{ type: "string", format: "uuid" }, { type: "null" }],
          default: null,
          description: "负责人",
        },
        expectedVersion: { type: "integer", exclusiveMinimum: 0, maximum: 100 },
        timeoutSeconds: { type: "integer", minimum: 1, maximum: 30, default: 20 },
      },
    });
    expect(
      [...keys(schema)].filter((key) => FORBIDDEN.includes(key) || key === "format:uuid"),
    ).toEqual([]);
    expect(schema).toMatchObject({
      type: "object",
      required: ["content"],
      properties: {
        content: { type: "string", minLength: 1, description: "正文" },
        messageId: { type: "string", description: "消息 ID" },
        slot: { enum: ["ready", "blocked"] },
        room: { pattern: "^[A-Za-z0-9_-]+$" },
        assigneeId: { type: "string", nullable: true, description: "负责人" },
        expectedVersion: { type: "integer", minimum: 1, maximum: 100 },
        timeoutSeconds: { type: "integer", minimum: 1, maximum: 30 },
      },
    });
    expect(schema.properties).not.toHaveProperty("assigneeId.anyOf");
    expect(JSON.stringify(schema.properties)).not.toContain("default");
  });

  it("只改同一次 tools/list 的回包", async () => {
    const send = vi.fn<Transport["send"]>().mockResolvedValue(undefined);
    const transport = { send };
    adaptGeminiToolList(transport, [
      { method: "tools/list", id: 1 },
      { method: "ping", id: 2 },
    ]);
    const listed = {
      jsonrpc: "2.0" as const,
      id: 1,
      result: {
        tools: [
          {
            name: "hive_room_read",
            inputSchema: { type: "object", $schema: "draft", properties: {} },
          },
        ],
      },
    };
    const other = { jsonrpc: "2.0" as const, id: 2, result: { ok: true } };
    await transport.send(other);
    await transport.send(listed);
    expect(send.mock.calls[0]?.[0]).toBe(other);
    expect(listed.result.tools[0]?.inputSchema).toEqual({ type: "object", properties: {} });
  });
});
