import { buildWorker, worksOffline } from "@/lib/server/offline";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return new Response(await buildWorker(worksOffline(request.headers)), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
  });
}
