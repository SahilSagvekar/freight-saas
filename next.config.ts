import type { NextConfig } from "next";

const baseHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Camera is for scanning tickets at the dock; everything else is off.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self)" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Headless Chrome for PDF downloads: loaded from node_modules at runtime, never bundled.
  serverExternalPackages: ["playwright-core", "exceljs"],
  // Pull only the icons / helpers a page uses instead of whole packages: smaller JS to download and parse.
  experimental: {
    optimizePackageImports: ["lucide-react", "date-fns"],
    // Rate sheets (Excel, PDF) are uploaded through a server action; the default 1 MB is too small for them.
    serverActions: { bodySizeLimit: "9mb" },
  },
  async headers() {
    return [
      // Everything is blocked from being framed, except the inquiry form and price calculator: operators embed those on their own websites.
      { source: "/((?!inquire/|calculate/).*)", headers: [...baseHeaders, { key: "X-Frame-Options", value: "DENY" }] },
      { source: "/inquire/:path*", headers: [...baseHeaders, { key: "Content-Security-Policy", value: "frame-ancestors *" }] },
      { source: "/calculate/:path*", headers: [...baseHeaders, { key: "Content-Security-Policy", value: "frame-ancestors *" }] },
    ];
  },
};

export default nextConfig;
