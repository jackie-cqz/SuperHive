import { copyFile } from "node:fs/promises";
import path from "node:path";
import { build, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// A sandboxed panel cannot load same-origin modules. Build its classic script separately,
// including in dev where the main app is never written to disk.
export function bundledTestingPlugin(): Plugin {
  const source = path.resolve(import.meta.dirname, "../../examples/plugins/testing");
  const protocol = path.resolve(import.meta.dirname, "../../packages/protocol/src");
  const files = ["panel.html", "superhive-plugin.json"];
  const entry = path.resolve(import.meta.dirname, "src/testing-entry.tsx");
  const watched = new Set([
    ...files.map((file) => path.join(source, file)),
    entry,
    path.resolve(import.meta.dirname, "src/testing-plugin.tsx"),
    path.resolve(import.meta.dirname, "src/styles/testing-plugin.css"),
    path.join(protocol, "plugin-sdk.ts"),
  ]);
  let outDir: string;
  let buildQueue = Promise.resolve();
  async function bundle() {
    await build({
      root: import.meta.dirname,
      configFile: false,
      plugins: [react()],
      publicDir: false,
      logLevel: "warn",
      // Dev Vite and the first protocol compilation start concurrently.
      resolve: { alias: { "@superhive/protocol": path.join(protocol, "index.ts") } },
      // The standalone panel embeds production React even under the Vite dev server.
      oxc: { jsx: { development: false } },
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
      build: {
        outDir,
        emptyOutDir: true,
        lib: {
          entry,
          name: "TestingPanel",
          formats: ["iife"],
          fileName: () => "panel.js",
          cssFileName: "panel",
        },
      },
    });
    for (const file of files) await copyFile(path.join(source, file), path.join(outDir, file));
  }
  return {
    name: "hive-testing-panel",
    apply: (_, env) => env.command === "build" || env.mode === "development",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir, "bundled-plugins/testing");
    },
    async configureServer(server) {
      server.watcher.add(Array.from(watched));
      await bundle();
    },
    async handleHotUpdate({ file }) {
      if (watched.has(path.normalize(file))) {
        buildQueue = buildQueue.then(bundle, bundle);
        await buildQueue;
      }
    },
    async writeBundle() {
      await bundle();
    },
  };
}
