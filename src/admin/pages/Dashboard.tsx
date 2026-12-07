import { useMemo } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "../api";
import { useAdmin } from "../state";
import { Icon, PageHeader, StatusBadge } from "../ui";

const DAY = 24 * 60 * 60 * 1000;

export default function Dashboard() {
  const { products, orders, source, savedAt } = useAdmin();

  const stats = useMemo(() => {
    const since = Date.now() - 30 * DAY;
    const active = orders.filter((o) => o.status !== "cancelled");
    const units: Record<string, { name: string; units: number }> = {};
    for (const o of active) for (const l of o.lines) {
      units[l.slug] = units[l.slug] || { name: l.name, units: 0 };
      units[l.slug].units += l.units;
    }
    return {
      live: products.filter((p) => !p.hidden).length,
      hidden: products.filter((p) => p.hidden).length,
      soldOut: products.filter((p) => !p.hidden && p.soldOut).length,
      newOrders: orders.filter((o) => o.status === "new").length,
      openOrders: orders.filter((o) => o.status === "confirmed" || o.status === "shipped").length,
      orders30: active.filter((o) => +new Date(o.createdAt) >= since).length,
      units30: active.filter((o) => +new Date(o.createdAt) >= since).reduce((a, o) => a + o.totalUnits, 0),
      retailers: new Set(active.map((o) => o.license.toUpperCase() || o.business.toLowerCase())).size,
      top: Object.entries(units).map(([slug, v]) => ({ slug, ...v })).sort((a, b) => b.units - a.units).slice(0, 6),
    };
  }, [products, orders]);

  const tiles = [
    { label: "Live products", value: stats.live, note: `${stats.hidden} hidden · ${stats.soldOut} sold out`, to: "/admin/products" },
    { label: "New orders", value: stats.newOrders, note: "waiting for review", to: "/admin/orders?status=new", accent: stats.newOrders > 0 },
    { label: "In progress", value: stats.openOrders, note: "confirmed or shipped", to: "/admin/orders" },
    { label: "Orders · 30 days", value: stats.orders30, note: `${stats.units30.toLocaleString()} units`, to: "/admin/orders" },
    { label: "Retailers", value: stats.retailers, note: "who have ordered", to: "/admin/orders" },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={source === "saved" && savedAt ? `Catalog last saved ${fmtDate(savedAt)}` : "Showing the built-in catalog. Your first save makes it editable."}
        actions={<>
          <Link className="adm-btn" to="/admin/orders">View orders</Link>
          <Link className="adm-btn adm-btn--primary" to="/admin/products/new"><Icon name="plus" size={16} /> Add product</Link>
        </>}
      />

      <section className="adm-tiles">
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className={"adm-tile" + (t.accent ? " adm-tile--accent" : "")}>
            <span className="adm-tile__label">{t.label}</span>
            <span className="adm-tile__value">{t.value}</span>
            <span className="adm-tile__note">{t.note}</span>
          </Link>
        ))}
      </section>

      <div className="adm-grid2">
        <section className="adm-card">
          <div className="adm-card__head">
            <h2 className="adm-h2">Recent orders</h2>
            <Link className="adm-link" to="/admin/orders">All orders →</Link>
          </div>
          {orders.length === 0 ? (
            <p className="adm-empty">No orders yet. Orders placed on the wholesale page appear here.</p>
          ) : (
            <ul className="adm-list">
              {orders.slice(0, 6).map((o) => (
                <li key={o.ref}>
                  <Link className="adm-list__row" to={`/admin/orders?ref=${encodeURIComponent(o.ref)}`}>
                    <span className="adm-list__main">
                      <b>{o.business}</b>
                      <span className="adm-muted">{o.ref} · {fmtDate(o.createdAt)}</span>
                    </span>
                    <span className="adm-list__side">
                      <span>{o.totalUnits} units</span>
                      <StatusBadge status={o.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="adm-card">
          <div className="adm-card__head">
            <h2 className="adm-h2">Top flavors</h2>
            <span className="adm-muted">units ordered, all time</span>
          </div>
          {stats.top.length === 0 ? (
            <p className="adm-empty">Rankings appear once orders come in.</p>
          ) : (
            <ol className="adm-rank">
              {stats.top.map((t, i) => {
                const p = products.find((x) => x.slug === t.slug);
                return (
                  <li key={t.slug} className="adm-rank__row">
                    <span className="adm-rank__n">{i + 1}</span>
                    {p?.thumb ? <img className="adm-thumb adm-thumb--sm" src={p.thumb} alt="" /> : <span className="adm-thumb adm-thumb--sm" />}
                    <span className="adm-rank__name">{p?.name ?? t.name}</span>
                    <span className="adm-rank__units">{t.units.toLocaleString()}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
