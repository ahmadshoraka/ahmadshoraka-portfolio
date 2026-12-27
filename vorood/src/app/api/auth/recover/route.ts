import { z } from "zod";
import { accountRoute } from "@/lib/server/account-gate";
import { recover } from "@/lib/server/accounts";
import { clientAddress, readJson } from "@/lib/server/request";
import { setSessionCookie } from "@/lib/server/sessions";

export const runtime = "nodejs";

const bodySchema = z.object({
  username: z.string().max(100),
  recoveryCode: z.string().max(100),
  newPassword: z.string().max(1000),
});

export const POST = accountRoute(async (request, config) => {
  const input = await readJson(request, bodySchema);
  const { user, token, recoveryCode } = await recover(clientAddress(request), input);
  const response = Response.json({ user, recoveryCode });
  setSessionCookie(response, config, token);
  return response;
});
