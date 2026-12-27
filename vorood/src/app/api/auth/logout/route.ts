import { accountRoute } from "@/lib/server/account-gate";
import { clearSessionCookie, closeSession } from "@/lib/server/sessions";

export const runtime = "nodejs";

export const POST = accountRoute(async (request, config) => {
  await closeSession(request, config);
  const response = Response.json({ ok: true });
  clearSessionCookie(response, config);
  return response;
});
