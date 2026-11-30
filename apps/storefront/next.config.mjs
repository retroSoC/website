import { createMDX } from "fumadocs-mdx/next";

export default createMDX()({
  agentRules: false,
  async redirects() {
    return [{ source: "/", destination: "/en", permanent: false }];
  },
});
