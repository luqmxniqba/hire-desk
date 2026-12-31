/**
 * Turns a folder of images into the sizes the demonstration serves, and writes the manifest its
 * sample data reads. People are named <person>.png and <person>_2.png; scenes are <scene>.png.
 *
 *   npm run demo:images -- <folder> people
 *   npm run demo:images -- <folder> scenes
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { sha256 } from "../src/server/crypto";
import { differenceHash, imageSizes, veilOf } from "../src/server/media/process";

async function convert(input: Buffer, folder: string) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixels = () => sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
  await mkdir(folder, { recursive: true });
  for (const size of ["s", "m"] as const) {
    const image = pixels().resize({ width: imageSizes[size], withoutEnlargement: true });
    await writeFile(path.join(folder, `${size}.webp`), await image.webp({ quality: size === "m" ? 82 : 78 }).toBuffer());
  }
  return {
    width: info.width,
    height: info.height,
    veil: await veilOf(pixels()),
    contentHash: sha256(data),
    perceptualHash: await differenceHash(pixels()),
  };
}

async function main() {
  const [source, kind] = process.argv.slice(2);
  if (!source || (kind !== "people" && kind !== "scenes")) {
    throw new Error("Usage: npm run demo:images -- <folder> people|scenes");
  }
  const target = path.join("demo", kind);
  const manifest: Record<string, object> = {};
  const files = (await readdir(source)).filter((name) => /^[a-z]+(_\d)?\.(png|jpg|webp)$/.test(name)).sort();
  for (const file of files) {
    const [, name = "", index = "1"] = /^([a-z]+)(?:_(\d))?\./.exec(file) ?? [];
    const key = kind === "people" ? `${name}/${index}` : name;
    const input = await readFile(path.join(source, file));
    manifest[key] = await convert(input, path.join(target, key));
    if (key === "daniel/1") {
      // One fictional account uses a lightly altered copy of another's portrait, so the
      // duplicate-photograph check has something real to find.
      const copy = await sharp(input).resize({ width: 700 }).modulate({ brightness: 1.04 }).jpeg({ quality: 70 }).toBuffer();
      manifest["marcus/1"] = await convert(copy, path.join(target, "marcus", "1"));
    }
  }
  await writeFile(path.join(target, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${files.length} images`);
}

void main();
