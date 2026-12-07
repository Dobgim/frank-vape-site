import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Product, ProductImage, ProductType } from "../../data/products";
import { ACCEPT_IMAGES, ACCEPT_VIDEO, prepareImage, slugify, uploadFile } from "../api";
import { useAdmin } from "../state";
import { Icon, PageHeader } from "../ui";

const IMAGE_STYLES = [
  { value: "pd-hero__image--paper-blend", label: "Product shot (blends into grey background)" },
  { value: "pd-gallery__shot--full", label: "Lifestyle photo (fills the frame)" },
  { value: "", label: "Plain" },
];

function blankProduct(): Product {
  return {
    slug: "", key: "", name: "", type: "HYBRID", vibe: "", moods: [], homeMoods: "",
    video: "", poster: "", thumb: "", catalogPaper: true, catalogAlt: "", homeNoSnippet: false,
    caption: "", description: "", images: [],
    specs: [
      { label: "Capacity", value: "1g" },
      { label: "Format", value: "All-in-one" },
      { label: "Classification", value: "Hybrid" },
    ],
    faq: [], title: "", metaDescription: "", hidden: false, soldOut: false,
  };
}

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="adm-card adm-form-section">
      <div className="adm-card__head">
        <h2 className="adm-h2">{title}</h2>
        {hint && <span className="adm-muted">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Field({ label, hint, children, count }: { label: string; hint?: ReactNode; children: ReactNode; count?: [number, number] }) {
  return (
    <label className="adm-field">
      <span>{label}{count && <em className={count[0] > count[1] ? "is-over" : ""}>{count[0]}/{count[1]}</em>}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export default function ProductEditor() {
  const { slug: routeSlug } = useParams();
  const isNew = !routeSlug;
  const { products, saveProducts, storage, notify } = useAdmin();
  const navigate = useNavigate();
  const original = useMemo(() => products.find((p) => p.slug === routeSlug), [products, routeSlug]);

  const [p, setP] = useState<Product>(() => (original ? structuredClone(original) : blankProduct()));
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [moodsText, setMoodsText] = useState(() => (original?.moods ?? []).join(", "));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<string>("");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const imgInput = useRef<HTMLInputElement>(null);
  const vidInput = useRef<HTMLInputElement>(null);

  // Re-sync when navigating between products.
  useEffect(() => {
    if (original) {
      setP(structuredClone(original));
      setMoodsText(original.moods.join(", "));
      setSlugTouched(true);
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSlug]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!isNew && !original && !busy) {
    return <p className="adm-muted">This product doesn't exist. <Link className="adm-link" to="/admin/products">Back to products</Link></p>;
  }

  const set = (change: Partial<Product>) => {
    setP((cur) => ({ ...cur, ...change }));
    setDirty(true);
  };
  const setName = (name: string) => set(slugTouched ? { name } : { name, slug: slugify(name) });
  const setType = (type: ProductType) => {
    const nice = type[0] + type.slice(1).toLowerCase();
    set({ type, specs: p.specs.map((s) => (s.label === "Classification" ? { ...s, value: nice } : s)) });
  };

  /* ---------- images ---------- */
  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    try {
      const added: ProductImage[] = [];
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        setUploading(`Uploading image ${i + 1} of ${list.length}…`);
        const img = await prepareImage(f);
        const url = await uploadFile(img.blob, `${p.slug || slugify(p.name) || "product"}-${f.name}`, img.type, storage);
        added.push({ src: url, width: img.width, height: img.height, className: "pd-hero__image--paper-blend", alt: p.name ? `${p.name} MWAH cannabis vape pen` : "" });
      }
      setP((cur) => {
        const images = [...cur.images, ...added];
        return { ...cur, images, thumb: cur.thumb || images[0].src, poster: cur.poster || images[0].src };
      });
      setDirty(true);
      notify(`${added.length} image${added.length === 1 ? "" : "s"} uploaded. Save the product to publish.`);
    } catch (e) {
      notify((e as Error).message || "Upload failed.", "error");
    } finally {
      setUploading("");
    }
  };
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addFiles(e.target.files);
    e.target.value = "";
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  };
  const setImage = (i: number, change: Partial<ProductImage>) => set({ images: p.images.map((img, j) => (j === i ? { ...img, ...change } : img)) });
  const moveImage = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= p.images.length) return;
    const images = [...p.images];
    [images[i], images[j]] = [images[j], images[i]];
    set({ images });
  };
  const removeImage = (i: number) => {
    const removed = p.images[i];
    const images = p.images.filter((_, j) => j !== i);
    const first = images[0]?.src || "";
    set({
      images,
      thumb: p.thumb === removed.src ? first : p.thumb,
      poster: p.poster === removed.src ? first : p.poster,
    });
  };
  const addImageUrl = () => {
    const url = window.prompt("Image URL (https://… or a site path like /assets/img/…)");
    if (!url) return;
    if (!/^(https:\/\/|\/)/.test(url.trim())) return notify("Use an https:// URL or a path starting with /.", "error");
    const img = { src: url.trim(), width: 1000, height: 1000, className: "pd-hero__image--paper-blend", alt: p.name };
    set({ images: [...p.images, img], thumb: p.thumb || img.src, poster: p.poster || img.src });
  };

  /* ---------- video ---------- */
  const onVideo = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (storage === "local" && f.size > 100 * 1024 * 1024) return notify("Videos up to 100 MB in local mode.", "error");
    try {
      setUploading("Uploading video… 0%");
      const url = await uploadFile(f, `${p.slug || "product"}-${f.name}`, f.type, storage, (pct) => setUploading(`Uploading video… ${Math.round(pct)}%`));
      set({ video: url });
      notify("Video uploaded. Save the product to publish.");
    } catch (err) {
      notify((err as Error).message || "Upload failed.", "error");
    } finally {
      setUploading("");
    }
  };

  /* ---------- save ---------- */
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const moods = moodsText.split(/[,·\n]/).map((m) => m.trim()).filter(Boolean).slice(0, 8);
    const product: Product = { ...p, name: p.name.trim(), slug: p.slug.trim(), key: p.slug.trim(), moods, homeMoods: moods.join(" · ") };
    if (!product.name) return setError("Give the product a name.");
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(product.slug)) return setError("The URL slug may only use lowercase letters, numbers and hyphens.");
    if (products.some((x) => x.slug === product.slug && x.slug !== routeSlug)) return setError(`Another product already uses /products/${product.slug}.`);
    if (!product.images.length && !product.hidden) return setError("Add at least one image before showing this product on the website (or tick “Hide from website”).");

    const next = isNew ? [...products, product] : products.map((x) => (x.slug === routeSlug ? product : x));
    setBusy(true);
    const ok = await saveProducts(next, isNew ? `${product.name} added.` : `${product.name} saved.`);
    if (ok) {
      setDirty(false);
      if (isNew || product.slug !== routeSlug) navigate(`/admin/products/${product.slug}`, { replace: true });
    }
    setBusy(false);
  };

  const remove = async () => {
    if (!original || !window.confirm(`Delete "${original.name}"? It disappears from the website right away.`)) return;
    setBusy(true);
    const ok = await saveProducts(products.filter((x) => x.slug !== original.slug), `Deleted ${original.name}.`);
    setBusy(false);
    if (ok) {
      setDirty(false);
      navigate("/admin/products");
    }
  };

  const canSave = !!storage && !busy && !uploading;

  return (
    <form onSubmit={submit} className="adm-editor">
      <PageHeader
        title={isNew ? "New product" : p.name || "Edit product"}
        subtitle={<Link className="adm-link" to="/admin/products">← All products</Link>}
        actions={<>
          {!isNew && !original?.hidden && <a className="adm-btn" href={`/products/${original?.slug}`} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> View</a>}
          <button className="adm-btn adm-btn--primary" disabled={!canSave}>{busy ? "Saving…" : isNew ? "Create product" : "Save changes"}</button>
        </>}
      />
      {error && <div className="adm-banner adm-banner--error" role="alert">{error}</div>}
      {uploading && <div className="adm-banner">{uploading}</div>}

      <div className="adm-editor__grid">
        <div className="adm-editor__main">
          <Section title="Basics">
            <Field label="Name"><input className="adm-input" value={p.name} maxLength={80} required onChange={(e) => setName(e.target.value)} placeholder="e.g. Cherry Crush" /></Field>
            <div className="adm-row2">
              <Field label="Type">
                <select className="adm-input" value={p.type} onChange={(e) => setType(e.target.value as ProductType)}>
                  <option value="SATIVA">Sativa</option>
                  <option value="HYBRID">Hybrid</option>
                  <option value="INDICA">Indica</option>
                </select>
              </Field>
              <Field label="URL slug" hint={<>Page address: /products/<b>{p.slug || "…"}</b>{!isNew && p.slug !== routeSlug && " · changing it breaks old links"}</>}>
                <input className="adm-input" value={p.slug} maxLength={48} required onChange={(e) => { setSlugTouched(true); set({ slug: slugify(e.target.value) || e.target.value.toLowerCase() }); }} />
              </Field>
            </div>
            <Field label="Tagline" hint="Short flavor line shown on cards, e.g. “Rich coffee. Creamy vanilla, smooth.”" count={[p.vibe.length, 200]}>
              <input className="adm-input" value={p.vibe} maxLength={200} onChange={(e) => set({ vibe: e.target.value })} />
            </Field>
            <Field label="Moods" hint="Separate with commas, up to 8. Shown as pills on the product page.">
              <input className="adm-input" value={moodsText} onChange={(e) => { setMoodsText(e.target.value); setDirty(true); }} placeholder="Rise & Grind, Espresso Yourself" />
            </Field>
            <Field label="Description" count={[p.description.length, 4000]}>
              <textarea className="adm-input adm-textarea" rows={5} maxLength={4000} value={p.description} onChange={(e) => set({ description: e.target.value })} />
            </Field>
            <Field label="Caption" hint="Small line above the name on the product page. Leave empty for the default.">
              <input className="adm-input" value={p.caption} maxLength={80} placeholder={`${p.type} · CANNABIS VAPE PEN`} onChange={(e) => set({ caption: e.target.value })} />
            </Field>
          </Section>

          <Section title="Images" hint="First image is the main photo. Large photos are resized automatically.">
            <div
              className={"adm-drop" + (dragOver ? " is-over" : "")}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
            >
              {p.images.length > 0 && (
                <ul className="adm-images">
                  {p.images.map((img, i) => (
                    <li key={img.src + i} className="adm-images__item">
                      <div className="adm-images__preview"><img src={img.src} alt="" /></div>
                      <div className="adm-images__tools">
                        <button type="button" className="adm-icon-btn" aria-label="Move left" disabled={i === 0} onClick={() => moveImage(i, -1)}><Icon name="left" size={15} /></button>
                        <button type="button" className="adm-icon-btn" aria-label="Move right" disabled={i === p.images.length - 1} onClick={() => moveImage(i, 1)}><Icon name="right" size={15} /></button>
                        <button type="button" className="adm-icon-btn adm-icon-btn--danger" aria-label="Remove image" onClick={() => removeImage(i)}><Icon name="trash" size={15} /></button>
                      </div>
                      <label className="adm-check">
                        <input type="radio" name="thumb" checked={p.thumb === img.src} onChange={() => set({ thumb: img.src, poster: img.src })} />
                        Card image
                      </label>
                      <input className="adm-input adm-input--sm" placeholder="Alt text (describe the photo)" value={img.alt} maxLength={200} onChange={(e) => setImage(i, { alt: e.target.value })} />
                      <select className="adm-input adm-input--sm" value={img.className} onChange={(e) => setImage(i, { className: e.target.value })} aria-label="Display style">
                        {IMAGE_STYLES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              )}
              <div className="adm-drop__cta">
                <Icon name="upload" size={22} />
                <span>Drag photos here, or</span>
                <button type="button" className="adm-btn adm-btn--sm" disabled={!storage || !!uploading} onClick={() => imgInput.current?.click()}>Choose files</button>
                <button type="button" className="adm-btn adm-btn--sm adm-btn--ghost" onClick={addImageUrl}>Add by URL</button>
                <input ref={imgInput} type="file" accept={ACCEPT_IMAGES} multiple hidden onChange={onPick} />
              </div>
            </div>
            <p className="adm-muted adm-hint">“Card image” is used on the catalog, the cart and as the homepage video poster.</p>
          </Section>

          <Section title="Homepage video" hint="Plays on the homepage card. Optional.">
            {p.video ? (
              <div className="adm-video">
                <video src={p.video} poster={p.poster || undefined} muted loop playsInline controls preload="metadata" />
                <div className="adm-video__side">
                  <code className="adm-code">{p.video}</code>
                  <div className="adm-btnrow">
                    <button type="button" className="adm-btn adm-btn--sm" disabled={!storage || !!uploading} onClick={() => vidInput.current?.click()}>Replace</button>
                    <button type="button" className="adm-btn adm-btn--sm adm-btn--danger" onClick={() => set({ video: "" })}>Remove</button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="adm-btnrow">
                <button type="button" className="adm-btn" disabled={!storage || !!uploading} onClick={() => vidInput.current?.click()}><Icon name="upload" size={15} /> Upload video</button>
                <span className="adm-muted">MP4 or WebM, short loop, ideally under 10 MB. Without a video the card shows the card image.</span>
              </div>
            )}
            <input ref={vidInput} type="file" accept={ACCEPT_VIDEO} hidden onChange={onVideo} />
          </Section>

          <Section title="Specs">
            {p.specs.map((s, i) => (
              <div className="adm-row2 adm-row2--tight" key={i}>
                <input className="adm-input" placeholder="Label" value={s.label} maxLength={60} aria-label="Spec label" onChange={(e) => set({ specs: p.specs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                <div className="adm-inline">
                  <input className="adm-input" placeholder="Value" value={s.value} maxLength={120} aria-label="Spec value" onChange={(e) => set({ specs: p.specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
                  <button type="button" className="adm-icon-btn adm-icon-btn--danger" aria-label="Remove spec" onClick={() => set({ specs: p.specs.filter((_, j) => j !== i) })}><Icon name="close" size={15} /></button>
                </div>
              </div>
            ))}
            <button type="button" className="adm-btn adm-btn--sm adm-btn--ghost" onClick={() => set({ specs: [...p.specs, { label: "", value: "" }] })}><Icon name="plus" size={14} /> Add spec</button>
          </Section>

          <Section title="FAQ" hint="Answers may include links: <a href=&quot;/wholesale&quot;>order</a>">
            {p.faq.map((f, i) => (
              <div className="adm-faq" key={i}>
                <div className="adm-inline">
                  <input className="adm-input" placeholder="Question" value={f.q} maxLength={300} aria-label="Question" onChange={(e) => set({ faq: p.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} />
                  <button type="button" className="adm-icon-btn adm-icon-btn--danger" aria-label="Remove question" onClick={() => set({ faq: p.faq.filter((_, j) => j !== i) })}><Icon name="close" size={15} /></button>
                </div>
                <textarea className="adm-input adm-textarea" rows={2} placeholder="Answer" value={f.a} maxLength={4000} aria-label="Answer" onChange={(e) => set({ faq: p.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })} />
              </div>
            ))}
            <button type="button" className="adm-btn adm-btn--sm adm-btn--ghost" onClick={() => set({ faq: [...p.faq, { q: "", a: "" }] })}><Icon name="plus" size={14} /> Add question</button>
          </Section>

          <Section title="Search engines" hint="Leave empty for sensible defaults.">
            <Field label="Page title" count={[p.title.length, 160]}>
              <input className="adm-input" value={p.title} maxLength={160} placeholder={`${p.name || "Name"} | MWAH Cannabis Vape Pen`} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label="Meta description" count={[p.metaDescription.length, 160]} hint="About 150 characters show in Google results.">
              <textarea className="adm-input adm-textarea" rows={2} maxLength={320} value={p.metaDescription} placeholder={p.vibe} onChange={(e) => set({ metaDescription: e.target.value })} />
            </Field>
          </Section>
        </div>

        <aside className="adm-editor__side">
          <Section title="Visibility">
            <label className="adm-switch">
              <input type="checkbox" checked={!p.hidden} onChange={(e) => set({ hidden: !e.target.checked })} />
              <span><b>Show on website</b><small>{p.hidden ? "Hidden: only visible here." : "Listed in the catalog, homepage and cart."}</small></span>
            </label>
            <label className="adm-switch">
              <input type="checkbox" checked={!!p.soldOut} onChange={(e) => set({ soldOut: e.target.checked })} />
              <span><b>Sold out</b><small>Still shown, but can’t be added to the cart.</small></span>
            </label>
            <label className="adm-switch">
              <input type="checkbox" checked={p.catalogPaper} onChange={(e) => set({ catalogPaper: e.target.checked })} />
              <span><b>Grey photo backdrop</b><small>Blend the card image into a soft grey tile on the catalog page.</small></span>
            </label>
          </Section>

          <Section title="Preview">
            <div className="adm-preview">
              <div className={"adm-preview__img" + (p.catalogPaper ? " is-paper" : "")}>
                {p.thumb ? <img src={p.thumb} alt="" /> : <span className="adm-muted">No image yet</span>}
              </div>
              <p className="adm-preview__type">{p.type}</p>
              <p className="adm-preview__name">{p.name || "Product name"}</p>
              <p className="adm-preview__vibe">{p.vibe || "Tagline"}</p>
              <p className="adm-preview__moods">{moodsText.split(/[,·\n]/).map((m) => m.trim()).filter(Boolean).join(" · ")}</p>
            </div>
          </Section>

          <div className="adm-editor__save">
            <button className="adm-btn adm-btn--primary adm-btn--block" disabled={!canSave}>{busy ? "Saving…" : isNew ? "Create product" : "Save changes"}</button>
            {dirty && <p className="adm-muted adm-hint">You have unsaved changes.</p>}
            {!isNew && <button type="button" className="adm-btn adm-btn--danger adm-btn--block" disabled={busy || !storage} onClick={remove}><Icon name="trash" size={15} /> Delete product</button>}
          </div>
        </aside>
      </div>
    </form>
  );
}
