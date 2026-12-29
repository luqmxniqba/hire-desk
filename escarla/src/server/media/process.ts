import "server-only";
import sharp, { type OutputInfo, type Sharp } from "sharp";
import { sha256 } from "@/server/crypto";
import { DomainError } from "@/server/errors";
import { mediaStore } from "@/server/storage";

/**
 * Every uploaded image is decoded and written again from its pixels. That removes location and
 * camera metadata, defuses files that are not what they claim to be, and gives us a fingerprint
 * for spotting the same photograph on more than one account.
 */

export const imageSizes = { s: 480, m: 960, l: 1600 } as const;
export type ImageSize = keyof typeof imageSizes;
export const isImageSize = (value: unknown): value is ImageSize => typeof value === "string" && value in imageSizes;

const accepted = new Set(["jpeg", "png", "webp", "avif", "heif"]);
const maximumBytes = 10 * 1024 * 1024;
const minimumSide = 480;

export type ProcessedImage = {
  key: string;
  width: number;
  height: number;
  veilData: string;
  contentHash: string;
  /** 64 bits as text, for PostgreSQL's bit(64). */
  perceptualHash: string;
};

export async function processImage(input: Buffer, folder: "photos" | "attachments"): Promise<ProcessedImage> {
  if (input.length > maximumBytes) throw new DomainError("photo_size");
  const source = sharp(input, { limitInputPixels: 50_000_000, failOn: "error", animated: false });
  let format: string | undefined;
  let shortest = 0;
  try {
    const metadata = await source.metadata();
    // AVIF arrives as "heif" too. HEIC proper needs a licensed decoder, so browsers convert it first.
    format = metadata.format === "heif" && metadata.compression !== "av1" ? "heic" : metadata.format;
    shortest = Math.min(metadata.width ?? 0, metadata.height ?? 0);
  } catch {
    throw new DomainError("photo_unreadable");
  }
  if (!format || !accepted.has(format)) throw new DomainError("photo_type");
  if (shortest < minimumSide) throw new DomainError("photo_dimensions");

  let upright: { data: Buffer; info: OutputInfo };
  try {
    upright = await source
      .rotate()
      .resize(imageSizes.l, imageSizes.l * 1.5, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#f7f3ed" })
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new DomainError("photo_unreadable");
  }
  const { width, height, channels } = upright.info;
  const pixels = () => sharp(upright.data, { raw: { width, height, channels } });

  const key = `${folder}/${crypto.randomUUID()}`;
  const store = mediaStore();
  await Promise.all(
    (Object.keys(imageSizes) as ImageSize[]).map(async (size) => {
      const bytes = await pixels()
        .resize({ width: imageSizes[size], withoutEnlargement: true })
        .webp({ quality: size === "l" ? 82 : 78 })
        .toBuffer();
      await store.put(`${key}/${size}.webp`, bytes);
    }),
  );

  return {
    key,
    width,
    height,
    veilData: await veilOf(pixels()),
    contentHash: sha256(upright.data),
    perceptualHash: await differenceHash(pixels()),
  };
}

/** Eight by ten pixels: a wash of colour to sit behind the veil. No one could be recognised in it. */
export async function veilOf(image: Sharp): Promise<string> {
  const bytes = await image.resize(8, 10, { fit: "cover" }).webp({ quality: 40 }).toBuffer();
  return `data:image/webp;base64,${bytes.toString("base64")}`;
}

/** dHash: compares neighbouring brightness, so it survives resizing, recompression and mild edits. */
export async function differenceHash(image: Sharp): Promise<string> {
  const grey = await image.greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const step = grey.info.channels;
  let bits = "";
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const left = grey.data[(y * 9 + x) * step]!;
      const right = grey.data[(y * 9 + x + 1) * step]!;
      bits += left < right ? "1" : "0";
    }
  }
  return bits;
}

export async function removeImage(key: string): Promise<void> {
  await mediaStore().remove((Object.keys(imageSizes) as ImageSize[]).map((size) => `${key}/${size}.webp`));
}

/** The requested size, or the nearest one that exists. */
export async function readImage(key: string, size: ImageSize): Promise<Buffer | null> {
  const store = mediaStore();
  for (const candidate of size === "s" ? (["s", "m"] as const) : size === "m" ? (["m", "s"] as const) : (["l", "m", "s"] as const)) {
    const bytes = await store.get(`${key}/${candidate}.webp`);
    if (bytes) return bytes;
  }
  return null;
}
