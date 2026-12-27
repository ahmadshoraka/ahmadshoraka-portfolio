import { z } from "zod";
import { changePassword } from "@/lib/server/accounts";
import { clientAddress, readJson } from "@/lib/server/request";
import { setSessionCookie } from "@/lib/server/sessions";
import { signedInRoute } from "@/lib/server/signed-in-route";

export const runtime = "nodejs";

const bodySchema = z.object({
  password: z.string().max(1000),
  newPassword: z.string().max(1000),
});

export const POST = signedInRoute(async (request, config, user) => {
  const input = await readJson(request, bodySchema);
  const token = await changePassword(user, clientAddress(request), input);
  const response = Response.json({ ok: true });
  setSessionCookie(response, config, token);
  return response;
});
