import { runtime } from "../src/runtime.js";
const { server } = await runtime("gateway");
// Some adapters expose the destination URL while others preserve the source.
server.prependListener("request", (req) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/krikbuzz" && url.searchParams.has("route")) {
    const path = url.searchParams.get("route");
    url.searchParams.delete("route");
    if (/^[a-z0-9/-]+$/i.test(path)) req.url = "/api/" + path + url.search;
  }
});
export default server;
