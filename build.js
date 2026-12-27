import { build } from "esbuild";
import {
  mkdir,
  copyFile,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
await mkdir("dist", { recursive: true });
for (const file of await readdir("public"))
  if (!["app.js", "sw.js"].includes(file))
    await copyFile("public/" + file, "dist/" + file);
for (const [name, file] of Object.entries({
  "icons.js": "lucide/dist/umd/lucide.min.js",
  "inter.woff2":
    "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "display.woff2":
    "@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2",
}))
  await copyFile("node_modules/" + file, "dist/" + name);
await build({
  entryPoints: ["client/main.js"],
  outfile: "dist/app.js",
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
});
const hash = createHash("sha256");
for (const name of (await readdir("dist")).filter((n) => n !== "sw.js").sort())
  hash.update(await readFile("dist/" + name));
const sw = await readFile("public/sw.js", "utf8");
await writeFile(
  "dist/sw.js",
  sw.replace("__VERSION__", hash.update(sw).digest("hex").slice(0, 12)),
);
