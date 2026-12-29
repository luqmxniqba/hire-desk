import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/server/env";

/**
 * Private object storage. Nothing here has a public address: every read goes through a route that
 * has already decided the viewer may see it.
 */
export interface MediaStore {
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(keys: string[]): Promise<void>;
}

const bucket = "member-media";
const safeKey = /^[a-z0-9][a-z0-9/_-]*\.webp$/;

function localPath(key: string): string {
  if (!safeKey.test(key) || key.includes("..")) throw new Error("Unsafe storage key");
  // Portraits of the fictional members ship with the repository and are read-only.
  return key.startsWith("demo/")
    ? path.join(/* turbopackIgnore: true */ process.cwd(), key)
    : path.join(env().dataDir, "media", key);
}

const localStore: MediaStore = {
  async put(key, bytes) {
    const file = localPath(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes, { mode: 0o600 });
  },
  async get(key) {
    return readFile(localPath(key)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  },
  async remove(keys) {
    await Promise.all(keys.filter((key) => !key.startsWith("demo/")).map((key) => rm(localPath(key), { force: true })));
  },
};

const supabaseStore: MediaStore = {
  async put(key, bytes) {
    const { supabaseAdmin } = await import("@/server/auth/supabase-client");
    const { error } = await supabaseAdmin()
      .storage.from(bucket)
      .upload(key, bytes, { contentType: "image/webp", upsert: false });
    if (error) throw error;
  },
  async get(key) {
    const { supabaseAdmin } = await import("@/server/auth/supabase-client");
    const { data } = await supabaseAdmin().storage.from(bucket).download(key);
    return data ? Buffer.from(await data.arrayBuffer()) : null;
  },
  async remove(keys) {
    if (keys.length === 0) return;
    const { supabaseAdmin } = await import("@/server/auth/supabase-client");
    const { error } = await supabaseAdmin().storage.from(bucket).remove(keys);
    if (error) throw error;
  },
};

export const mediaStore = (): MediaStore => (env().supabase ? supabaseStore : localStore);
