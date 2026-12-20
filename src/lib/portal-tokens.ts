import { jwtVerify, SignJWT } from "jose";
import { secretKey } from "./session";

/**
 * Customer-portal tokens. Each has its own `purpose`, so a portal session can never be used as a staff session (those
 * carry no purpose and are checked for uid/tid/mid) and a set-password link can't stand in for either.
 */
export const PORTAL_COOKIE = "hl_portal";
export const PORTAL_SESSION_DAYS = 30;
const SESSION = "portal-session";
const SETUP = "portal-setup";
export const PORTAL_LINK_TTL_HOURS = 7 * 24;

export type PortalClaims = { pid: string; tid: string };

export const signPortalSession = (c: PortalClaims) =>
  new SignJWT({ pid: c.pid, tid: c.tid, purpose: SESSION }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${PORTAL_SESSION_DAYS}d`).sign(secretKey());

export async function verifyPortalSession(token: string | undefined): Promise<(PortalClaims & { iat: number }) | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (payload.purpose !== SESSION || typeof payload.pid !== "string" || typeof payload.tid !== "string") return null;
    return { pid: payload.pid, tid: payload.tid, iat: typeof payload.iat === "number" ? payload.iat : 0 };
  } catch {
    return null;
  }
}

export const signPortalSetup = (c: { pid: string; fp: string }, ttlHours = PORTAL_LINK_TTL_HOURS) =>
  new SignJWT({ pid: c.pid, fp: c.fp, purpose: SETUP }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${ttlHours}h`).sign(secretKey());

export async function verifyPortalSetup(token: string | null | undefined): Promise<{ pid: string; fp: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (payload.purpose !== SETUP || typeof payload.pid !== "string" || typeof payload.fp !== "string") return null;
    return { pid: payload.pid, fp: payload.fp };
  } catch {
    return null;
  }
}

export const portalCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/portal",
  maxAge: PORTAL_SESSION_DAYS * 24 * 3600,
};
