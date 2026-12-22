import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: ["exceljs"],
  // Las pantallas /embed solo se pueden mostrar dentro de Fortia Chats
  headers: async () => [{
    source: "/embed/:path*",
    headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors https://136-116-228-125.sslip.io" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: "private, no-store" },
    ],
  }],
};

export default nextConfig;
