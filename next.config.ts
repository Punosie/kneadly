import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The end-to-end suite runs its own server with a separate build folder, so it can run alongside `pnpm dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Native / Node-only packages stay out of the bundle.
  serverExternalPackages: ["pino", "pino-pretty", "@node-rs/argon2", "pg", "qrcode", "pdfmake"],
  experimental: {
    serverActions: { bodySizeLimit: "4mb" }, // logo & product image uploads (2 MB max, validated server-side)
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Product photos on the sign-in rails are served a little sharper than the default 75.
  images: { qualities: [75, 85] },
  poweredByHeader: false,
  // No floating Next.js badge in development (keeps live demos and recordings clean).
  devIndicators: false,
};

export default nextConfig;
