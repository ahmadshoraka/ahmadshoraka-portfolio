import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { readAddresses, requestOrigin } from "./auth-config";

/** The same for every visitor: prerendered, and filled from the browser's own storage. */
export const OFFLINE_PAGES = [
  "/",
  "/today",
  "/log",
  "/chat",
  "/settings",
  "/profile",
  "/onboarding",
  "/offline",
];

/**
 * Only the app's current address may open offline. A worker on an address the app has
 * left would keep showing the old copy there, so visitors get one that removes itself.
 */
export function worksOffline(
  headers: Pick<Headers, "get">,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.NODE_ENV !== "production" || env.VOROOD_OFFLINE === "off") return false;
  return readAddresses(env)?.current === requestOrigin(headers);
}

async function listFiles(): Promise<string[]> {
  const root = path.join(process.cwd(), ".next/static");
  const folders = await Promise.all(
    ["chunks", "media"].map(async (folder) => {
      const entries = await readdir(/* turbopackIgnore: true */ path.join(root, folder), {
        recursive: true,
        withFileTypes: true,
      });
      return entries
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)));
    }),
  );
  return folders.flat().sort().map((file) => `/_next/static/${file.split(path.sep).join("/")}`);
}

function readWorker(name: string): Promise<string> {
  const file = path.join(process.cwd(), "src/worker", name);
  return readFile(/* turbopackIgnore: true */ file, "utf8");
}

export async function buildWorker(offline: boolean): Promise<string> {
  if (!offline) return readWorker("off.js");
  const build = {
    version: process.env.VOROOD_BUILD,
    pages: OFFLINE_PAGES,
    files: await listFiles(),
  };
  return `const BUILD = ${JSON.stringify(build)};\n${await readWorker("offline.js")}`;
}
