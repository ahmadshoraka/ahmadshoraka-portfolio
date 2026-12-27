import { NextResponse } from "next/server";
import { z } from "zod";
import { estimateFromIngredientsText } from "@/lib/foods/estimate-ingredients";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";

const bodySchema = z.object({
  text: z.string().min(1).max(4000),
  mealName: z.string().max(120).optional(),
});

/**
 * Estimate calories/macros from free-text ingredients.
 * Uses catalog matching for MVP; swap in an LLM provider later without
 * changing the client contract.
 */
export async function POST(req: Request) {
  const limited = rateLimit(clientKey(req, "ai-ingredients"), 30);
  if (!limited.ok) return rateLimitResponse(limited.retryAfter);

  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "invalid_body" }, { status: 400 });
    }

    const estimate = estimateFromIngredientsText(parsed.data.text);
    if (parsed.data.mealName?.trim()) {
      estimate.suggestedName = parsed.data.mealName.trim();
    }

    return NextResponse.json({
      provider: "catalog-fallback",
      ...estimate,
    });
  } catch {
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
