import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel manages its own build output and ignores standalone output; keep
  // standalone for the Docker image and local production runs. Vercel sets
  // VERCEL=1 during builds.
  output: process.env.VERCEL ? undefined : "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // Local Playwright runs the dev server on 127.0.0.1; Next.js treats that as a
  // cross-origin dev request unless listed here. Development only.
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // Per-request nonce CSP for rendered pages is set in src/proxy.ts, which
        // Next.js requires for dynamic nonce propagation. API responses use this
        // static policy because they never render scripts or styles.
        source: "/api/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
