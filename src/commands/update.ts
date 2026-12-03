import { chmodSync, writeFileSync, copyFileSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { VERSION } from "../version.ts";

export async function updateCommand(): Promise<void> {
  console.log(`Current version: v${VERSION}`);

  // Run from source (git clone): a release download would replace the symlink with an older binary.
  if (/^(bun|node)$/.test(basename(process.execPath))) {
    console.log(`Running from source. Update with: git -C "${fileURLToPath(new URL("../..", import.meta.url))}" pull --ff-only`);
    return;
  }

  console.log("Checking for updates from GitHub releases (MIt9/slop-to-post)...");

  const url = "https://github.com/MIt9/slop-to-post/releases/latest/download/slop-to-post-macos";

  try {
    const res = await fetch(url, {
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }

    const arrayBuffer = await res.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const tempPath = join(tmpdir(), `slop-to-post-update-${Date.now()}`);
    writeFileSync(tempPath, bytes);
    chmodSync(tempPath, 0o755);

    const targetPath = process.execPath;

    try {
      unlinkSync(targetPath);
    } catch {}

    copyFileSync(tempPath, targetPath);
    chmodSync(targetPath, 0o755);
    try {
      unlinkSync(tempPath);
    } catch {}

    console.log(`✅ Successfully updated slop-to-post at ${targetPath}`);
  } catch (err) {
    console.error(`❌ Update failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
