/**
 * `npm run harborline [-- --clean] [robot options]`: starts the three Harborline environments, runs the robot
 * against them and shuts them down. `--clean` serves the build with no planted defects. The robot is a separate process: it only sees them over HTTP.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { behaviourFor, withChanges } from "../demo-app/src/releases/index.js";
import { ENVIRONMENTS, type Environment } from "../demo-app/src/versions.js";
import { createApp } from "../demo-app/src/web/server.js";

const args = process.argv.slice(2);
const clean = args.includes("--clean");
const servers = (Object.keys(ENVIRONMENTS) as Environment[]).map((env) =>
  createApp(env, clean ? withChanges([]) : behaviourFor(env)).listen(ENVIRONMENTS[env].port, "127.0.0.1"),
);

try {
  // A port already taken rejects here, so the robot never tests whatever else is listening there.
  await Promise.all(servers.map((server) => once(server, "listening")));
  const robot = spawn(process.execPath, ["--import", "tsx", "src/harborline/run.ts", ...args.filter((a) => a !== "--clean")], { stdio: "inherit" });
  const [code] = await once(robot, "exit");
  process.exitCode = code ?? 2;
} finally {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
}
