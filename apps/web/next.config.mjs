import path from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  devIndicators: false,
  transpilePackages: ["@nabdew/shared"],
  serverExternalPackages: [
    "better-auth",
    "@prisma/client",
    "@prisma/adapter-pg",
    "@better-auth/prisma-adapter",
    "nodemailer",
    "pg"
  ],
  experimental: {
    serverActions: { bodySizeLimit: "4mb" }
  },
  webpack(config) {
    // The generated Prisma client is TypeScript that imports with `.js`
    // specifiers, as Node ESM expects. Teach webpack to look for the `.ts`
    // source first so the same generated files serve both apps.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"]
    };
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" }
        ]
      }
    ];
  },
  async rewrites() {
    const backend = process.env.BACKEND_URL || "http://localhost:3001";
    return [{ source: "/api/v1/:path*", destination: `${backend}/api/v1/:path*` }];
  }
};

export default nextConfig;
