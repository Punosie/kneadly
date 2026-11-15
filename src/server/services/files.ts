import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { UserError } from "../errors";

export const STORAGE_DIR = path.join(process.cwd(), "storage");
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  "image/png": { ext: "png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/jpeg": { ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/webp": { ext: "webp", magic: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
};

/**
 * Stores an uploaded image (PNG, JPEG or WebP up to 2 MB, verified by file signature, not by name)
 * and returns its public path, served by /files/[...path]. SVG is refused (it can carry scripts).
 */
export async function saveImage(file: File, folder: "logos" | "products"): Promise<string> {
  if (!(file instanceof File) || file.size === 0) throw new UserError("Choose an image file.");
  if (file.size > MAX_BYTES) throw new UserError("Images must be 2 MB or smaller.");
  const type = TYPES[file.type];
  const buf = Buffer.from(await file.arrayBuffer());
  if (!type || !type.magic(buf)) throw new UserError("Use a PNG, JPG or WebP image.");
  const name = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${type.ext}`;
  const dir = path.join(STORAGE_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), buf);
  return `/files/${folder}/${name}`;
}

/** Resolves a public image path (/files/... or /products/... or /brand/...) to a file on disk. */
export function resolvePublicImage(publicPath: string | null | undefined): string | null {
  if (!publicPath) return null;
  const clean = path.posix.normalize(publicPath);
  if (clean.includes("..")) return null;
  if (clean.startsWith("/files/")) return path.join(STORAGE_DIR, clean.slice("/files/".length));
  if (clean.startsWith("/products/") || clean.startsWith("/brand/")) return path.join(process.cwd(), "public", clean);
  return null;
}

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** Data URI for embedding images in PDFs (documents render without network access). */
export async function imageDataUri(publicPath: string | null | undefined): Promise<string | null> {
  const file = resolvePublicImage(publicPath);
  if (!file) return null;
  try {
    const buf = await fs.readFile(file);
    const mime = MIME[path.extname(file).slice(1).toLowerCase()];
    return mime ? `data:${mime};base64,${buf.toString("base64")}` : null;
  } catch {
    return null;
  }
}

export function mimeFor(file: string): string | null {
  return MIME[path.extname(file).slice(1).toLowerCase()] ?? null;
}
