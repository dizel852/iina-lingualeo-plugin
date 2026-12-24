import { copyFile } from "node:fs/promises";
import { build } from "vite";

const outDir = "dist/iina-lingualeo";

async function bundle(entry: string, name: string, output: string) {
  await build({
    configFile: false,
    publicDir: false,
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      target: "safari16.4",
      outDir: output,
      emptyOutDir: true,
      lib: {
        entry,
        name,
        formats: ["iife"],
        fileName: () => `${name}.js`,
        cssFileName: name,
      },
    },
  });
}

await bundle("src/main/index.ts", "main", outDir);
await Promise.all([
  bundle("src/overlay/index.tsx", "overlay", `${outDir}/overlay`),
  bundle("src/login/index.ts", "login", `${outDir}/login`),
]);
await Promise.all([
  copyFile("Info.json", `${outDir}/Info.json`),
  copyFile("src/preferences/index.html", `${outDir}/preferences.html`),
  copyFile("src/overlay/index.html", `${outDir}/overlay/index.html`),
  copyFile("src/login/index.html", `${outDir}/login/index.html`),
]);
