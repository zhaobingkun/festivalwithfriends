import type { NextConfig } from "next";

export default {
  poweredByHeader: false,
  images: { unoptimized: true },
  experimental: { inlineCss: true },
} satisfies NextConfig;
