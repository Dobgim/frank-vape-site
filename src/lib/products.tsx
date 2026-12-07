import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PRODUCTS, type Product } from "../data/products";
import { readStorage, writeStorage } from "./dom";

const CACHE_KEY = "mwah_catalog_v1";
export const PRODUCTS_ENDPOINT = "/api/products";

type ProductsValue = { products: Product[]; bySlug: (slug: string | undefined) => Product | undefined };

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
 * The catalog shown on the site: what the admin dashboard last saved, or the
 * built-in list when nothing has been saved (or the API is unreachable). The
 * last fetched catalog is remembered so repeat visits render it immediately.
 */
export function ProductsProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>(() => cached() ?? PRODUCTS);

  useEffect(() => {
    let alive = true;
    fetch(PRODUCTS_ENDPOINT)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { products?: Product[] | null } | null) => {
        if (!alive || !data || !("products" in data)) return;
        if (Array.isArray(data.products)) {
          setProducts(data.products);
          writeStorage("local", CACHE_KEY, JSON.stringify(data.products));
        } else {
          setProducts(PRODUCTS);
          writeStorage("local", CACHE_KEY, "null");
        }
      })
      .catch(() => { /* keep what we have */ });
    return () => { alive = false; };
  }, []);

  const value = useMemo<ProductsValue>(() => {
    const visible = products.filter((p) => !p.hidden);
    return { products: visible, bySlug: (slug) => visible.find((p) => p.slug === slug) };
  }, [products]);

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
