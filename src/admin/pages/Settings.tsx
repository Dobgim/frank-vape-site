import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { PRODUCTS, type Product } from "../../data/products";
import { api, download, fmtDate, logout } from "../api";
import { useAdmin } from "../state";
import { Icon, PageHeader } from "../ui";

interface Version { id: string; savedAt: string }

export default function Settings() {
  const { storage, products, source, savedAt, saveProducts, reloadProducts, notify } = useAdmin();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadVersions = async () => {
    if (!storage) return setVersions([]);
    try {
      setVersions((await api<{ versions: Version[] }>("product-history")).versions);
    } catch (e) {
      notify((e as Error).message, "error");
      setVersions([]);
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadVersions(); }, [storage, savedAt]);

  const restore = async (v: Version) => {
    if (!window.confirm(`Restore the catalog as it was on ${fmtDate(v.savedAt)}?\n\nThe current catalog stays in the history, so you can switch back.`)) return;
    setBusy(true);
    try {
      await api("product-restore", { body: { id: v.id } });
      await reloadProducts();
      notify("Catalog restored.");
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const exportJson = () => download(`mwah-catalog-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ products }, null, 2), "application/json");

  const importJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text()) as { products?: Product[] } | Product[];
      const list = Array.isArray(data) ? data : data.products;
      if (!Array.isArray(list)) throw new Error("This file doesn't contain a product list.");
      if (!window.confirm(`Replace the catalog with ${list.length} products from ${f.name}?`)) return;
      setBusy(true);
      await saveProducts(list, `Imported ${list.length} products.`);
    } catch (err) {
      notify((err as Error).message || "Couldn't read that file.", "error");
    } finally {
      setBusy(false);
    }
  };

  const resetDefaults = async () => {
    if (!window.confirm(`Replace the catalog with the original ${PRODUCTS.length} built-in products?\n\nThe current catalog stays in the history.`)) return;
    setBusy(true);
    await saveProducts(PRODUCTS, "Original catalog restored.");
    setBusy(false);
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Backups, history and setup." />

      <div className="adm-grid2">
        <section className="adm-card">
          <div className="adm-card__head"><h2 className="adm-h2">Catalog history</h2><span className="adm-muted">last 25 saves</span></div>
          <p className="adm-muted">Every save is kept. Restore one to undo a mistake, such as a deleted product.</p>
          {versions === null ? (
            <p className="adm-muted">Loading…</p>
          ) : versions.length === 0 ? (
            <p className="adm-empty">{source === "default" ? "Nothing saved yet: the site is using the built-in catalog." : "No history yet."}</p>
          ) : (
            <ul className="adm-list">
              {versions.map((v, i) => (
                <li key={v.id} className="adm-list__row">
                  <span className="adm-list__main"><b>{fmtDate(v.savedAt)}</b>{i === 0 && <span className="adm-muted">Current</span>}</span>
                  {i > 0 && <button type="button" className="adm-btn adm-btn--sm" disabled={busy} onClick={() => restore(v)}>Restore</button>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="adm-stack">
          <section className="adm-card">
            <h2 className="adm-h2">Backup</h2>
            <p className="adm-muted">Download the whole catalog as a file, or load one back in.</p>
            <div className="adm-btnrow">
              <button type="button" className="adm-btn" onClick={exportJson}><Icon name="download" size={15} /> Export catalog</button>
              <button type="button" className="adm-btn" disabled={!storage || busy} onClick={() => fileInput.current?.click()}><Icon name="upload" size={15} /> Import catalog</button>
              <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={importJson} />
            </div>
            <hr className="adm-hr" />
            <h3 className="adm-h3">Start over</h3>
            <p className="adm-muted">Put back the original {PRODUCTS.length} products that came with the site.</p>
            <button type="button" className="adm-btn adm-btn--danger" disabled={!storage || busy} onClick={resetDefaults}>Restore original catalog</button>
          </section>

          <section className="adm-card">
            <h2 className="adm-h2">Setup</h2>
            <dl className="adm-dl">
              <dt>Storage</dt>
              <dd>{storage === "blob" ? "Vercel Blob (connected)" : storage === "local" ? "Local .data folder (development)" : "Not connected"}</dd>
              <dt>Catalog</dt>
              <dd>{source === "saved" && savedAt ? `Saved ${fmtDate(savedAt)}` : "Built-in (not yet saved)"}</dd>
            </dl>
            <details className="adm-details">
              <summary>How to set up on Vercel</summary>
              <ol>
                <li>In your Vercel project open <b>Storage → Create Database → Blob</b> and connect it to this project. This adds <code>BLOB_READ_WRITE_TOKEN</code>.</li>
                <li>Under <b>Settings → Environment Variables</b> add <code>ADMIN_PASSWORD</code> (your admin password). Optionally add <code>ADMIN_SECRET</code>, a long random string used to sign sessions.</li>
                <li>Keep <code>ORDER_EMAIL</code> if you also want orders emailed to you.</li>
                <li>Redeploy, then sign in at <code>/admin</code>.</li>
              </ol>
            </details>
            <button type="button" className="adm-btn" onClick={logout}><Icon name="logout" size={15} /> Sign out</button>
          </section>
        </div>
      </div>
    </>
  );
}
