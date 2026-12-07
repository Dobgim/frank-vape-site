import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, download, fmtDate, ORDER_STATUSES, type Order, type OrderStatus } from "../api";
import { useAdmin } from "../state";
import { Icon, PageHeader, STATUS_LABEL, StatusBadge } from "../ui";

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function exportCsv(orders: Order[]) {
  const head = ["Reference", "Date", "Status", "Business", "License", "Contact", "Email", "Phone", "Address", "City", "State", "ZIP", "Items", "Total units", "Customer notes", "Admin note"];
  const rows = orders.map((o) => [
    o.ref, o.createdAt, STATUS_LABEL[o.status], o.business, o.license, o.contact, o.email, o.phone, o.address, o.city, o.state, o.zip,
    o.lines.map((l) => `${l.units} × ${l.name}`).join("; "), o.totalUnits, o.notes, o.adminNote,
  ]);
  download(`orders-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n"), "text/csv");
}

function OrderDetail({ order, onClose }: { order: Order; onClose: () => void }) {
  const { replaceOrder, removeOrder, notify, products } = useAdmin();
  const [note, setNote] = useState(order.adminNote);
  const [busy, setBusy] = useState(false);
  useEffect(() => setNote(order.adminNote), [order.ref, order.adminNote]);

  const update = async (body: { status?: OrderStatus; adminNote?: string }, msg: string) => {
    setBusy(true);
    try {
      const r = await api<{ order: Order }>("order-update", { body: { ref: order.ref, ...body } });
      replaceOrder(r.order);
      notify(msg);
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete order ${order.ref} from ${order.business}? This can't be undone.`)) return;
    setBusy(true);
    try {
      await api("order-delete", { body: { ref: order.ref } });
      removeOrder(order.ref);
      notify(`Order ${order.ref} deleted.`);
      onClose();
    } catch (e) {
      notify((e as Error).message, "error");
      setBusy(false);
    }
  };

  const mail = `mailto:${order.email}?subject=${encodeURIComponent(`Your MWAH wholesale order ${order.ref}`)}&body=${encodeURIComponent(`Hi ${order.contact},\n\nThanks for your order ${order.ref}.\n\n`)}`;

  return (
    <div className="adm-drawer" role="dialog" aria-label={`Order ${order.ref}`}>
      <div className="adm-drawer__head">
        <div>
          <p className="adm-muted">{fmtDate(order.createdAt)}</p>
          <h2 className="adm-h2">{order.ref}</h2>
        </div>
        <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>

      <div className="adm-drawer__body">
        <label className="adm-field">
          <span>Status</span>
          <select className="adm-input" value={order.status} disabled={busy} onChange={(e) => update({ status: e.target.value as OrderStatus }, `Order marked ${STATUS_LABEL[e.target.value as OrderStatus].toLowerCase()}.`)}>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>

        <section>
          <h3 className="adm-h3">Retailer</h3>
          <dl className="adm-dl">
            <dt>Business</dt><dd>{order.business}</dd>
            <dt>License #</dt><dd>{order.license}</dd>
            <dt>Contact</dt><dd>{order.contact}</dd>
            <dt>Email</dt><dd><a className="adm-link" href={`mailto:${order.email}`}>{order.email}</a></dd>
            <dt>Phone</dt><dd><a className="adm-link" href={`tel:${order.phone}`}>{order.phone}</a></dd>
            <dt>Address</dt><dd>{order.address}<br />{order.city}, {order.state} {order.zip}</dd>
          </dl>
        </section>

        <section>
          <h3 className="adm-h3">Items · {order.totalUnits} units</h3>
          <ul className="adm-lines">
            {order.lines.map((l) => {
              const p = products.find((x) => x.slug === l.slug);
              return (
                <li key={l.slug}>
                  {p?.thumb ? <img className="adm-thumb adm-thumb--sm" src={p.thumb} alt="" /> : <span className="adm-thumb adm-thumb--sm" />}
                  <span className="adm-lines__name">{l.name}<small>{l.type}</small></span>
                  <b>{l.units}</b>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h3 className="adm-h3">Customer notes</h3>
          <p className="adm-pre">{order.notes || "—"}</p>
        </section>

        <label className="adm-field">
          <span>Private note</span>
          <textarea className="adm-input adm-textarea" rows={3} value={note} maxLength={4000} placeholder="License verified, invoice #, delivery date…" onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="button" className="adm-btn adm-btn--sm" disabled={busy || note === order.adminNote} onClick={() => update({ adminNote: note }, "Note saved.")}>Save note</button>

        <p className="adm-muted adm-hint">{order.emailed ? "This order was also emailed to the orders inbox." : "This order was not emailed (no ORDER_EMAIL set, or delivery failed)."}</p>
      </div>

      <div className="adm-drawer__foot">
        <a className="adm-btn adm-btn--sm" href={mail}><Icon name="mail" size={15} /> Email retailer</a>
        <button type="button" className="adm-btn adm-btn--sm" onClick={() => window.print()}><Icon name="print" size={15} /> Print</button>
        <button type="button" className="adm-btn adm-btn--sm adm-btn--danger" disabled={busy} onClick={remove}><Icon name="trash" size={15} /> Delete</button>
      </div>
    </div>
  );
}

export default function Orders() {
  const { orders, ordersLoaded, reloadOrders } = useAdmin();
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") || "") as OrderStatus | "";
  const selected = params.get("ref");
  const [q, setQ] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { "": orders.length };
    for (const o of orders) c[o.status] = (c[o.status] || 0) + 1;
    return c;
  }, [orders]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return orders.filter((o) =>
      (!status || o.status === status) &&
      (!term || [o.ref, o.business, o.contact, o.email, o.license, o.city].some((v) => v.toLowerCase().includes(term))),
    );
  }, [orders, status, q]);

  const current = orders.find((o) => o.ref === selected);

  const refresh = async () => {
    setRefreshing(true);
    await reloadOrders();
    setRefreshing(false);
  };

  return (
    <div className={"adm-orders" + (current ? " has-drawer" : "")}>
      <PageHeader
        title="Orders"
        subtitle="Wholesale orders placed on the website."
        actions={<>
          <button type="button" className="adm-btn" onClick={refresh} disabled={refreshing}><Icon name="refresh" size={15} /> {refreshing ? "Refreshing…" : "Refresh"}</button>
          <button type="button" className="adm-btn" onClick={() => exportCsv(shown)} disabled={!shown.length}><Icon name="download" size={15} /> Export CSV</button>
        </>}
      />

      <div className="adm-toolbar">
        <input className="adm-input adm-toolbar__search" type="search" placeholder="Search business, email, license, reference…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
        <div className="adm-seg" role="group" aria-label="Status">
          {(["", ...ORDER_STATUSES] as const).map((s) => (
            <button key={s || "all"} type="button" className={"adm-seg__btn" + (status === s ? " is-active" : "")} onClick={() => setParam("status", s || null)}>
              {s ? STATUS_LABEL[s] : "All"} <span className="adm-seg__n">{counts[s] || 0}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="adm-card adm-card--flush">
        {!ordersLoaded ? (
          <p className="adm-empty">Loading orders…</p>
        ) : shown.length === 0 ? (
          <p className="adm-empty">{orders.length ? "No orders match." : "No orders yet. When a retailer places an order on /wholesale it shows up here."}</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Order</th><th>Business</th><th>Location</th><th className="is-num">Units</th><th>Status</th></tr>
              </thead>
              <tbody>
                {shown.map((o) => (
                  <tr key={o.ref} className={o.ref === selected ? "is-selected" : ""} onClick={() => setParam("ref", o.ref)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") setParam("ref", o.ref); }}>
                    <td><b>{o.ref}</b><small>{fmtDate(o.createdAt)}</small></td>
                    <td>{o.business}<small>{o.contact}</small></td>
                    <td>{o.city}, {o.state}</td>
                    <td className="is-num">{o.totalUnits.toLocaleString()}</td>
                    <td><StatusBadge status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {current && <OrderDetail order={current} onClose={() => setParam("ref", null)} />}
    </div>
  );
}
