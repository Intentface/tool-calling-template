import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ship the skill files with the API route when deployed (they are read
  // from disk at runtime, see lib/skills.ts)
  outputFileTracingIncludes: {
    "/api/chat": ["./skills/**/*"],
  },
};

export default nextConfig;
