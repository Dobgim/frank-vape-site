import { useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, Route, Routes } from "react-router-dom";
import { api, getToken, LOGOUT_EVENT, logout, setToken } from "./api";
import { AdminProvider, useAdmin } from "./state";
import { Icon } from "./ui";
import Dashboard from "./pages/Dashboard";
import ProductsList from "./pages/ProductsList";
import ProductEditor from "./pages/ProductEditor";
import Orders from "./pages/Orders";
import Media from "./pages/Media";
import Settings from "./pages/Settings";
import "./admin.css";

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token: string; expires: number }>("login", { body: { password } });
      setToken(r.token, r.expires);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm-login">
      <form className="adm-card adm-login__card" onSubmit={submit}>
        <p className="adm-brand">MWAH<span>admin</span></p>
        <h1 className="adm-h1">Sign in</h1>
        <p className="adm-muted">Manage products, orders and media for the site.</p>
        <label className="adm-field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="adm-error" role="alert">{error}</p>}
        <button className="adm-btn adm-btn--primary adm-btn--block" disabled={busy || !password}>{busy ? "Signing in…" : "Sign in"}</button>
        <Link className="adm-link adm-login__back" to="/">← Back to the website</Link>
      </form>
    </div>
  );
}

function Toasts() {
  const { toasts } = useAdmin();
  return (
    <div className="adm-toasts" role="status" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={`adm-toast adm-toast--${t.kind}`}>{t.text}</div>)}
    </div>
  );
}

function Shell() {
  const { ready, loadError, storage, orders } = useAdmin();
  const [menuOpen, setMenuOpen] = useState(false);
  const newOrders = orders.filter((o) => o.status === "new").length;
  const nav = [
    { to: "/admin", label: "Dashboard", icon: "dashboard", end: true },
    { to: "/admin/products", label: "Products", icon: "products" },
    { to: "/admin/orders", label: "Orders", icon: "orders", badge: newOrders },
    { to: "/admin/media", label: "Media", icon: "media" },
    { to: "/admin/settings", label: "Settings", icon: "settings" },
  ];

  return (
    <div className="adm">
      <aside className={"adm-side" + (menuOpen ? " is-open" : "")}>
        <div className="adm-side__top">
          <Link to="/admin" className="adm-brand" onClick={() => setMenuOpen(false)}>MWAH<span>admin</span></Link>
          <button type="button" className="adm-side__toggle" aria-expanded={menuOpen} aria-label="Menu" onClick={() => setMenuOpen((v) => !v)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={menuOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
          </button>
        </div>
        <nav className="adm-nav">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => "adm-nav__link" + (isActive ? " is-active" : "")} onClick={() => setMenuOpen(false)}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
              {!!n.badge && <span className="adm-nav__badge">{n.badge}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="adm-side__foot">
          <a className="adm-nav__link" href="/" target="_blank" rel="noreferrer"><Icon name="external" /><span>View website</span></a>
          <button type="button" className="adm-nav__link" onClick={logout}><Icon name="logout" /><span>Sign out</span></button>
        </div>
      </aside>

      <main className="adm-main">
        {!ready ? (
          <div className="adm-loading">Loading…</div>
        ) : loadError ? (
          <div className="adm-banner adm-banner--error">{loadError}</div>
        ) : (
          <>
            {storage === null && (
              <div className="adm-banner adm-banner--error">
                <b>Storage isn't connected, so changes can't be saved yet.</b> In your Vercel project open <b>Storage → Create Database → Blob</b>, connect it to this project, then redeploy. See <Link to="/admin/settings">Settings</Link> for details.
              </div>
            )}
            {storage === "local" && (
              <div className="adm-banner">Local development mode: data is saved in the <code>.data</code> folder on this computer, not on the live site.</div>
            )}
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="products" element={<ProductsList />} />
              <Route path="products/new" element={<ProductEditor />} />
              <Route path="products/:slug" element={<ProductEditor />} />
              <Route path="orders" element={<Orders />} />
              <Route path="media" element={<Media />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<p className="adm-muted">Page not found. <Link className="adm-link" to="/admin">Go to the dashboard</Link></p>} />
            </Routes>
          </>
        )}
      </main>
      <Toasts />
    </div>
  );
}

/** /admin — the store admin dashboard. */
export default function AdminApp() {
  const [authed, setAuthed] = useState(() => !!getToken());

  useEffect(() => {
    const prevTitle = document.title;
    document.title = "Admin | MWAH";
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    document.body.classList.add("adm-body");
    const onLogout = () => setAuthed(false);
    window.addEventListener(LOGOUT_EVENT, onLogout);
    return () => {
      document.title = prevTitle;
      robots.remove();
      document.body.classList.remove("adm-body");
      window.removeEventListener(LOGOUT_EVENT, onLogout);
    };
  }, []);

  if (!authed) return <Login onDone={() => setAuthed(true)} />;
  return (
    <AdminProvider>
      <Shell />
    </AdminProvider>
  );
}
