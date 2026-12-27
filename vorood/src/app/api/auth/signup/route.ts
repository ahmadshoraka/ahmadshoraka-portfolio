import { z } from "zod";
import { accountRoute } from "@/lib/server/account-gate";
import { signUp } from "@/lib/server/accounts";
import { clientAddress, readJson } from "@/lib/server/request";
import { closeSession, setSessionCookie } from "@/lib/server/sessions";

export const runtime = "nodejs";

const bodySchema = z.object({
  username: z.string().max(100),
  password: z.string().max(1000),
  inviteCode: z.string().max(200),
});

export const POST = accountRoute(async (request, config) => {
  const input = await readJson(request, bodySchema);
  const { user, token, recoveryCode } = await signUp(config, clientAddress(request), input);
  await closeSession(request, config);
  const response = Response.json({ user, recoveryCode }, { status: 201 });
  setSessionCookie(response, config, token);
  return response;
});
