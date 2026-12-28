import { copyFile } from "node:fs/promises";

import { build } from "vite";

const outDir = "dist/iina-lingualeo";

async function bundle(entry: string, name: string, output: string) {
  await build({
    configFile: false,
    publicDir: false,
    resolve: { tsconfigPaths: true },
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
        cssFileName: name
      }
    }
  });
}

await bundle("src/main/index.ts", "main", outDir);
await Promise.all([
  bundle("src/overlay/index.tsx", "overlay", `${outDir}/overlay`),
  bundle("src/login/index.ts", "login", `${outDir}/login`),
  bundle("src/preferences/index.ts", "preferences", `${outDir}/preferences`)
]);
await Promise.all([
  copyFile("Info.json", `${outDir}/Info.json`),
  copyFile("LICENSE", `${outDir}/LICENSE`),
  // React, React DOM and Scheduler ship the same MIT notice.
  copyFile("node_modules/react/LICENSE", `${outDir}/LICENSE-React.txt`),
  copyFile("src/preferences/index.html", `${outDir}/preferences.html`),
  copyFile("src/overlay/index.html", `${outDir}/overlay/index.html`),
  copyFile("src/login/index.html", `${outDir}/login/index.html`)
]);
