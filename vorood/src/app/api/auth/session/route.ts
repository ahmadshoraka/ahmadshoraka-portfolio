import { accountsFor } from "@/lib/server/account-gate";

export const runtime = "nodejs";

/** Always answers, so the app can tell whether to show anything about accounts. */
export async function GET(request: Request) {
  return Response.json(
    { enabled: accountsFor(request) !== null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
