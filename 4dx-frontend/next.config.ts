import type { NextConfig } from "next";

// Names this version, so devices know when to refresh what they keep for offline use.
// In the environment, so every process taking part in the build agrees on it.
process.env.NEXT_PUBLIC_BUILD ??= String(Date.now());

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD: process.env.NEXT_PUBLIC_BUILD },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }];
  },
};

export default nextConfig;
