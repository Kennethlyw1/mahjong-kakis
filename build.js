import { build } from "esbuild";
import { mkdirSync, cpSync, writeFileSync, readFileSync } from "node:fs";
import { initialTable } from "./src/initial-table.js";
mkdirSync("dist", { recursive: true });
cpSync("public", "dist", { recursive: true });
await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2021",
  outfile: "dist/app.js",
});
mkdirSync("dist/.openai", { recursive: true });
cpSync(".openai/hosting.json", "dist/.openai/hosting.json");
writeFileSync(
  "dist/index.html",
  initialTable(readFileSync("public/index.html", "utf8")),
);
console.log("Built Mahjong Kakis.");
