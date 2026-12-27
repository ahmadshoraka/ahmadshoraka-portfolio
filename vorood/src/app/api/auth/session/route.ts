import { accountRoute, accountsFor } from "@/lib/server/account-gate";
import { findSession } from "@/lib/server/sessions";

export const runtime = "nodejs";

const currentSession = accountRoute(async (request, config) => {
  const session = await findSession(request, config);
  const response = Response.json({
    enabled: true,
    signupOpen: config.inviteCode !== null,
    user: session?.user ?? null,
  });
  session?.keepAlive(response);
  return response;
});

/** Unlike the other account routes, answers while accounts are off, so the app can hide them. */
export async function GET(request: Request) {
  if (accountsFor(request)) return currentSession(request, undefined);
  return Response.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });
}
