import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Product } from "../../data/products";
import { useAdmin } from "../state";
import { Badge, Icon, PageHeader } from "../ui";

type Filter = "all" | "live" | "hidden" | "soldout";

export default function ProductsList() {
  const { products, saveProducts, storage } = useAdmin();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return products.filter((p) =>
      (!term || p.name.toLowerCase().includes(term) || p.slug.includes(term) || p.vibe.toLowerCase().includes(term)) &&
      (!type || p.type === type) &&
      (filter === "all" || (filter === "live" && !p.hidden) || (filter === "hidden" && p.hidden) || (filter === "soldout" && p.soldOut)),
    );
  }, [products, q, type, filter]);
  const filtered = shown.length !== products.length;

  const save = async (next: Product[], msg?: string) => {
    setBusy(true);
    await saveProducts(next, msg);
    setBusy(false);
  };
  const patch = (slug: string, change: Partial<Product>, msg: string) =>
    save(products.map((p) => (p.slug === slug ? { ...p, ...change } : p)), msg);

  const move = (slug: string, dir: -1 | 1) => {
    const i = products.findIndex((p) => p.slug === slug);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= products.length) return;
    const next = [...products];
    [next[i], next[j]] = [next[j], next[i]];
    save(next, "Order updated.");
  };

  const duplicate = (p: Product) => {
    let n = 2;
    while (products.some((x) => x.slug === `${p.slug}-${n}`)) n++;
    const copy: Product = { ...structuredClone(p), slug: `${p.slug}-${n}`, key: `${p.slug}-${n}`, name: `${p.name} (copy)`, hidden: true };
    const i = products.findIndex((x) => x.slug === p.slug);
    const next = [...products];
    next.splice(i + 1, 0, copy);
    save(next, `Duplicated as a hidden draft: ${copy.name}.`).then(() => navigate(`/admin/products/${copy.slug}`));
  };

  const remove = (p: Product) => {
    if (!window.confirm(`Delete "${p.name}"?\n\nIt disappears from the website right away. You can bring it back from Settings → Catalog history.`)) return;
    save(products.filter((x) => x.slug !== p.slug), `Deleted ${p.name}.`);
  };

  const disabled = busy || !storage;

  return (
    <>
      <PageHeader
        title="Products"
        subtitle={`${products.length} products · ${products.filter((p) => !p.hidden).length} on the website`}
        actions={<Link className="adm-btn adm-btn--primary" to="/admin/products/new"><Icon name="plus" size={16} /> Add product</Link>}
      />

      <div className="adm-toolbar">
        <input className="adm-input adm-toolbar__search" type="search" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        <select className="adm-input" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
          <option value="">All types</option>
          <option value="SATIVA">Sativa</option>
          <option value="HYBRID">Hybrid</option>
          <option value="INDICA">Indica</option>
        </select>
        <div className="adm-seg" role="group" aria-label="Status">
          {(["all", "live", "hidden", "soldout"] as Filter[]).map((f) => (
            <button key={f} type="button" className={"adm-seg__btn" + (filter === f ? " is-active" : "")} onClick={() => setFilter(f)}>
              {{ all: "All", live: "Live", hidden: "Hidden", soldout: "Sold out" }[f]}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="adm-card"><p className="adm-empty">No products match. <Link className="adm-link" to="/admin/products/new">Add a product</Link></p></div>
      ) : (
        <div className="adm-card adm-card--flush">
          <ul className="adm-plist">
            {shown.map((p) => {
              const index = products.indexOf(p);
              return (
                <li key={p.slug} className={"adm-plist__row" + (p.hidden ? " is-hidden" : "")}>
                  <div className="adm-plist__order">
                    <button type="button" className="adm-icon-btn" title="Move up" aria-label={`Move ${p.name} up`} disabled={disabled || filtered || index === 0} onClick={() => move(p.slug, -1)}><Icon name="up" size={16} /></button>
                    <button type="button" className="adm-icon-btn" title="Move down" aria-label={`Move ${p.name} down`} disabled={disabled || filtered || index === products.length - 1} onClick={() => move(p.slug, 1)}><Icon name="down" size={16} /></button>
                  </div>
                  <Link to={`/admin/products/${p.slug}`} className="adm-plist__media">
                    {p.thumb ? <img className="adm-thumb" src={p.thumb} alt="" loading="lazy" /> : <span className="adm-thumb" />}
                  </Link>
                  <div className="adm-plist__info">
                    <Link to={`/admin/products/${p.slug}`} className="adm-plist__name">{p.name}</Link>
                    <span className="adm-muted adm-plist__vibe">{p.vibe || "No tagline"}</span>
                    <span className="adm-plist__badges">
                      <Badge tone="grey">{p.type}</Badge>
                      {p.hidden ? <Badge tone="dark">Hidden</Badge> : <Badge tone="green">Live</Badge>}
                      {p.soldOut && <Badge tone="amber">Sold out</Badge>}
                      <span className="adm-muted">{p.images.length} image{p.images.length === 1 ? "" : "s"}{p.video ? " · video" : ""}</span>
                    </span>
                  </div>
                  <div className="adm-plist__actions">
                    <button type="button" className="adm-btn adm-btn--sm" disabled={disabled} onClick={() => patch(p.slug, { hidden: !p.hidden }, p.hidden ? `${p.name} is now on the website.` : `${p.name} is now hidden.`)}>
                      <Icon name={p.hidden ? "eye" : "eyeOff"} size={15} /> {p.hidden ? "Show" : "Hide"}
                    </button>
                    <button type="button" className="adm-btn adm-btn--sm" disabled={disabled} onClick={() => patch(p.slug, { soldOut: !p.soldOut }, p.soldOut ? `${p.name} is back in stock.` : `${p.name} marked sold out.`)}>
                      {p.soldOut ? "In stock" : "Sold out"}
                    </button>
                    <Link className="adm-btn adm-btn--sm" to={`/admin/products/${p.slug}`}><Icon name="edit" size={15} /> Edit</Link>
                    <details className="adm-more">
                      <summary className="adm-icon-btn" aria-label="More actions">⋯</summary>
                      <div className="adm-more__menu">
                        {!p.hidden && <a href={`/products/${p.slug}`} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> View on site</a>}
                        <button type="button" disabled={disabled} onClick={() => duplicate(p)}><Icon name="copy" size={15} /> Duplicate</button>
                        <button type="button" className="is-danger" disabled={disabled} onClick={() => remove(p)}><Icon name="trash" size={15} /> Delete</button>
                      </div>
                    </details>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {filtered && shown.length > 0 && <p className="adm-muted adm-hint">Clear search and filters to reorder products.</p>}
      {!filtered && <p className="adm-muted adm-hint">The order here is the order on the website.</p>}
    </>
  );
}
