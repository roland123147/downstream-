import { createHash } from "node:crypto";
import type { HttpEvent, RateLimitStore } from "./model";

const WINDOW_SECONDS = 60 * 60;
const WINDOW_MILLISECONDS = WINDOW_SECONDS * 1_000;

export type RateLimitResult =
  | { allowed: true; deviceHash: string }
  | { allowed: false; reason: "missing-device" | "limited" };

export function rateLimitRetryAfter(now: Date): number {
  const secondsIntoWindow = Math.floor((now.getTime() / 1_000) % WINDOW_SECONDS);
  return WINDOW_SECONDS - secondsIntoWindow;
}

function header(event: HttpEvent, name: string): string | undefined {
  const entry = Object.entries(event.headers ?? {}).find(
    ([key]) => key.toLowerCase() === name,
  );
  return entry?.[1]?.trim();
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function checkRateLimits(
  store: RateLimitStore,
  event: HttpEvent,
  action: "report" | "confirmation",
  now: Date,
): Promise<RateLimitResult> {
  const deviceId = header(event, "x-device-id");
  if (!deviceId || deviceId.length > 100) {
    return { allowed: false, reason: "missing-device" };
  }

  const limits =
    action === "report"
      ? { device: 5, ip: 20 }
      : { device: 30, ip: 60 };
  const windowStart =
    Math.floor(now.getTime() / WINDOW_MILLISECONDS) * WINDOW_SECONDS;
  const expiresAt = windowStart + WINDOW_SECONDS * 2;
  const subjects = [
    { value: `device:${action}:${deviceId}`, limit: limits.device },
    ...(event.requestContext?.http?.sourceIp
      ? [
          {
            value: `ip:${action}:${event.requestContext.http.sourceIp}`,
            limit: limits.ip,
          },
        ]
      : []),
  ];

  for (const subject of subjects) {
    const allowed = await store.consume(
      hash(subject.value),
      windowStart,
      expiresAt,
      subject.limit,
    );
    if (!allowed) return { allowed: false, reason: "limited" };
  }

  return { allowed: true, deviceHash: hash(deviceId) };
}
