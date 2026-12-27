import type { NextConfig } from "next";
import path from "path";

// Set once: the processes that `next build` starts inherit it.
const build = (process.env.VOROOD_BUILD ??= Date.now().toString(36));

const nextConfig: NextConfig = {
  generateBuildId: () => build,
  // Lets a page and the service worker tell whether they are the same version.
  env: { VOROOD_BUILD: build },
  // Keep Turbopack rooted on this app when nested inside the portfolio monorepo.
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
