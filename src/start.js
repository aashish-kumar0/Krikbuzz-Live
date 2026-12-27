import { runtime } from "./runtime.js";
import { config } from "./config.js";
import { report } from "./metrics.js";
export async function start() {
  const app = await runtime();
  if (config.ROLE !== "worker")
    app.server.listen(config.PORT, () =>
      console.log("Krikbuzz Live on", app.server.address().port),
    );
  app.server.on("error", (e) => {
    if (e.code === "EADDRINUSE")
      console.error(
        "Port " +
          config.PORT +
          " is already in use. Stop the other server before restarting Krikbuzz Live.",
      );
    else report(e);
    process.exit(1);
  });
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      setTimeout(() => process.exit(1), 10000).unref();
      await app.close();
      process.exit(0);
    });
}
