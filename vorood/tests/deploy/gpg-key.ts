import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** A throwaway key pair. The private half stays in `home`, away from the server's files. */
export function createGpgKey(dir: string) {
  const home = path.join(dir, "gpg");
  const publicKey = path.join(dir, "backup-key.asc");
  fs.mkdirSync(home, { mode: 0o700 });
  const gpg = (...args: string[]) =>
    execFileSync("gpg", ["--homedir", home, "--batch", "--quiet", ...args], { stdio: "pipe" });
  gpg("--passphrase", "", "--quick-generate-key", "vorood-test", "future-default", "default", "1d");
  fs.writeFileSync(publicKey, gpg("--armor", "--export", "vorood-test"));
  return {
    home,
    publicKey,
    stop: () => execFileSync("gpgconf", ["--homedir", home, "--kill", "all"]),
  };
}
