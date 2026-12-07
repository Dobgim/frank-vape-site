import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { PRODUCTS, type Product } from "../../data/products";
import { changePassword, currentEmail, download, fmtDate, listVersions, logout, restoreVersion, type Version } from "../api";
import { useAdmin } from "../state";
import { Icon, PageHeader } from "../ui";

function Account() {
  const { notify } = useAdmin();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { currentEmail().then(setEmail); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 10) return notify("Use at least 10 characters.", "error");
    if (pw !== pw2) return notify("The two passwords don't match.", "error");
    setBusy(true);
    try {
      await changePassword(pw);
      setPw("");
      setPw2("");
      notify("Password changed. Use it next time you sign in.");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="adm-card">
      <h2 className="adm-h2">Your account</h2>
      <dl className="adm-dl" style={{ marginTop: 12 }}>
        <dt>Signed in as</dt><dd>{email || "…"}</dd>
      </dl>
      <form onSubmit={submit}>
        <h3 className="adm-h3">Change password</h3>
        <label className="adm-field"><span>New password</span>
          <input className="adm-input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={10} required />
        </label>
        <label className="adm-field"><span>Repeat new password</span>
          <input className="adm-input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
        </label>
        <div className="adm-btnrow">
          <button className="adm-btn adm-btn--primary" disabled={busy || !pw}>{busy ? "Saving…" : "Change password"}</button>
          <button type="button" className="adm-btn" onClick={logout}><Icon name="logout" size={15} /> Sign out</button>
        </div>
      </form>
    </section>
  );
}

export default function Settings() {
  const { storage, products, savedAt, saveProducts, reloadProducts, notify } = useAdmin();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listVersions().then(setVersions).catch((e) => { notify((e as Error).message, "error"); setVersions([]); });
  }, [savedAt, notify]);

  const restore = async (v: Version) => {
    if (!window.confirm(`Restore the catalog as it was on ${fmtDate(v.savedAt)}?\n\nThe current catalog stays in the history, so you can switch back.`)) return;
    setBusy(true);
    try {
      await restoreVersion(v.id);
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
    if (!window.confirm(`Replace the catalog with the original ${PRODUCTS.length} products?\n\nThe current catalog stays in the history.`)) return;
    setBusy(true);
    await saveProducts(PRODUCTS, "Original catalog restored.");
    setBusy(false);
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Your account, backups and history." />

      <div className="adm-grid2">
        <div className="adm-stack">
          <Account />
          <section className="adm-card">
            <div className="adm-card__head"><h2 className="adm-h2">Catalog history</h2><span className="adm-muted">last 25 saves</span></div>
            <p className="adm-muted">Every save is kept. Restore one to undo a mistake, such as a deleted product.</p>
            {versions === null ? (
              <p className="adm-muted">Loading…</p>
            ) : versions.length === 0 ? (
              <p className="adm-empty">No saves yet. Each time you change products, a restore point appears here.</p>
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
        </div>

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
          <hr className="adm-hr" />
          <h3 className="adm-h3">Where data lives</h3>
          <p className="adm-muted">Products, orders and uploaded files are stored in Supabase, so you can manage the shop from any phone or computer at <b>/admin</b>.</p>
        </section>
      </div>
    </>
  );
}
