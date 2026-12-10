import { initialTable } from "../src/initial-table.js";
import { readdirSync, readFileSync } from "node:fs";
const mime = {
  html: "text/html; charset=utf-8",
  css: "text/css",
  svg: "image/svg+xml",
  webp: "image/webp",
  png: "image/png",
  woff: "font/woff",
  mp3: "audio/mpeg",
  js: "text/javascript",
  json: "application/json",
};
export function assets(js) {
  const files = { "/app.js": { type: mime.js, data: js } };
  for (const name of readdirSync("public", {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!name.isFile()) continue;
    const path = (name.parentPath + "/" + name.name).replace(/^public/, "");
    files[path] = {
      type: mime[name.name.split(".").pop()] || "application/octet-stream",
      data: readFileSync("public" + path),
    };
  }
  files["/index.html"].data = Buffer.from(
    initialTable(files["/index.html"].data.toString()),
  );
  files["/"] = files["/index.html"];
  return files;
}
