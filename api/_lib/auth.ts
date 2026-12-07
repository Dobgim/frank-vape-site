/**
 * Admin sign-in. The password comes from the ADMIN_PASSWORD environment
 * variable (Vercel → Settings → Environment Variables). During local
 * development without it, the password is "admin".
 *
 * A successful sign-in returns a token "<expiry>.<hmac>" signed with
 * ADMIN_SECRET (or the password itself), so changing the password signs
 * everyone out.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { header, isProd, type Req } from "./http.js";

const TTL_MS = 12 * 60 * 60 * 1000;

export function adminPassword(): string | null {
  const p = process.env.ADMIN_PASSWORD;
  if (p) return p;
  return isProd() ? null : "admin";
}

const secret = () => process.env.ADMIN_SECRET || adminPassword() || "";
const sign = (payload: string) => createHmac("sha256", secret()).update("mwah-admin:" + payload).digest("base64url");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPassword(input: string): boolean {
  const expected = adminPassword();
  if (!expected) return false;
  // Compare digests so the comparison time does not depend on length.
  const h = (s: string) => createHmac("sha256", "pw").update(s).digest("hex");
  return safeEqual(h(input), h(expected));
}

export function issueToken(): { token: string; expires: number } {
  const expires = Date.now() + TTL_MS;
  return { token: `${expires}.${sign(String(expires))}`, expires };
}

export function isAuthed(req: Req): boolean {
  if (!adminPassword()) return false;
  const m = /^Bearer\s+(\d+)\.([A-Za-z0-9_-]+)$/.exec(header(req, "authorization"));
  if (!m) return false;
  if (Number(m[1]) < Date.now()) return false;
  return safeEqual(m[2], sign(m[1]));
}
