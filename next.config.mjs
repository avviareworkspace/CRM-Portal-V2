// Plain JavaScript on purpose: Hostinger's build wraps the Next.js config and imports it under a
// generated name without an extension, which fails for next.config.ts.

/** @type {import("next").NextConfig} */
const nextConfig = {
  trailingSlash: true,
  poweredByHeader: false,
  serverExternalPackages: ["@prisma/adapter-mariadb", "mariadb", "pino", "pino-pretty", "exceljs", "nodemailer", "ioredis"],
  experimental: {
    serverActions: { bodySizeLimit: "32mb" },
    // Shared hosts (Hostinger) often hit thread/process limits during parallel builds.
    cpus: 1,
    // Do not reuse client router cache for dynamic CRM pages (was replaying logged-out redirects).
    staleTimes: { dynamic: 0, static: 30 },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
      // Portal HTML must never be shared across users by a CDN (proxy.ts also sets this).
      {
        source: "/admin/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" }],
      },
      {
        source: "/counsellor/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" }],
      },
      {
        source: "/leads/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" }],
      },
      {
        source: "/businesses/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" }],
      },
      {
        source: "/integrations/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
