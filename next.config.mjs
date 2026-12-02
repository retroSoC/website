import { indexableOrigin } from "./src/lib/site.ts";

export default {
  agentRules: false,
  devIndicators: false,
  async headers() {
    if (indexableOrigin()) return [];
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  async redirects() {
    return [{ source: "/", destination: "/en", permanent: false }];
  },
};
