import type { Product } from "../data/products";

const TOKEN_KEY = "mwah_admin_token";
const ENDPOINT = "/api/admin";
export const LOGOUT_EVENT = "mwah:admin-logout";

export type StorageKind = "blob" | "local" | null;
export type OrderStatus = "new" | "confirmed" | "shipped" | "completed" | "cancelled";
export const ORDER_STATUSES: OrderStatus[] = ["new", "confirmed", "shipped", "completed", "cancelled"];

export interface OrderLine { slug: string; name: string; type: string; units: number }
export interface Order {
  ref: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  business: string;
  license: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  notes: string;
  lines: OrderLine[];
  totalUnits: number;
  emailed: boolean;
  adminNote: string;
}
export interface MediaItem { url: string; name: string; size: number; uploadedAt: string }
export interface CatalogResponse { products: Product[] | null; savedAt: string | null }

export function getToken(): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { token, expires } = JSON.parse(raw) as { token: string; expires: number };
    return expires > Date.now() ? token : null;
  } catch {
    return null;
  }
}

export function setToken(token: string | null, expires = 0) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expires }));
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage blocked */ }
}

export function logout() {
  setToken(null);
  window.dispatchEvent(new Event(LOGOUT_EVENT));
}

const MESSAGES: Record<string, string> = {
  storage_not_configured: "Storage isn't connected. In Vercel open Storage → Create Database → Blob, connect it to this project, then redeploy.",
  admin_not_configured: "Admin isn't set up. Add an ADMIN_PASSWORD environment variable in Vercel, then redeploy.",
  wrong_password: "That password isn't right.",
  unauthorized: "Your session has expired. Please sign in again.",
  not_found: "That item no longer exists.",
  server_error: "Something went wrong on the server. Please try again.",
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message || MESSAGES[code] || `Request failed (${status}).`);
  }
}

export async function api<T>(action: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  let resp: Response;
  try {
    resp = await fetch(`${ENDPOINT}?action=${encodeURIComponent(action)}`, {
      method: opts.method || (opts.body ? "POST" : "GET"),
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection.");
  }
  const data = (await resp.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!resp.ok) {
    if (resp.status === 401 && action !== "login") logout();
    throw new ApiError(resp.status, data.error || "error", data.message);
  }
  return data as T;
}

/* ----------------------------------------------------------- Uploads */

export interface PreparedImage { blob: Blob; width: number; height: number; type: string }

/**
 * Shrinks photos to at most 1600px and re-encodes them as WebP so the site
 * stays fast; GIFs (possibly animated) are uploaded unchanged.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  if (file.type === "image/gif") {
    bitmap.close();
    return { blob: file, width, height, type: file.type };
  }
  const scale = Math.min(1, 1600 / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.86));
  if (!blob || blob.type !== "image/webp") return { blob: file, width, height, type: file.type };
  return { blob, width: w, height: h, type: "image/webp" };
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};
export const ACCEPT_IMAGES = "image/jpeg,image/png,image/webp,image/gif,image/avif";
export const ACCEPT_VIDEO = "video/mp4,video/webm,video/quicktime";

const baseName = (name: string) =>
  name.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";

/** Uploads a file to the connected storage and returns its public URL. */
export async function uploadFile(body: Blob, fileName: string, type: string, storage: StorageKind, onProgress?: (pct: number) => void): Promise<string> {
  const ext = EXT[type];
  if (!ext) throw new Error("That file type isn't supported. Use JPG, PNG, WebP, GIF, MP4 or WebM.");
  const token = getToken();
  if (storage === "local") {
    const resp = await fetch(`${ENDPOINT}?action=local-upload&name=${encodeURIComponent(baseName(fileName))}`, {
      method: "POST",
      headers: { "Content-Type": type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body,
    });
    const data = (await resp.json().catch(() => ({}))) as { url?: string };
    if (!resp.ok || !data.url) throw new Error("Upload failed.");
    onProgress?.(100);
    return data.url;
  }
  if (storage !== "blob") throw new ApiError(503, "storage_not_configured");
  const { upload } = await import("@vercel/blob/client");
  const result = await upload(`cms/media/${baseName(fileName)}.${ext}`, body, {
    access: "public",
    handleUploadUrl: `${ENDPOINT}?action=blob-upload`,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    contentType: type,
    multipart: body.size > 8 * 1024 * 1024,
    onUploadProgress: onProgress ? (e) => onProgress(e.percentage) : undefined,
  });
  return result.url;
}

/* ------------------------------------------------------------ Helpers */

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
