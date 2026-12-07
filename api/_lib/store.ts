/**
 * Storage for the admin dashboard.
 *
 * Production: Vercel Blob (connect a Blob store to the project; Vercel sets
 * BLOB_READ_WRITE_TOKEN). Local `npm run dev`: plain files under ./.data.
 *
 * Three kinds of data:
 *  - docs     one JSON document per name (e.g. "products"), every save kept as
 *             a version so the admin can restore an earlier one.
 *  - records  many small JSON files per collection (e.g. "orders"), one per id.
 *  - media    uploaded images and videos.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { del, head, list, put } from "@vercel/blob";
import { isProd } from "./http.js";

export interface MediaItem { url: string; name: string; size: number; uploadedAt: string }
export interface DocVersion { id: string; savedAt: string }

export interface Store {
  kind: "blob" | "local";
  /** Latest saved document. `fresh` skips caches (admin reads); public reads may be up to a minute old. */
  readDoc<T>(name: string, fresh?: boolean): Promise<T | null>;
  writeDoc(name: string, data: unknown): Promise<void>;
  listVersions(name: string): Promise<DocVersion[]>;
  readVersion<T>(name: string, id: string): Promise<T | null>;
  putRecord(col: string, id: string, data: unknown): Promise<void>;
  getRecord<T>(col: string, id: string): Promise<T | null>;
  listRecords<T>(col: string): Promise<T[]>;
  deleteRecord(col: string, id: string): Promise<void>;
  listMedia(): Promise<MediaItem[]>;
  deleteMedia(url: string): Promise<void>;
  /** Local store only: save an uploaded file and return its URL. */
  saveLocalMedia?(name: string, data: Uint8Array): Promise<string>;
}

const KEEP_VERSIONS = 25;
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const assertId = (id: string) => {
  if (!ID_RE.test(id)) throw new Error("bad id");
};
const stamp = () => String(Date.now()).padStart(14, "0");

/* ------------------------------------------------------------------ Blob */

async function listAll(prefix: string) {
  const out: { url: string; pathname: string; size: number; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    out.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) return null;
  return (await r.json()) as T;
}

/** Version files are "<14-digit timestamp>-<random>.json": newest sorts last. */
const versionId = (pathname: string) => pathname.split("/").pop()!.replace(/\.json$/, "");

const blobStore: Store = {
  kind: "blob",

  async readDoc<T>(name: string, fresh = false) {
    assertId(name);
    if (!fresh) {
      try {
        const meta = await head(`cms/docs/${name}/current.json`);
        return await fetchJson<T>(meta.url);
      } catch {
        return null; // not saved yet
      }
    }
    const versions = await listAll(`cms/docs/${name}/v/`);
    if (!versions.length) return null;
    versions.sort((a, b) => a.pathname.localeCompare(b.pathname));
    return fetchJson<T>(versions[versions.length - 1].url);
  },

  async writeDoc(name, data) {
    assertId(name);
    const body = JSON.stringify(data);
    await put(`cms/docs/${name}/v/${stamp()}.json`, body, { access: "public", addRandomSuffix: true, contentType: "application/json" });
    await put(`cms/docs/${name}/current.json`, body, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
    const versions = await listAll(`cms/docs/${name}/v/`);
    versions.sort((a, b) => b.pathname.localeCompare(a.pathname));
    const old = versions.slice(KEEP_VERSIONS).map((v) => v.url);
    if (old.length) await del(old);
  },

  async listVersions(name) {
    assertId(name);
    const versions = await listAll(`cms/docs/${name}/v/`);
    versions.sort((a, b) => b.pathname.localeCompare(a.pathname));
    return versions.map((v) => ({ id: versionId(v.pathname), savedAt: new Date(v.uploadedAt).toISOString() }));
  },

  async readVersion<T>(name: string, id: string) {
    assertId(name);
    assertId(id);
    const match = (await listAll(`cms/docs/${name}/v/${id}`)).find((v) => versionId(v.pathname) === id);
    return match ? fetchJson<T>(match.url) : null;
  },

  async putRecord(col, id, data) {
    assertId(col);
    assertId(id);
    const existing = await blobRecordFiles(col, id);
    // Random suffix keeps the URL unguessable; the old file is removed after the new one exists.
    await put(`cms/records/${col}/${id}.json`, JSON.stringify(data), { access: "public", addRandomSuffix: true, contentType: "application/json" });
    if (existing.length) await del(existing.map((b) => b.url));
  },

  async getRecord<T>(col: string, id: string) {
    assertId(col);
    assertId(id);
    const files = await blobRecordFiles(col, id);
    if (!files.length) return null;
    files.sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt));
    return fetchJson<T>(files[0].url);
  },

  async listRecords<T>(col: string) {
    assertId(col);
    const files = await listAll(`cms/records/${col}/`);
    // Keep only the newest file per id (an update can briefly leave two).
    const byId = new Map<string, (typeof files)[number]>();
    for (const f of files) {
      const id = recordIdOf(f.pathname);
      const prev = byId.get(id);
      if (!prev || +new Date(f.uploadedAt) > +new Date(prev.uploadedAt)) byId.set(id, f);
    }
    const out: T[] = [];
    const all = [...byId.values()];
    for (let i = 0; i < all.length; i += 20) {
      const batch = await Promise.all(all.slice(i, i + 20).map((f) => fetchJson<T>(f.url).catch(() => null)));
      batch.forEach((r) => r && out.push(r));
    }
    return out;
  },

  async deleteRecord(col, id) {
    assertId(col);
    assertId(id);
    const files = await blobRecordFiles(col, id);
    if (files.length) await del(files.map((b) => b.url));
  },

  async listMedia() {
    const files = await listAll("cms/media/");
    return files
      .map((f) => ({ url: f.url, name: f.pathname.slice("cms/media/".length), size: f.size, uploadedAt: new Date(f.uploadedAt).toISOString() }))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  },

  async deleteMedia(url) {
    const u = new URL(url);
    if (!u.hostname.endsWith(".blob.vercel-storage.com") || !u.pathname.startsWith("/cms/media/")) throw new Error("not a media file");
    await del(url);
  },
};

