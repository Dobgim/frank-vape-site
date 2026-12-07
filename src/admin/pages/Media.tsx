import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { ACCEPT_IMAGES, ACCEPT_VIDEO, api, fmtBytes, fmtDay, prepareImage, uploadFile, type MediaItem } from "../api";
import { useAdmin } from "../state";
import { Icon, PageHeader } from "../ui";

const isVideo = (name: string) => /\.(mp4|webm|mov)$/i.test(name);

export default function Media() {
  const { storage, products, notify } = useAdmin();
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [uploading, setUploading] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setItems((await api<{ media: MediaItem[] }>("media")).media);
    } catch (e) {
      notify((e as Error).message, "error");
      setItems([]);
    }
  }, [notify]);
  useEffect(() => { if (storage) load(); else setItems([]); }, [storage, load]);

  const usedBy = (url: string) =>
    products.filter((p) => p.video === url || p.thumb === url || p.poster === url || p.images.some((i) => i.src === url)).map((p) => p.name);

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setUploading(`Uploading ${i + 1} of ${files.length}…`);
        if (f.type.startsWith("image/")) {
          const img = await prepareImage(f);
          await uploadFile(img.blob, f.name, img.type, storage);
        } else {
          await uploadFile(f, f.name, f.type, storage, (pct) => setUploading(`Uploading ${i + 1} of ${files.length}… ${Math.round(pct)}%`));
        }
      }
      if (files.length) notify(`${files.length} file${files.length === 1 ? "" : "s"} uploaded.`);
    } catch (err) {
      notify((err as Error).message || "Upload failed.", "error");
    } finally {
      setUploading("");
      load();
    }
  };

  const remove = async (m: MediaItem) => {
    const users = usedBy(m.url);
    const warn = users.length ? `\n\nIt's still used by: ${users.join(", ")}. Those products will show a broken image.` : "";
    if (!window.confirm(`Delete ${m.name}?${warn}`)) return;
    try {
      await api("media-delete", { body: { url: m.url } });
      setItems((list) => (list || []).filter((x) => x.url !== m.url));
      notify("File deleted.");
    } catch (e) {
      notify((e as Error).message, "error");
    }
  };

  const copy = async (url: string) => {
    const abs = url.startsWith("/") ? location.origin + url : url;
    try {
      await navigator.clipboard.writeText(abs);
      notify("Link copied.");
    } catch {
      window.prompt("Copy this link:", abs);
    }
  };

  return (
    <>
      <PageHeader
        title="Media"
        subtitle="Images and videos you've uploaded. Product images can also be uploaded straight from the product editor."
        actions={<>
          <button type="button" className="adm-btn adm-btn--primary" disabled={!storage || !!uploading} onClick={() => input.current?.click()}><Icon name="upload" size={15} /> Upload</button>
          <input ref={input} type="file" multiple hidden accept={`${ACCEPT_IMAGES},${ACCEPT_VIDEO}`} onChange={onPick} />
        </>}
      />
      {uploading && <div className="adm-banner">{uploading}</div>}
      {items === null ? (
        <p className="adm-muted">Loading…</p>
      ) : items.length === 0 ? (
        <div className="adm-card"><p className="adm-empty">No uploads yet. The original product photos ship with the site and aren't listed here.</p></div>
      ) : (
        <ul className="adm-media">
          {items.map((m) => {
            const users = usedBy(m.url);
            return (
              <li key={m.url} className="adm-media__item">
                <div className="adm-media__preview">
                  {isVideo(m.name) ? <video src={m.url} muted preload="metadata" /> : <img src={m.url} alt="" loading="lazy" />}
                </div>
                <div className="adm-media__info">
                  <span className="adm-media__name" title={m.name}>{m.name}</span>
                  <span className="adm-muted">{fmtBytes(m.size)} · {fmtDay(m.uploadedAt)}</span>
                  <span className="adm-muted">{users.length ? `Used by ${users.join(", ")}` : "Not used"}</span>
                </div>
                <div className="adm-btnrow">
                  <button type="button" className="adm-btn adm-btn--sm" onClick={() => copy(m.url)}><Icon name="copy" size={14} /> Copy link</button>
                  <button type="button" className="adm-icon-btn adm-icon-btn--danger" aria-label={`Delete ${m.name}`} onClick={() => remove(m)}><Icon name="trash" size={15} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
