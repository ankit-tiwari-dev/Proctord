// Starts the dashboard backend: node backend/server.ts [--project <path>]... (PROCTORD_HOST, PROCTORD_PORT).
import { resolve } from "node:path";
import { ProctordBackendServer } from "./src/app.ts";
import { parseListenAddress } from "./src/config/server-config.ts";

const named = process.argv.flatMap((arg, i) =>
  arg === "--project" && process.argv[i + 1] ? [process.argv[i + 1]] : [],
);
const projectPaths = (named.length ? named : [process.env.PROCTORD_PROJECT ?? "."]).map((p) => resolve(p));
const listen = parseListenAddress(process.env);
if ("error" in listen) {
  console.error(`Proctord Backend did not start: ${listen.error}`);
  process.exitCode = 1;
} else {
  const server = new ProctordBackendServer({ host: listen.host, port: listen.port, projectPaths });
  server
    .start()
    .then(({ port }) => {
      // On 0.0.0.0 or :: the address to open is still this machine's: the Host check accepts nothing else.
      const shown = listen.host === "::1" ? "[::1]" : "127.0.0.1";
      console.log(`Proctord Backend running at http://${shown}:${port}`);
      if (!listen.loopback) {
        console.log(
          `Listening on every address (${listen.host}) for a container. Publish the port to 127.0.0.1 only, ` +
            `for example -p 127.0.0.1:${port}:${port}; anything else puts the audit log on the network.`,
        );
      }
      for (const project of server.getProjects().all()) {
        console.log(
          `Reading the audit log of ${project.projectPath} (${project.reader.databasePath}) as "${project.id}"`,
        );
      }
      console.log(`WebSocket event stream ready at ws://${shown}:${port}/ws/events`);
    })
    .catch((err: unknown) => {
      console.error(`Proctord Backend failed to start: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 1;
    });
}