/** "cms/records/orders/WO-ABC-1234-x7Yq.json" -> "WO-ABC-1234" (random suffix is the last "-" part). */
function recordIdOf(pathname: string) {
  const file = pathname.split("/").pop()!.replace(/\.json$/, "");
  const cut = file.lastIndexOf("-");
  return cut > 0 ? file.slice(0, cut) : file;
}

async function blobRecordFiles(col: string, id: string) {
  return (await listAll(`cms/records/${col}/${id}-`)).filter((f) => recordIdOf(f.pathname) === id);
}

/* ----------------------------------------------------------------- Local */

const ROOT = path.resolve(process.cwd(), ".data");
const MEDIA_DIR = path.join(ROOT, "media");

async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}
async function writeJsonFile(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2));
}
async function readDirSafe(dir: string) {
  try {
    return await fs.readdir(dir);
  } catch {
    return [];
  }
}

const localStore: Store = {
  kind: "local",

  async readDoc<T>(name: string) {
    assertId(name);
    const files = (await readDirSafe(path.join(ROOT, "docs", name))).filter((f) => f.endsWith(".json")).sort();
    return files.length ? readJsonFile<T>(path.join(ROOT, "docs", name, files[files.length - 1])) : null;
  },

  async writeDoc(name, data) {
    assertId(name);
    const dir = path.join(ROOT, "docs", name);
    await writeJsonFile(path.join(dir, `${stamp()}-${Math.random().toString(36).slice(2, 8)}.json`), data);
    const files = (await readDirSafe(dir)).filter((f) => f.endsWith(".json")).sort().reverse();
    await Promise.all(files.slice(KEEP_VERSIONS).map((f) => fs.unlink(path.join(dir, f))));
  },

  async listVersions(name) {
    assertId(name);
    const dir = path.join(ROOT, "docs", name);
    const files = (await readDirSafe(dir)).filter((f) => f.endsWith(".json")).sort().reverse();
    return files.map((f) => ({ id: f.replace(/\.json$/, ""), savedAt: new Date(Number(f.slice(0, 14))).toISOString() }));
  },

  async readVersion<T>(name: string, id: string) {
    assertId(name);
    assertId(id);
    return readJsonFile<T>(path.join(ROOT, "docs", name, `${id}.json`));
  },

  async putRecord(col, id, data) {
    assertId(col);
    assertId(id);
    await writeJsonFile(path.join(ROOT, "records", col, `${id}.json`), data);
  },

  async getRecord<T>(col: string, id: string) {
    assertId(col);
    assertId(id);
    return readJsonFile<T>(path.join(ROOT, "records", col, `${id}.json`));
  },

  async listRecords<T>(col: string) {
    assertId(col);
    const dir = path.join(ROOT, "records", col);
    const files = (await readDirSafe(dir)).filter((f) => f.endsWith(".json"));
    const out = await Promise.all(files.map((f) => readJsonFile<T>(path.join(dir, f))));
    return out.filter((r): r is Awaited<T> => r !== null) as T[];
  },

  async deleteRecord(col, id) {
    assertId(col);
    assertId(id);
    await fs.rm(path.join(ROOT, "records", col, `${id}.json`), { force: true });
  },

  async listMedia() {
    const files = await readDirSafe(MEDIA_DIR);
    const items = await Promise.all(files.map(async (name) => {
      const st = await fs.stat(path.join(MEDIA_DIR, name));
      return { url: `/__media/${name}`, name, size: st.size, uploadedAt: st.mtime.toISOString() };
    }));
    return items.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  },

  async deleteMedia(url) {
    const name = url.replace(/^\/__media\//, "");
    if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error("not a media file");
    await fs.rm(path.join(MEDIA_DIR, name), { force: true });
  },

  async saveLocalMedia(name, data) {
    await fs.mkdir(MEDIA_DIR, { recursive: true });
    await fs.writeFile(path.join(MEDIA_DIR, name), data);
    return `/__media/${name}`;
  },
};

/** Blob when a store is connected; local files during development; otherwise none. */
export function getStore(): Store | null {
  if (process.env.BLOB_READ_WRITE_TOKEN) return blobStore;
  if (!isProd()) return localStore;
  return null;
}

export const LOCAL_MEDIA_DIR = MEDIA_DIR;
