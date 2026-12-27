import { z } from "zod";
import { accountRoute } from "@/lib/server/account-gate";
import { logIn } from "@/lib/server/accounts";
import { clientAddress, readJson } from "@/lib/server/request";
import { closeSession, setSessionCookie } from "@/lib/server/sessions";

export const runtime = "nodejs";

const bodySchema = z.object({
  username: z.string().max(100),
  password: z.string().max(1000),
});

export const POST = accountRoute(async (request, config) => {
  const input = await readJson(request, bodySchema);
  const { user, token } = await logIn(clientAddress(request), input);
  await closeSession(request, config);
  const response = Response.json({ user });
  setSessionCookie(response, config, token);
  return response;
});
