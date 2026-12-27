import { existsSync } from "node:fs";
import { start } from "./src/start.js";
if (!existsSync("dist/app.js") && process.env.ROLE !== "worker")
  await import("./build.js");
await start();
