import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PRODUCTS, type Product } from "../data/products";
import { fetchPublicProducts } from "./catalogDb";
import { readStorage, writeStorage } from "./dom";

const CACHE_KEY = "mwah_catalog_v2";

/** `loaded`: the live catalog has arrived (or failed to), so a missing slug really is missing. */
type ProductsValue = { products: Product[]; loaded: boolean; bySlug: (slug: string | undefined) => Product | undefined };

const ProductsContext = createContext<ProductsValue | null>(null);

function cached(): Product[] | null {
  try {
    const v = JSON.parse(readStorage("local", CACHE_KEY) || "null");
    return Array.isArray(v) && v.length ? (v as Product[]) : null;
  } catch {
    return null;
  }
}

/**
 * The catalog shown on the site, read from Supabase (managed in /admin). The
 * built-in list is only a fallback while loading or if Supabase is
 * unreachable; the last fetched catalog is remembered so repeat visits render
 * it immediately.
 */
export function ProductsProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>(() => cached() ?? PRODUCTS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchPublicProducts()
      .then((list) => {
        if (!alive) return;
        setProducts(list);
        writeStorage("local", CACHE_KEY, JSON.stringify(list));
      })
      .catch(() => { /* offline or misconfigured: keep the cached or built-in catalog */ })
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);

  const value = useMemo<ProductsValue>(() => {
    const visible = products.filter((p) => !p.hidden);
    return { products: visible, loaded, bySlug: (slug) => visible.find((p) => p.slug === slug) };
  }, [products, loaded]);

  return <ProductsContext.Provider value={value}>{children}</ProductsContext.Provider>;
}

export function useProducts(): ProductsValue {
  const ctx = useContext(ProductsContext);
  if (!ctx) throw new Error("useProducts must be used inside <ProductsProvider>");
  return ctx;
}

const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
/** "Nine", "Twelve", "15" — for copy like "Nine flavors." */
export const countWord = (n: number) => WORDS[n] ?? String(n);
