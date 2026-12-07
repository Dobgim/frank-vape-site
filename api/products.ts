/**
 * GET /api/products — the product catalog as last saved in the admin
 * dashboard, hidden products removed. `products: null` means nothing has been
 * saved yet and the site keeps its built-in catalog.
 */
import type { CatalogDoc } from "./_lib/catalog.js";
import type { Req, Res } from "./_lib/http.js";
import { getStore } from "./_lib/store.js";

export default async function handler(req: Req, res: Res) {
  if (req.method !== "GET") return res.status(405).json({ error: "method_not_allowed" });
  const store = getStore();
  if (!store) {
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
    return res.status(200).json({ products: null });
  }
  try {
    const doc = await store.readDoc<CatalogDoc>("products");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=300");
    return res.status(200).json({ products: doc ? doc.products.filter((p) => !p.hidden) : null, savedAt: doc?.savedAt ?? null });
  } catch (err) {
    console.error("[products] read failed", err);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ products: null });
  }
}
