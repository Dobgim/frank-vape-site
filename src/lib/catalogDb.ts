import { SUPABASE_KEY, SUPABASE_URL } from "../config";
import type { Product, ProductType } from "../data/products";

/** A row of the `products` table (supabase/schema.sql). */
export interface ProductRow {
  slug: string;
  position: number;
  name: string;
  type: ProductType;
  vibe: string;
  moods: string[];
  video: string;
  poster: string;
  thumb: string;
  catalog_paper: boolean;
  catalog_alt: string;
  home_no_snippet: boolean;
  caption: string;
  description: string;
  images: Product["images"];
  specs: Product["specs"];
  faq: Product["faq"];
  title: string;
  meta_description: string;
  hidden: boolean;
  sold_out: boolean;
}

/** Fills in the derived fields the site expects, with sensible defaults. */
export function rowToProduct(r: ProductRow): Product {
  const moods = r.moods ?? [];
  const first = r.images?.[0]?.src ?? "";
  return {
    slug: r.slug,
    key: r.slug,
    name: r.name,
    type: r.type,
    vibe: r.vibe,
    moods,
    homeMoods: moods.join(" · "),
    video: r.video,
    poster: r.poster || r.thumb || first,
    thumb: r.thumb || first,
    catalogPaper: r.catalog_paper,
    catalogAlt: r.catalog_alt || `${r.name} Gimme-Mwah cannabis vape pen`,
    homeNoSnippet: r.home_no_snippet,
    caption: r.caption || `${r.type} · CANNABIS VAPE PEN`,
    description: r.description,
    images: r.images ?? [],
    specs: r.specs ?? [],
    faq: r.faq ?? [],
    title: r.title || `${r.name} | Gimme-Mwah Cannabis Vape Pen`,
    metaDescription: r.meta_description || r.vibe,
    hidden: r.hidden,
    soldOut: r.sold_out,
  };
}

/** Public catalog straight from Supabase (hidden products are filtered by the database). */
export async function fetchPublicProducts(): Promise<Product[]> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/products?select=*&order=position.asc`, { headers: { apikey: SUPABASE_KEY } });
  if (!r.ok) throw new Error(`products ${r.status}`);
  return ((await r.json()) as ProductRow[]).map(rowToProduct);
}

/** Calls a database function as a visitor. */
export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error((data as { message?: string } | null)?.message || `${fn} ${r.status}`);
  return data as T;
}
