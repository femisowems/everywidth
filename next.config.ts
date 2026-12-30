import type { NextConfig } from "next";

/**
 * Everywidth is workspace-only: the root route is the client canvas.
 * Server routes are the hybrid-router APIs (/api/embed-check,
 * /api/screenshot, /api/proxy — store nothing) plus optional account
 * routes (/api/auth, /api/account, /api/sync) that stay 501 until
 * Google + Neon env vars are configured. The Google avatar host is
 * the one external image origin, for signed-in account UI only.
 *
 * Security headers are set here so they ship with every deployment.
 * `frame-src https: http:` is deliberate — previewing arbitrary sites in
 * iframes is the product. Scripts, however, are restricted to self.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://lh3.googleusercontent.com",
              "font-src 'self'",
              "connect-src 'self'",
              "frame-src https: http:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), display-capture=(self)",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
