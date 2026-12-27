import { z } from "zod";
import { deleteAccount } from "@/lib/server/accounts";
import { clientAddress, readJson } from "@/lib/server/request";
import { clearSessionCookie } from "@/lib/server/sessions";
import { signedInRoute } from "@/lib/server/signed-in-route";

export const runtime = "nodejs";

const bodySchema = z.object({ password: z.string().max(1000) });

export const POST = signedInRoute(async (request, config, user) => {
  const { password } = await readJson(request, bodySchema);
  await deleteAccount(user, clientAddress(request), password);
  const response = Response.json({ ok: true });
  clearSessionCookie(response, config);
  return response;
});
