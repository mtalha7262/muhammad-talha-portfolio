/* ==========================================================================
   upload-assets-to-blob.mjs — one-time migration helper.

   Uploads the media that used to live in the repository (assets/, images/)
   to Vercel Blob, keeping the same paths so the URLs stay predictable
   (https://<store>.public.blob.vercel-storage.com/assets/p1/… ).

   Afterwards the folders can be deleted — they are git-ignored anyway.

   Usage:
     BLOB_READ_WRITE_TOKEN=vercel_blob_rw_… node scripts/upload-assets-to-blob.mjs
     node scripts/upload-assets-to-blob.mjs --dry-run     # list what would upload
     node scripts/upload-assets-to-blob.mjs --print-urls  # also print the URLs
   ========================================================================== */

import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const TOKEN = (process.env.BLOB_READ_WRITE_TOKEN || "").trim();
const DRY_RUN = process.argv.includes("--dry-run");
const PRINT_URLS = process.argv.includes("--print-urls");

const MEDIA_DIRS = ["assets", "images"];

const CONTENT_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm"
};

async function walk(dir, base = dir) {
  const out = [];
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else if (entry.isFile()) out.push(path.relative(ROOT, full).split(path.sep).join("/"));
  }
  return out;
}

async function main() {
  if (!TOKEN && !DRY_RUN) {
    console.error("Missing BLOB_READ_WRITE_TOKEN.\n");
    console.error("Create a read-write token in your Vercel Blob store (Store settings → Tokens),\n");
    console.error("then run:  set BLOB_READ_WRITE_TOKEN=vercel_blob_rw_…");
    console.error("Use --dry-run to preview without uploading.");
    process.exitCode = 1;
    return;
  }

  const files = [];
  for (const dir of MEDIA_DIRS) files.push(...(await walk(path.join(ROOT, dir))));
  if (!files.length) {
    console.log("Nothing to upload — assets/ and images/ are empty or missing.");
    return;
  }

  console.log(`${files.length} file(s) found:\n`);
  for (const file of files) {
    const size = (await fs.stat(path.join(ROOT, file))).size;
    console.log(`  ${file}  ${(size / 1024 / 1024).toFixed(2)} MB`);
  }
  console.log("");

  if (DRY_RUN) {
    console.log("--dry-run: nothing was uploaded.");
    return;
  }

  const { put } = await import("@vercel/blob");

  for (const file of files) {
    const buffer = await fs.readFile(path.join(ROOT, file));
    const contentType = CONTENT_TYPES[path.extname(file).toLowerCase()];
    const result = await put(file, buffer, {
      access: "public",
      addRandomSuffix: false,
      contentType,
      token: TOKEN
    });
    console.log(`uploaded  ${file}\n       -> ${result.url}`);
    if (PRINT_URLS) console.log(`       ${result.url}`);
  }

  console.log("\nDone. Next steps:");
  console.log("1. Copy the URLs above into the admin dashboard at /admin-m");
  console.log("   (Profile → photo + Résumé PDF, Projects → thumbnail/video/PDF,");
  console.log("    Lab projects → image).");
  console.log("2. Press “Save changes”.");
  console.log("3. You can now delete the local assets/ and images/ folders —");
  console.log("   they are git-ignored and the site no longer references them.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
