import { createMiddleware } from "@tanstack/react-start";
import { mustChangePasswordFromAuthHeader, PASSWORD_CHANGE_REQUIRED_MESSAGE } from "./password-change-gate";

/**
 * Global: no server function answers a session still on a temporary password. The password itself
 * is changed straight in the auth service by the dialog, so nothing needs to be exempt here.
 */
export const requirePasswordChanged = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { getRequest } = await import("@tanstack/react-start/server");
  const header = getRequest()?.headers.get("authorization") ?? null;
  if (mustChangePasswordFromAuthHeader(header)) throw new Error(PASSWORD_CHANGE_REQUIRED_MESSAGE);
  return next();
});
