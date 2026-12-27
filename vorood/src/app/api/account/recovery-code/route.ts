import { z } from "zod";
import { renewRecoveryCode } from "@/lib/server/accounts";
import { clientAddress, readJson } from "@/lib/server/request";
import { signedInRoute } from "@/lib/server/signed-in-route";

export const runtime = "nodejs";

const bodySchema = z.object({ password: z.string().max(1000) });

export const POST = signedInRoute(async (request, _config, user) => {
  const { password } = await readJson(request, bodySchema);
  const recoveryCode = await renewRecoveryCode(user, clientAddress(request), password);
  return Response.json({ recoveryCode });
});
