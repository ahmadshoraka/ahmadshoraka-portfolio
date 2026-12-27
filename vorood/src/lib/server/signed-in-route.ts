import { accountRoute, type EnabledAuthConfig } from "./account-gate";
import { ApiError } from "./api-error";
import { findSession, type SessionUser } from "./sessions";

type Handler = (
  request: Request,
  config: EnabledAuthConfig,
  user: SessionUser,
) => Promise<Response>;

/** For routes that read or change one person's data; the user always comes from the session. */
export function signedInRoute(handler: Handler) {
  return accountRoute(async (request, config) => {
    const session = await findSession(request, config);
    if (!session) throw new ApiError(401, "signed_out");
    const response = await handler(request, config, session.user);
    if (!response.headers.has("set-cookie")) session.keepAlive(response);
    return response;
  });
}
