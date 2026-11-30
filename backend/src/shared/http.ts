import type { HttpResponse } from "./model";

export function jsonResponse(
  statusCode: number,
  body: unknown,
  headers: Record<string, string> = {},
): HttpResponse {
  return {
    statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
    body: JSON.stringify(body),
  };
}

const INVALID_JSON = Symbol("invalid-json");

export function parseJsonBody(
  body: string | undefined,
  isBase64Encoded = false,
): unknown | typeof INVALID_JSON {
  if (!body) return INVALID_JSON;
  try {
    const text = isBase64Encoded
      ? Buffer.from(body, "base64").toString("utf8")
      : body;
    return JSON.parse(text);
  } catch {
    return INVALID_JSON;
  }
}

export function isInvalidJson(value: unknown): value is typeof INVALID_JSON {
  return value === INVALID_JSON;
}
