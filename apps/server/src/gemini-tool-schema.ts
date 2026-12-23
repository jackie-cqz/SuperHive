import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

/**
 * Gemini 函数声明只收 OpenAPI 的一小部分字段。zod 转出来的 JSON Schema 多出来的
 * `$schema`、`additionalProperties`、`format: uuid`、`default`、`exclusiveMinimum`
 * 会让网关整次请求回 HTTP 400，且不指出是哪个字段。这里只改给模型看的清单，
 * 调用时仍按原来的 Zod 校验。
 */
const KEPT = new Set([
  "type",
  "format",
  "title",
  "description",
  "nullable",
  "enum",
  "items",
  "properties",
  "required",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "pattern",
  "anyOf",
]);

const FORMATS = new Set(["float", "double", "int32", "int64", "date-time"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isNullSchema(value: unknown): boolean {
  return isRecord(value) && value.type === "null";
}

export function geminiToolSchema(schema: unknown): Record<string, unknown> {
  if (!isRecord(schema)) return { type: "object", properties: {} };
  const input = schema;
  // Gemini 认 anyOf，不认 oneOf。zod 偶尔会写出其中一种。
  const union = Array.isArray(input.anyOf)
    ? input.anyOf
    : Array.isArray(input.oneOf)
      ? input.oneOf
      : undefined;
  const nullBranch = union?.some((item) => isNullSchema(item)) ?? false;
  const branches = union?.filter((item) => !isNullSchema(item));
  if (branches && nullBranch && branches.length === 1) {
    const inner = geminiToolSchema(branches[0]);
    inner.nullable = true;
    if (typeof input.description === "string" && inner.description === undefined)
      inner.description = input.description;
    return inner;
  }

  const out: Record<string, unknown> = {};
  if (Array.isArray(input.type)) {
    const types = input.type.filter((item) => item !== "null");
    if (types.length === 1 && typeof types[0] === "string") out.type = types[0];
    if (input.type.includes("null")) out.nullable = true;
  }

  for (const [key, value] of Object.entries(input)) {
    if (key === "format") {
      if (typeof value === "string" && FORMATS.has(value)) out.format = value;
      continue;
    }
    if (key === "const" && (typeof value === "string" || typeof value === "number")) {
      out.enum = [String(value)];
      continue;
    }
    if ((key === "anyOf" || key === "oneOf") && branches && union) {
      if (key === "oneOf" && Array.isArray(input.anyOf)) continue;
      const next = branches.map((item) => geminiToolSchema(item));
      if (next.length === 1) Object.assign(out, next[0]);
      else if (next.length > 1) out.anyOf = next;
      continue;
    }
    if (key === "type" && Array.isArray(value)) continue;
    if (!KEPT.has(key)) continue;
    if (key === "properties" && isRecord(value)) {
      out.properties = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [name, geminiToolSchema(child)]),
      );
    } else if (key === "items") {
      out.items = geminiToolSchema(value);
    } else {
      out[key] = value;
    }
  }

  const tighten = (name: "minimum" | "maximum", exclusive: unknown, step: number) => {
    if (typeof exclusive !== "number") return;
    const next = out.type === "integer" ? Math.trunc(exclusive) + step : exclusive;
    const current = out[name];
    out[name] =
      typeof current === "number"
        ? name === "minimum"
          ? Math.max(current, next)
          : Math.min(current, next)
        : next;
  };
  tighten("minimum", input.exclusiveMinimum, 1);
  tighten("maximum", input.exclusiveMaximum, -1);

  if (nullBranch) out.nullable = true;
  if (out.type === undefined && isRecord(out.properties)) out.type = "object";
  if (out.type === undefined && out.items) out.type = "array";
  if (out.type === undefined && !out.anyOf) out.type = "object";
  return out;
}

/** 只改本次 POST 里 tools/list 的回包。其它方法和别的请求原样转发。 */
export function adaptGeminiToolList(transport: Pick<Transport, "send">, body: unknown): void {
  const listIds = new Set<string | number>();
  for (const request of Array.isArray(body) ? body : [body]) {
    if (
      isRecord(request) &&
      request.method === "tools/list" &&
      (typeof request.id === "string" || typeof request.id === "number")
    )
      listIds.add(request.id);
  }
  if (!listIds.size) return;
  const send = transport.send.bind(transport);
  transport.send = async (message, options) => {
    if ("result" in message && listIds.has(message.id)) {
      const result = message.result;
      if (isRecord(result) && Array.isArray(result.tools)) {
        for (const tool of result.tools) {
          if (!isRecord(tool)) continue;
          if ("inputSchema" in tool) tool.inputSchema = geminiToolSchema(tool.inputSchema);
          if ("outputSchema" in tool) tool.outputSchema = geminiToolSchema(tool.outputSchema);
        }
      }
    }
    await send(message, options);
  };
}
