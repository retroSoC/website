import { sitePolicy } from "./src/lib/site.ts";
import { createMDX } from "fumadocs-mdx/next";

export default createMDX()({
  agentRules: false,
  devIndicators: false,
  async headers() {
    const { production, origin } = sitePolicy();
    return production && origin
      ? []
      : [
          {
            source: "/:path*",
            headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
          },
        ];
  },
  async redirects() {
    return [{ source: "/", destination: "/en", permanent: false }];
  },
});
