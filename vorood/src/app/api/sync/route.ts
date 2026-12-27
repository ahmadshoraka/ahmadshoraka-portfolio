import { z } from "zod";
import { ApiError } from "@/lib/server/api-error";
import { readJson } from "@/lib/server/request";
import { signedInRoute } from "@/lib/server/signed-in-route";
import { synchronize } from "@/lib/server/sync";
import { isValidId, MAX_CHANGES, type SyncRequest } from "@/lib/sync/protocol";

export const runtime = "nodejs";

const MAX_BYTES = 1024 * 1024;

const id = z.string().refine(isValidId);
const mode = z.enum(["join", "restore"]).optional();

// Meals and profiles are checked one by one later: a bad one must not block the rest.
const bodySchema = z.object({
  userId: z.string(),
  epoch: z.string().max(100).nullable(),
  since: z.number().int().min(0),
  changes: z
    .array(
      z.union([
        z.object({ change: id, id, deleted: z.literal(true) }),
        z.object({ change: id, id, entry: z.unknown(), mode }),
      ]),
    )
    .max(MAX_CHANGES),
  profile: z.object({ change: id, profile: z.unknown(), mode }).optional(),
});

export const POST = signedInRoute(async (request, _config, user) => {
  const body = await readJson(request, bodySchema, MAX_BYTES);
  if (body.userId !== user.id) throw new ApiError(409, "other_account");
  return Response.json(await synchronize(user.id, body as SyncRequest));
});
