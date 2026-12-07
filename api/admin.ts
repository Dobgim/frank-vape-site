/**
 * /api/admin?action=… — everything the admin dashboard does.
 *
 *   POST login            { password } -> { token, expires }
 *   GET  session          -> { storage }
 *   GET  products         -> { products | null, savedAt }      (null: built-in catalog in use)
 *   PUT  products         { products } -> { products, savedAt }
 *   GET  product-history  -> { versions }
 *   POST product-restore  { id } -> { products, savedAt }
 *   GET  orders           -> { orders }
 *   POST order-update     { ref, status?, adminNote? } -> { order }
 *   POST order-delete     { ref }
 *   GET  media            -> { media }
 *   POST media-delete     { url }
 *   POST blob-upload      Vercel Blob client-upload handshake (production)
 *   POST local-upload     raw file body, ?name=…               (local development)
 *
 * Every action except login needs "Authorization: Bearer <token>".
 */
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import type { IncomingMessage } from "node:http";
import { adminPassword, checkPassword, isAuthed, issueToken } from "./_lib/auth.js";
import { sanitizeCatalog, type CatalogDoc } from "./_lib/catalog.js";
import { clean, cleanBlock, jsonBody, query, type Req, type Res } from "./_lib/http.js";
import { ORDER_STATUSES, type OrderStatus, type StoredOrder } from "./_lib/orders.js";
import { getStore, type Store } from "./_lib/store.js";

const REF_RE = /^WO-[A-Z0-9]{4,12}-[A-Z0-9]{2,8}$/;
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm", "video/quicktime"];
const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const action = query(req).get("action") || "";
  const method = req.method || "GET";

  if (!adminPassword()) return res.status(503).json({ error: "admin_not_configured" });

  if (action === "login") {
    if (method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
    const body = jsonBody<{ password?: string }>(req);
    if (!checkPassword(String(body?.password ?? ""))) {
      await sleep(700); // slows down password guessing
      return res.status(401).json({ error: "wrong_password" });
    }
    return res.status(200).json(issueToken());
  }

  if (!isAuthed(req)) return res.status(401).json({ error: "unauthorized" });
  const store = getStore();

  if (action === "session") return res.status(200).json({ ok: true, storage: store?.kind ?? null });

  if (!store) return res.status(503).json({ error: "storage_not_configured" });

  try {
    switch (`${method} ${action}`) {
      case "GET products": {
        const doc = await store.readDoc<CatalogDoc>("products", true);
        return res.status(200).json({ products: doc?.products ?? null, savedAt: doc?.savedAt ?? null });
      }
      case "PUT products": {
        const body = jsonBody<{ products?: unknown }>(req);
        let products;
        try {
          products = sanitizeCatalog(body?.products);
        } catch (e) {
          return res.status(400).json({ error: "invalid", message: (e as Error).message });
        }
        const doc: CatalogDoc = { products, savedAt: new Date().toISOString() };
        await store.writeDoc("products", doc);
        return res.status(200).json(doc);
      }
      case "GET product-history":
        return res.status(200).json({ versions: await store.listVersions("products") });
      case "POST product-restore": {
        const id = clean(jsonBody<{ id?: string }>(req)?.id, 80);
        const old = await store.readVersion<CatalogDoc>("products", id).catch(() => null);
        if (!old) return res.status(404).json({ error: "not_found" });
        const doc: CatalogDoc = { products: old.products, savedAt: new Date().toISOString() };
        await store.writeDoc("products", doc);
        return res.status(200).json(doc);
      }
      case "GET orders": {
        const orders = await store.listRecords<StoredOrder>("orders");
        orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return res.status(200).json({ orders });
      }
      case "POST order-update":
        return await updateOrder(store, req, res);
      case "POST order-delete": {
        const ref = clean(jsonBody<{ ref?: string }>(req)?.ref, 40);
        if (!REF_RE.test(ref)) return res.status(400).json({ error: "invalid" });
        await store.deleteRecord("orders", ref);
        return res.status(200).json({ ok: true });
      }
      case "GET media":
        return res.status(200).json({ media: await store.listMedia() });
      case "POST media-delete": {
        const url = clean(jsonBody<{ url?: string }>(req)?.url, 600);
        try {
          await store.deleteMedia(url);
        } catch {
          return res.status(400).json({ error: "invalid" });
        }
        return res.status(200).json({ ok: true });
      }
      case "POST blob-upload":
        return await blobUpload(req, res);
      case "POST local-upload":
        return await localUpload(store, req, res);
      default:
        return res.status(404).json({ error: "unknown_action" });
    }
  } catch (err) {
    console.error(`[admin] ${method} ${action} failed`, err);
    return res.status(500).json({ error: "server_error" });
  }
}

async function updateOrder(store: Store, req: Req, res: Res) {
  const body = jsonBody<{ ref?: string; status?: string; adminNote?: string }>(req);
  const ref = clean(body?.ref, 40);
  if (!REF_RE.test(ref)) return res.status(400).json({ error: "invalid" });
  const order = await store.getRecord<StoredOrder>("orders", ref);
  if (!order) return res.status(404).json({ error: "not_found" });
  if (body?.status !== undefined) {
    if (!ORDER_STATUSES.includes(body.status as OrderStatus)) return res.status(400).json({ error: "invalid" });
    order.status = body.status as OrderStatus;
  }
  if (body?.adminNote !== undefined) order.adminNote = cleanBlock(body.adminNote, 4000);
  order.updatedAt = new Date().toISOString();
  await store.putRecord("orders", ref, order);
  return res.status(200).json({ order });
}

/** Browser uploads straight to Vercel Blob; this only authorizes it, so file size is not limited by the function body limit. */
async function blobUpload(req: Req, res: Res) {
  const body = jsonBody<HandleUploadBody>(req);
  if (!body) return res.status(400).json({ error: "invalid" });
  const result = await handleUpload({
    body,
    request: req as unknown as IncomingMessage,
    onBeforeGenerateToken: async (pathname) => {
      if (!/^cms\/media\/[A-Za-z0-9._-]{1,120}$/.test(pathname)) throw new Error("bad pathname");
      return { allowedContentTypes: MEDIA_TYPES, maximumSizeInBytes: 200 * 1024 * 1024, addRandomSuffix: true };
    },
  });
  return res.status(200).json(result);
}

async function localUpload(store: Store, req: Req, res: Res) {
  if (!store.saveLocalMedia) return res.status(400).json({ error: "use_blob_upload" });
  const type = String(req.headers["content-type"] || "").split(";")[0].trim();
  const ext = EXT[type];
  const data = req.body instanceof Uint8Array ? req.body : null;
  if (!ext || !data?.length) return res.status(400).json({ error: "invalid_file" });
  const base = (query(req).get("name") || "file").toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";
  const url = await store.saveLocalMedia(`${base}-${Date.now().toString(36)}.${ext}`, data);
  return res.status(200).json({ url });
}
