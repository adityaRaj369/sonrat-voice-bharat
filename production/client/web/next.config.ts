import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@sonrat/shared"],
  reactStrictMode: true,
  devIndicators: false,
};

export default nextConfig;
