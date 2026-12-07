/** Validation for product lists saved from the admin dashboard. */
import type { Product, ProductType } from "../../src/data/products.js";
import { clean, cleanBlock } from "./http.js";

const TYPES: ProductType[] = ["SATIVA", "HYBRID", "INDICA"];
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
export const MAX_PRODUCTS = 200;

/** Site-relative paths, uploaded media or https URLs only. */
function url(v: unknown): string {
  const s = clean(v, 600);
  if (!s) return "";
  if (/^\/(?!\/)[^\s"'<>]*$/.test(s)) return s;
  if (/^https:\/\/[^\s"'<>]+$/.test(s)) return s;
  return "";
}

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * FAQ answers are shown as HTML on the product page. Keep only <a href> to
 * site paths, https or mailto, plus <b>/<strong>/<i>/<em>/<br>; drop every
 * other tag and attribute.
 */
export function safeHtml(input: unknown): string {
  const s = cleanBlock(input, 4000);
  return s.replace(/<[^>]*>?/g, (tag) => {
    const close = /^<\s*\//.test(tag);
    const name = (/^<\s*\/?\s*([a-zA-Z]+)/.exec(tag)?.[1] || "").toLowerCase();
    if (["b", "strong", "i", "em"].includes(name)) return close ? `</${name}>` : `<${name}>`;
    if (name === "br") return "<br>";
    if (name === "a") {
      if (close) return "</a>";
      const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
      const h = (href?.[1] ?? href?.[2] ?? href?.[3] ?? "").trim();
      if (/^(\/(?!\/)|https:\/\/|mailto:)/i.test(h)) {
        const ext = /^https:/i.test(h) ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${escapeAttr(h)}"${ext}>`;
      }
      return "<a>";
    }
    return "";
  });
}

function list<T>(v: unknown, max: number, map: (x: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v.slice(0, max)) {
    const r = map((x && typeof x === "object" ? x : {}) as Record<string, unknown>);
    if (r) out.push(r);
  }
  return out;
}

export function sanitizeProduct(raw: unknown): Product {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = clean(p.name, 80);
  const slug = clean(p.slug, 48).toLowerCase();
  if (!name) throw new Error("Every product needs a name.");
  if (!SLUG_RE.test(slug)) throw new Error(`"${name}": the URL slug may only use a–z, 0–9 and hyphens.`);
  const type = TYPES.includes(p.type as ProductType) ? (p.type as ProductType) : "HYBRID";

  const images = list(p.images, 20, (i) => {
    const src = url(i.src);
    if (!src) return null;
    return {
      src,
      className: ["", "pd-hero__image--paper-blend", "pd-gallery__shot--full"].includes(String(i.className)) ? String(i.className) : "",
      width: Math.max(1, Math.min(10000, Math.round(Number(i.width) || 1000))),
      height: Math.max(1, Math.min(10000, Math.round(Number(i.height) || 1000))),
      alt: clean(i.alt, 200),
    };
  });
  const moods = Array.isArray(p.moods) ? p.moods.slice(0, 8).map((m) => clean(m, 40)).filter(Boolean) : [];
  const first = images[0]?.src || "";

  return {
    slug,
    key: slug,
    name,
    type,
    vibe: clean(p.vibe, 200),
    moods,
    homeMoods: moods.join(" · "),
    video: url(p.video),
    poster: url(p.poster) || first,
    thumb: url(p.thumb) || first,
    catalogPaper: p.catalogPaper !== false,
    catalogAlt: clean(p.catalogAlt, 200) || `${name} MWAH cannabis vape pen`,
    homeNoSnippet: p.homeNoSnippet === true,
    caption: clean(p.caption, 80) || `${type} · CANNABIS VAPE PEN`,
    description: cleanBlock(p.description, 4000),
    images,
    specs: list(p.specs, 20, (s) => {
      const label = clean(s.label, 60);
      const value = clean(s.value, 120);
      return label && value ? { label, value } : null;
    }),
    faq: list(p.faq, 30, (f) => {
      const q = clean(f.q, 300);
      const a = safeHtml(f.a);
      return q && a ? { q, a } : null;
    }),
    title: clean(p.title, 160) || `${name} | MWAH Cannabis Vape Pen`,
    metaDescription: clean(p.metaDescription, 320) || clean(p.vibe, 200),
    hidden: p.hidden === true,
    soldOut: p.soldOut === true,
  };
}

export function sanitizeCatalog(raw: unknown): Product[] {
  if (!Array.isArray(raw)) throw new Error("Expected a list of products.");
  if (raw.length > MAX_PRODUCTS) throw new Error(`At most ${MAX_PRODUCTS} products.`);
  const products = raw.map(sanitizeProduct);
  const seen = new Set<string>();
  for (const p of products) {
    if (seen.has(p.slug)) throw new Error(`Two products use the URL slug "${p.slug}".`);
    seen.add(p.slug);
  }
  return products;
}

export interface CatalogDoc { products: Product[]; savedAt: string }
