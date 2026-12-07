/** Minimal request/response shapes shared by Vercel functions and the Vite dev middleware. */
export interface Req {
  method?: string;
  url?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}
export interface Res {
  status: (code: number) => Res;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export function header(req: Req, name: string): string {
  const v = req.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] ?? "" : v ?? "";
}

export function query(req: Req): URLSearchParams {
  return new URL(req.url || "/", "http://localhost").searchParams;
}

/** JSON body as an object; Vercel parses JSON for us, the dev server may hand over a string. */
export function jsonBody<T = Record<string, unknown>>(req: Req): T | null {
  try {
    const b = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    return b && typeof b === "object" && !(b instanceof Uint8Array) ? (b as T) : null;
  } catch {
    return null;
  }
}

/** Single-line text: control characters removed, trimmed, length-capped. */
export const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
/** Multi-line text: keeps newlines. */
export const cleanBlock = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, max);

export const isProd = () => !!process.env.VERCEL;
