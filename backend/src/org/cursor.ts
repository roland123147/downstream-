import { z } from "zod";

const cursorSchema = z
  .object({
    PK: z.string().startsWith("INCIDENT#"),
    SK: z.literal("METADATA"),
    GSI1PK: z.literal("FEED#HARARE"),
    GSI1SK: z.string(),
  })
  .strict();

export class InvalidCursorError extends Error {}

export function decodeOrgCursor(
  token: string | undefined,
): Record<string, string> | undefined {
  if (!token) return undefined;
  if (token.length > 2_048) throw new InvalidCursorError("Cursor is too large.");
  try {
    const value: unknown = JSON.parse(
      Buffer.from(token, "base64url").toString("utf8"),
    );
    const parsed = cursorSchema.safeParse(value);
    if (!parsed.success) throw new InvalidCursorError("Cursor is invalid.");
    return parsed.data;
  } catch (error) {
    if (error instanceof InvalidCursorError) throw error;
    throw new InvalidCursorError("Cursor is invalid.");
  }
}

export function encodeOrgCursor(
  cursor: Record<string, unknown> | undefined,
): string | undefined {
  if (!cursor) return undefined;
  const parsed = cursorSchema.safeParse(cursor);
  if (!parsed.success) throw new Error("DynamoDB returned an invalid cursor.");
  return Buffer.from(JSON.stringify(parsed.data)).toString("base64url");
}
