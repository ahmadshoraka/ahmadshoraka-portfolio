import type { z } from "zod";
import { ApiError } from "./api-error";

/** Reads a JSON body without ever holding more than maxBytes of it. */
export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = 8 * 1024,
): Promise<T> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new ApiError(413, "too_large");
    }
    chunks.push(value);
  }
  let json: unknown;
  try {
    json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ApiError(400, "invalid_body");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiError(400, "invalid_body");
  return parsed.data;
}

/**
 * The address the reverse proxy saw. It appends that address to the end of
 * X-Forwarded-For; everything before it was sent by the client and can be fake.
 * Requests without the header all count as one address.
 */
export function clientAddress(request: Request): string {
  const last = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim().toLowerCase();
  if (!last) return "unknown";
  const address = last.replace(/^::ffff:(?=\d+\.)/, "");
  if (!address.includes(":")) return address;
  // One IPv6 customer owns a whole /64, so count it as one address.
  const [head, tail] = address.split("::");
  const groups = head.split(":").filter(Boolean);
  if (tail !== undefined) {
    const after = tail.split(":").filter(Boolean);
    while (groups.length + after.length < 8) groups.push("0");
    groups.push(...after);
  }
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}
