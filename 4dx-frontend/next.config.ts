import type { NextConfig } from "next";

// Names this version, so devices know when to refresh what they keep for offline use.
// In the environment, so every process taking part in the build agrees on it.
process.env.NEXT_PUBLIC_BUILD ??= String(Date.now());

// Security headers (Nessus scan, 28 Sep 2026), carried over from the first 4DX site.
// script-src keeps 'unsafe-inline' because prerendered pages carry inline bootstrap scripts and
// can't take a nonce per request. Everything else, the lesson films included, comes from this site.
const isDev = process.env.NODE_ENV === "development";
const siteOrigin = (process.env.NEXTAUTH_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, "");
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "media-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Tells the app that an answer really came from 4DX, not from a "waking up" page put in front of it.
  { key: "X-4DX", value: "1" },
  // Only this site may read its own answers.
  { key: "Access-Control-Allow-Origin", value: siteOrigin },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pages hold nobody's data (the app asks for that itself), so once a page has been fetched, going back to it needn't wait for the server.
  experimental: { staleTimes: { dynamic: 3600, static: 3600 } },
  env: { NEXT_PUBLIC_BUILD: process.env.NEXT_PUBLIC_BUILD },
  // Admins add people themselves, so there's no signing up.
  async redirects() {
    return [{ source: "/signup", destination: "/login", permanent: false }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
