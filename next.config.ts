import type { NextConfig } from "next";

const config: NextConfig = {
  ...(process.env.GITHUB_PAGES === "true"
    ? { output: "export" as const, trailingSlash: true }
    : {}),
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? "",
  reactStrictMode: true,
  devIndicators: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default config;
