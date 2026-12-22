import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

function revision() {
  if (process.env.VERCEL_GIT_COMMIT_SHA)
    return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    return (
      git("rev-parse", "HEAD") +
      (git("status", "--porcelain", "--", "src", "next.config.ts")
        ? "-dirty"
        : "")
    );
  } catch {
    return "unknown";
  }
}
const bankHash = (name: string) =>
  createHash("sha256")
    .update(
      readFileSync("src/experiments/matching/robot/" + name + "-bank.json"),
    )
    .digest("hex");

const config: NextConfig = {
  env: {
    NEXT_PUBLIC_KOJIMA_REVISION: revision(),
    NEXT_PUBLIC_KOJIMA_CORE: bankHash("threshold"),
    NEXT_PUBLIC_KOJIMA_KP: bankHash("regularity"),
    NEXT_PUBLIC_KOJIMA_AKL: bankHash("akl"),
  },
  // Separate build output for a second, local verification server.
  distDir: process.env.LOCAL_NEXT_DIST_DIR || ".next",
  // Allow the numeric loopback URL when `next dev` starts with localhost.
  allowedDevOrigins: ["127.0.0.1"],
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  outputFileTracingIncludes: {
    // Next.js 16.3 omits this startup dependency from per-route traces.
    "/*": ["./node_modules/next/dist/lib/framework/boundary-constants.js"],
  },
  outputFileTracingExcludes: {
    "/*": [
      "./.data/**/*",
      "./work/**/*",
      "./test-results/**/*",
      "./playwright-report/**/*",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        // Teachers can embed the demo in the same-origin size preview.
        // Authenticated room and teacher pages retain the DENY rule above.
        source: "/demo",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      {
        source: "/emh/demo",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};
export default config;
