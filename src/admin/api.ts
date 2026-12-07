/**
 * Admin data layer: talks to Supabase directly (auth, database, storage).
 * Row-level security in supabase/schema.sql makes sure only accounts listed
 * in `admin_users` can read orders or change anything.
 */
import { createClient, type PostgrestError } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "../config";
import type { Product } from "../data/products";
import { rowToProduct, type ProductRow } from "../lib/catalogDb";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "mwah-admin-auth" },
});

const BUCKET = "media";
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export type StorageKind = "supabase" | null;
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
export interface Version { id: number; savedAt: string }

/** Turns Supabase errors into sentences for the admin. */
function fail(e: PostgrestError | { message?: string } | null, fallback = "Something went wrong. Please try again."): never {
  const m = e?.message || "";
  if (/JWT|not authorized|permission denied|row-level security/i.test(m)) throw new Error("You're not signed in as an admin anymore. Please sign in again.");
  if (/duplicate key/i.test(m)) throw new Error("Another product already uses that URL slug.");
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) throw new Error("Can't reach the server. Check your connection.");
  throw new Error(m || fallback);
}

/* ------------------------------------------------------------- auth */

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(/invalid/i.test(error.message) ? "Wrong email or password." : error.message);
  if (!(await isAdmin())) {
    await supabase.auth.signOut();
    throw new Error("This account doesn't have admin access.");
  }
}

export async function isAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin");
  return !error && data === true;
}

export async function currentEmail(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? "";
}

export async function changePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) fail(error);
}

export const logout = () => supabase.auth.signOut();

/* ------------------------------------------------------------- catalog */

export async function fetchCatalog(): Promise<{ products: Product[]; savedAt: string | null }> {
  const [p, v] = await Promise.all([
    supabase.from("products").select("*").order("position"),
    supabase.from("catalog_versions").select("saved_at").order("id", { ascending: false }).limit(1),
  ]);
  if (p.error) fail(p.error);
  return { products: (p.data as ProductRow[]).map(rowToProduct), savedAt: v.data?.[0]?.saved_at ?? null };
}

/** Replaces the whole catalog (one transaction in the database) and records a history version. */
export async function saveCatalog(products: Product[]): Promise<string> {
  const items = products.map((p) => ({
    ...p,
    moods: p.moods.map((m) => m.trim()).filter(Boolean),
    homeMoods: undefined,
    key: undefined,
  }));
  const { data, error } = await supabase.rpc("admin_save_catalog", { items });
  if (error) fail(error);
  return data as string;
}

export async function listVersions(): Promise<Version[]> {
  const { data, error } = await supabase.from("catalog_versions").select("id, saved_at").order("id", { ascending: false });
  if (error) fail(error);
  return (data ?? []).map((v) => ({ id: v.id as number, savedAt: v.saved_at as string }));
}

export async function restoreVersion(id: number) {
  const { data, error } = await supabase.from("catalog_versions").select("products").eq("id", id).single();
  if (error || !data) fail(error, "That version no longer exists.");
  await saveCatalog(data.products as Product[]);
}

/* ------------------------------------------------------------- orders */

interface OrderRow {
  ref: string; created_at: string; updated_at: string; status: OrderStatus; business: string; license: string;
  contact: string; email: string; phone: string; address: string; city: string; state: string; zip: string;
  notes: string; lines: OrderLine[]; total_units: number; emailed: boolean; admin_note: string;
}
const toOrder = (r: OrderRow): Order => ({
  ref: r.ref, createdAt: r.created_at, updatedAt: r.updated_at, status: r.status, business: r.business, license: r.license,
  contact: r.contact, email: r.email, phone: r.phone, address: r.address, city: r.city, state: r.state, zip: r.zip,
  notes: r.notes, lines: r.lines ?? [], totalUnits: r.total_units, emailed: r.emailed, adminNote: r.admin_note,
});

export async function listOrders(): Promise<Order[]> {
  const { data, error } = await supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(2000);
  if (error) fail(error);
  return (data as OrderRow[]).map(toOrder);
}

export async function updateOrder(ref: string, change: { status?: OrderStatus; adminNote?: string }): Promise<Order> {
  const patch: Record<string, string> = {};
  if (change.status) patch.status = change.status;
  if (change.adminNote !== undefined) patch.admin_note = change.adminNote;
  const { data, error } = await supabase.from("orders").update(patch).eq("ref", ref).select("*").single();
  if (error || !data) fail(error, "That order no longer exists.");
  return toOrder(data as OrderRow);
}

export async function deleteOrder(ref: string) {
  const { error } = await supabase.from("orders").delete().eq("ref", ref);
  if (error) fail(error);
}

/* ------------------------------------------------------------- media */

export async function listMedia(): Promise<MediaItem[]> {
  const { data, error } = await supabase.storage.from(BUCKET).list("", { limit: 1000, sortBy: { column: "created_at", order: "desc" } });
  if (error) fail(error);
  return (data ?? [])
    .filter((f) => f.id) // skip folders
    .map((f) => ({
      url: supabase.storage.from(BUCKET).getPublicUrl(f.name).data.publicUrl,
      name: f.name,
      size: (f.metadata as { size?: number } | null)?.size ?? 0,
      uploadedAt: f.created_at ?? "",
    }));
}

export async function deleteMedia(item: MediaItem) {
  const { error } = await supabase.storage.from(BUCKET).remove([item.name]);
  if (error) fail(error);
}

/* ------------------------------------------------------------- uploads */

export interface PreparedImage { blob: Blob; width: number; height: number; type: string }

/**
 * Shrinks photos to at most 1600px and re-encodes them as WebP (JPEG where
 * the browser can't make WebP) so phone photos upload fast and the site stays
 * quick. GIFs (possibly animated) are uploaded unchanged.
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
  const encode = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.86));
  let blob = await encode("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) return { blob: file, width, height, type: file.type };
  return { blob, width: w, height: h, type: blob.type };
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};
export const ACCEPT_IMAGES = "image/*";
export const ACCEPT_VIDEO = "video/mp4,video/webm,video/quicktime";

const baseName = (name: string) =>
  name.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";

/** Uploads a file to the public media bucket and returns its URL. */
export async function uploadFile(body: Blob, fileName: string, type: string, _storage?: StorageKind, onProgress?: (pct: number) => void): Promise<string> {
  const ext = EXT[type];
  if (!ext) throw new Error("That file type isn't supported. Use JPG, PNG, WebP, GIF, MP4, MOV or WebM.");
  if (body.size > MAX_UPLOAD_BYTES) throw new Error(`That file is ${(body.size / 1024 / 1024).toFixed(0)} MB; the limit is 50 MB.`);
  const path = `${baseName(fileName)}-${Date.now().toString(36)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: type, cacheControl: "31536000", upsert: false });
  if (error) fail(error, "Upload failed.");
  onProgress?.(100);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/* ------------------------------------------------------------- helpers */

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
