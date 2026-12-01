import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/@fontsource/tajawal/files/tajawal-*-normal.woff2", "./src/lib/pdf/assets/**"],
    "/admin/**": ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/@fontsource/tajawal/files/tajawal-*-normal.woff2", "./src/lib/pdf/assets/**"],
  },
};

export default nextConfig;
