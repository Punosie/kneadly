import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { UserError } from "../errors";
import { log } from "../log";

/**
 * Uploaded images (client logos, product photos).
 *
 * The database always stores a public path like `/files/logos/abc.png`, served to signed-in users by
 * the /files/[...path] route. Where the bytes live depends on STORAGE_DRIVER:
 *   local     (default) `storage/` on disk
 *   supabase  a private Supabase Storage bucket (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_BUCKET)
 * Because the stored paths are identical, a database can move between drivers unchanged.
 */

export const STORAGE_DIR = path.join(process.cwd(), "storage");
export type Folder = "logos" | "products";
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  "image/png": { ext: "png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/jpeg": { ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/webp": { ext: "webp", magic: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
};
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

export function mimeFor(file: string): string | null {
  return MIME[path.extname(file).slice(1).toLowerCase()] ?? null;
}

// ---------------------------------------------------------------- drivers

interface Driver {
  put(key: string, buf: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
}

const localDriver: Driver = {
  async put(key, buf) {
    const file = path.join(STORAGE_DIR, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, buf);
  },
  async get(key) {
    const file = path.join(STORAGE_DIR, key);
    if (!file.startsWith(STORAGE_DIR + path.sep)) return null;
    try {
      return await fs.readFile(file);
    } catch {
      return null;
    }
  },
};

function supabaseDriver(): Driver {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_BUCKET || "kneadly-files";
  if (!url || !key) throw new Error("STORAGE_DRIVER=supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  // Storage REST API (the same endpoints @supabase/storage-js calls), with the server-only service-role key.
  const headers = { authorization: `Bearer ${key}`, apikey: key };
  const objectUrl = (k: string) => `${url}/storage/v1/object/${bucket}/${k.split("/").map(encodeURIComponent).join("/")}`;
  return {
    async put(k, buf, contentType) {
      const res = await fetch(objectUrl(k), {
        method: "POST",
        headers: { ...headers, "content-type": contentType, "x-upsert": "true", "cache-control": "max-age=3600" },
        body: new Uint8Array(buf),
      });
      if (!res.ok) throw new Error(`Supabase Storage upload failed (${res.status}): ${await res.text()}`);
    },
    async get(k) {
      const res = await fetch(objectUrl(k), { headers });
      if (res.status === 400 || res.status === 404) return null;
      if (!res.ok) throw new Error(`Supabase Storage download failed (${res.status}): ${await res.text()}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

let driver: Driver | undefined;
function storage(): Driver {
  if (!driver) {
    const name = process.env.STORAGE_DRIVER || "local";
    if (name === "supabase") driver = supabaseDriver();
    else if (name === "local") driver = localDriver;
    else throw new Error(`Unknown STORAGE_DRIVER "${name}" (use "local" or "supabase")`);
  }
  return driver;
}

// ---------------------------------------------------------------- public API

/** Stores raw bytes under a folder and returns the public path (/files/<folder>/<name>). */
export async function putFile(folder: Folder, name: string, buf: Buffer): Promise<string> {
  const mime = mimeFor(name);
  if (!mime) throw new Error(`Unsupported file type: ${name}`);
  await storage().put(`${folder}/${name}`, buf, mime);
  return `/files/${folder}/${name}`;
}

/** Reads a stored file by its key under /files/ (e.g. "logos/abc.png"). Null when it doesn't exist. */
export async function readStoredFile(key: string): Promise<Buffer | null> {
  const parts = key.split("/");
  if (parts.length !== 2 || parts.some((p) => !p || p === "." || p === ".." || p.includes("\\"))) return null;
  return storage().get(key);
}

/**
 * Stores an uploaded image (PNG, JPEG or WebP up to 2 MB, verified by file signature, not by name)
 * and returns its public path, served by /files/[...path]. SVG is refused (it can carry scripts).
 * Logos appear on PDFs, which can only embed PNG or JPEG, so logos refuse WebP.
 */
export async function saveImage(file: File, folder: Folder): Promise<string> {
  if (!(file instanceof File) || file.size === 0) throw new UserError("Choose an image file.");
  if (file.size > MAX_BYTES) throw new UserError("Images must be 2 MB or smaller.");
  const type = TYPES[file.type];
  const buf = Buffer.from(await file.arrayBuffer());
  if (!type || !type.magic(buf)) throw new UserError(folder === "logos" ? "Use a PNG or JPG image." : "Use a PNG, JPG or WebP image.");
  if (folder === "logos" && type.ext === "webp") throw new UserError("Logos appear on PDF documents, so use a PNG or JPG image.");
  const name = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${type.ext}`;
  return putFile(folder, name, buf);
}

/** Reads the bytes behind a public image path (/files/... from storage, /products/... or /brand/... from public/). */
async function readPublicImage(publicPath: string): Promise<Buffer | null> {
  const clean = path.posix.normalize(publicPath);
  if (clean.includes("..")) return null;
  if (clean.startsWith("/files/")) return readStoredFile(clean.slice("/files/".length));
  if (clean.startsWith("/products/") || clean.startsWith("/brand/")) {
    try {
      return await fs.readFile(path.join(process.cwd(), "public", clean));
    } catch {
      return null;
    }
  }
  return null;
}

/** Data URI for embedding images in PDFs (documents render without network access). */
export async function imageDataUri(publicPath: string | null | undefined): Promise<string | null> {
  if (!publicPath) return null;
  const mime = mimeFor(publicPath);
  if (!mime) return null;
  try {
    const buf = await readPublicImage(publicPath);
    return buf ? `data:${mime};base64,${buf.toString("base64")}` : null;
  } catch (err) {
    log.warn({ err, publicPath }, "could not load image for document");
    return null;
  }
}
