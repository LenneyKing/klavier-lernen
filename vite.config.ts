import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

function commit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "lokal";
  }
}

/** Legt sw.js an: eine Liste aller Dateien, die der Browser für den Betrieb ohne Internet speichern soll. */
function offline(): Plugin {
  return {
    name: "offline",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const hash = createHash("sha256");
      const files = Object.values(bundle).sort((a, b) => a.fileName.localeCompare(b.fileName));
      for (const file of files) hash.update(file.fileName).update(file.type === "chunk" ? file.code : file.source);
      const source = readFileSync("src/offline/serviceWorker.js", "utf8")
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify(["./", ...files.map((file) => file.fileName).filter((name) => name !== "index.html")]));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  base: "./", // Die Seite liegt auf GitHub Pages in einem Unterordner.
  define: { __APP_VERSION__: JSON.stringify(`${version} (${commit()})`) },
  plugins: [offline()],
  test: { include: ["tests/**/*.test.ts"] },
});
