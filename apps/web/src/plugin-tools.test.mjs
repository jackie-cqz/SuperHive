import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { checkPlugin, createPlugin } from "../plugin-tools.mjs";

it("scaffolds a standalone v2 plugin without overwriting existing work", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "hive-plugin-sdk-"));
  try {
    const dir = path.join(root, "my-notes");
    expect(await createPlugin(dir)).toMatchObject({ id: "my-notes", apiVersion: 2 });
    expect(await readFile(path.join(dir, "sdk.js"), "utf8")).toContain("createPluginClient");
    const script = path.join(dir, "panel.js");
    const custom = "throw Error('the checker must not run plugin scripts')";
    await writeFile(script, custom);
    await expect(createPlugin(dir)).rejects.toMatchObject({ code: "EEXIST" });
    expect(await readFile(script, "utf8")).toEqual(custom);
    expect((await checkPlugin(dir)).id).toBe("my-notes");
    const manifest = path.join(dir, "superhive-plugin.json");
    const json = JSON.parse(await readFile(manifest, "utf8"));
    await writeFile(manifest, JSON.stringify({ ...json, id: "different" }));
    await expect(checkPlugin(dir)).rejects.toThrow("Folder name");
    await writeFile(manifest, JSON.stringify({ ...json, engines: { superhive: ">=999.0.0" } }));
    await expect(checkPlugin(dir)).rejects.toThrow("Incompatible");
    await writeFile(manifest, JSON.stringify(json));
    await rm(path.join(dir, "panel.html"));
    await expect(checkPlugin(dir)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
it("validates the original example as v1", async () => {
  expect(
    await checkPlugin(path.resolve(import.meta.dirname, "../../../examples/plugins/dice")),
  ).toMatchObject({ apiVersion: 1, id: "dice" });
});

it("builds the sandbox panel for a clean development server without a main web build", async () => {
  const { createServer } = await import("vite");
  const { bundledTestingPlugin } = await import("../testing-plugin-build");
  const root = await mkdtemp(path.join(tmpdir(), "hive-panel-build-"));
  try {
    const server = await createServer({
      configFile: false,
      mode: "development",
      root,
      publicDir: false,
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
      plugins: [bundledTestingPlugin()],
    });
    try {
      const dir = path.join(root, "dist/bundled-plugins/testing");
      expect(await checkPlugin(dir)).toMatchObject({ id: "testing", apiVersion: 2 });
      for (const filename of ["panel.html", "panel.css", "panel.js"])
        expect((await readFile(path.join(dir, filename))).length).toBeGreaterThan(100);
    } finally {
      await server.close();
    }
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
