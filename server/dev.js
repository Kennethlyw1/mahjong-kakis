import http from "node:http";
import { assets } from "./files.js";
import { build } from "esbuild";
const js = (
  await build({
    entryPoints: ["src/app.js"],
    bundle: true,
    write: false,
    format: "esm",
  })
).outputFiles[0].contents;
const files = assets(js);
const portIdx = process.argv.indexOf("--port"),
  port =
    portIdx >= 0
      ? Number(process.argv[portIdx + 1])
      : Number(process.env.PORT || 3000);
http
  .createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname,
      file = files[path];
    if (!file) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": file.type,
      "Cache-Control": "no-store",
    });
    res.end(file.data);
  })
  .listen(port, "0.0.0.0", () =>
    console.log("Mahjong Kakis ready on port " + port),
  );
