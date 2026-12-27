import { ApiError } from "./api-error";
import { getAuthConfig, type AuthConfig } from "./auth-config";

export type EnabledAuthConfig = Extract<AuthConfig, { enabled: true }>;

const SAFE_METHODS = new Set(["GET", "HEAD"]);

/** The account settings, or null when accounts are off for the address in use. */
export function accountsFor(
  request: { headers: Pick<Headers, "get"> },
  config: AuthConfig = getAuthConfig(),
): EnabledAuthConfig | null {
  if (!config.enabled) return null;
  if (request.headers.get("host")?.toLowerCase() !== config.host) return null;
  // Next fills this in itself when no proxy did, so it is always present.
  const scheme = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  if (config.secure && scheme !== "https") return null;
  return config;
}

type Handler<Context> = (
  request: Request,
  config: EnabledAuthConfig,
  context: Context,
) => Promise<Response>;

function toErrorResponse(request: Request, error: unknown): Response {
  if (error instanceof ApiError) return error.toResponse();
  // Messages can quote what the user typed, so only the kind and the code lines are logged.
  const { code, name, stack } = error as Error & { code?: string };
  const lines = stack?.split("\n").filter((line) => line.startsWith("    at ")) ?? [];
  const path = new URL(request.url).pathname;
  console.error([`${request.method} ${path} failed: ${code ?? name}`, ...lines].join("\n"));
  return new ApiError(503, "unavailable").toResponse();
}

/** Every account and sync route goes through this check. */
export function accountRoute<Context>(handler: Handler<Context>) {
  return async (request: Request, context: Context): Promise<Response> => {
    const config = accountsFor(request);
    if (!config) return Response.json({ error: "not_found" }, { status: 404 });
    if (!SAFE_METHODS.has(request.method) && request.headers.get("origin") !== config.origin) {
      return Response.json({ error: "wrong_origin" }, { status: 403 });
    }
    let response: Response;
    try {
      response = await handler(request, config, context);
    } catch (error) {
      response = toErrorResponse(request, error);
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
}
