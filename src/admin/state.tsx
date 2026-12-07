import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PRODUCTS, type Product } from "../data/products";
import { api, ApiError, type CatalogResponse, type Order, type StorageKind } from "./api";

type Toast = { id: number; kind: "ok" | "error"; text: string };

interface AdminValue {
  ready: boolean;
  loadError: string;
  storage: StorageKind;
  /** Full catalog, hidden products included. */
  products: Product[];
  /** "default": nothing saved yet, the built-in catalog is shown. */
  source: "saved" | "default";
  savedAt: string | null;
  saveProducts: (next: Product[], message?: string) => Promise<boolean>;
  reloadProducts: () => Promise<void>;
  orders: Order[];
  ordersLoaded: boolean;
  reloadOrders: () => Promise<void>;
  replaceOrder: (o: Order) => void;
  removeOrder: (ref: string) => void;
  notify: (text: string, kind?: Toast["kind"]) => void;
  toasts: Toast[];
}

const Ctx = createContext<AdminValue | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [storage, setStorage] = useState<StorageKind>(null);
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  const [source, setSource] = useState<"saved" | "default">("default");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 3200);
  }, []);

  const applyCatalog = (r: CatalogResponse) => {
    setProducts(r.products ?? PRODUCTS);
    setSource(r.products ? "saved" : "default");
    setSavedAt(r.savedAt);
  };

  const reloadProducts = useCallback(async () => {
    applyCatalog(await api<CatalogResponse>("products"));
  }, []);

  const reloadOrders = useCallback(async () => {
    try {
      const r = await api<{ orders: Order[] }>("orders");
      setOrders(r.orders);
      setOrdersLoaded(true);
    } catch (e) {
      notify((e as Error).message, "error");
    }
  }, [notify]);

  useEffect(() => {
    (async () => {
      try {
        const s = await api<{ storage: StorageKind }>("session");
        setStorage(s.storage);
        if (s.storage) {
          await Promise.all([reloadProducts(), reloadOrders()]);
        }
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) setLoadError((e as Error).message);
      } finally {
        setReady(true);
      }
    })();
  }, [reloadProducts, reloadOrders]);

  const saveProducts = useCallback(async (next: Product[], message = "Saved. The site now shows your changes.") => {
    try {
      const r = await api<CatalogResponse>("products", { method: "PUT", body: { products: next } });
      applyCatalog(r);
      notify(message);
      return true;
    } catch (e) {
      notify((e as Error).message, "error");
      return false;
    }
  }, [notify]);

  const value = useMemo<AdminValue>(() => ({
    ready, loadError, storage, products, source, savedAt, saveProducts, reloadProducts,
    orders, ordersLoaded, reloadOrders,
    replaceOrder: (o) => setOrders((list) => list.map((x) => (x.ref === o.ref ? o : x))),
    removeOrder: (ref) => setOrders((list) => list.filter((x) => x.ref !== ref)),
    notify, toasts,
  }), [ready, loadError, storage, products, source, savedAt, saveProducts, reloadProducts, orders, ordersLoaded, reloadOrders, notify, toasts]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdmin(): AdminValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdmin must be used inside <AdminProvider>");
  return v;
}
