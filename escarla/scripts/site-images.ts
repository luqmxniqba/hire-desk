/**
 * Prepares the public site's photography.
 *
 *   npm run site:images -- <folder>
 *
 * Every picture in the folder becomes public/images/<name>.webp, and its size and a tiny blurred
 * placeholder go into src/components/site/artwork.json. Replacing the illustrations with commissioned
 * photographs before launch means running this once on the new folder, with the same file names.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

type Artwork = Record<string, { width: number; height: number; blur: string }>;

const target = path.join(process.cwd(), "public/images");
const manifestFile = path.join(process.cwd(), "src/components/site/artwork.json");

async function main() {
  const source = process.argv[2];
  if (!source) throw new Error("Usage: npm run site:images -- <folder>");
  await mkdir(target, { recursive: true });
  const existing = await readFile(manifestFile, "utf8").catch(() => "{}");
  const artwork = JSON.parse(existing) as Artwork;

  for (const file of (await readdir(source)).filter((name) => /\.(png|jpe?g|webp|tiff?)$/i.test(name))) {
    const name = path.parse(file).name;
    const image = sharp(path.join(source, file)).rotate();
    const { data, info } = await image
      .clone()
      .resize({ width: 2560, height: 2560, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88, effort: 5 })
      .toBuffer({ resolveWithObject: true });
    await writeFile(path.join(target, `${name}.webp`), data);
    const tiny = await image.clone().resize(16, 16, { fit: "inside" }).webp({ quality: 40 }).toBuffer();
    artwork[name] = { width: info.width, height: info.height, blur: `data:image/webp;base64,${tiny.toString("base64")}` };
    console.warn(`${name}: ${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB`);
  }

  const sorted = Object.fromEntries(Object.entries(artwork).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(manifestFile, `${JSON.stringify(sorted, null, 2)}\n`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
