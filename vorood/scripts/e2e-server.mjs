import { spawn } from "node:child_process";
import path from "node:path";

const SETTINGS = [
  "VOROOD_AUTH",
  "APP_ORIGIN",
  "OLD_ORIGINS",
  "VOROOD_OFFLINE",
  "DATABASE_URL",
  "VOROOD_INVITE_CODE",
];

/**
 * Starts the production build with exactly these account settings.
 * @param {number} port
 * @param {Record<string, string>} settings
 * @param {string} [folder] another built copy of the app
 */
export async function startServer(port, settings, folder = process.cwd()) {
  const occupied = await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false);
  if (occupied) throw new Error(`Port ${port} is in use, probably by an earlier test run.`);
  const env = { ...process.env, ...settings };
  // Empty rather than missing, so a developer's .env.local cannot fill them in.
  for (const key of SETTINGS) if (!(key in settings)) env[key] = "";
  const server = spawn(
    process.execPath,
    [path.resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)],
    { env, cwd: folder, stdio: "ignore" },
  );
  const stop = async () => {
    if (server.exitCode !== null) return;
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  };
  for (let attempt = 0; ; attempt++) {
    try {
      await fetch(`http://127.0.0.1:${port}/api/health`);
      return { stop };
    } catch (error) {
      if (attempt > 60) {
        await stop();
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}
