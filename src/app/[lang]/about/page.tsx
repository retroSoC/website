import { pageMetadata } from "@/lib/metadata";
import { PageIntro, ItemLink } from "@/components/catalog-ui";
export const metadata = pageMetadata(
  "/en/about",
  "About retroSoC",
  "Explore the project and contribute reproducible technical material.",
);
export default function About() {
  return (
    <PageIntro
      title="About retroSoC"
      description="A developer library for open-source RISC-V hardware, board revisions and the tools that connect them."
    >
      <section className="page-section">
        <h2>Contribute a technical reference</h2>
        <p>
          Include the hardware revision, software version, source revision,
          reproduction steps and observed result. Credit the author and identify
          the license for each image or attachment.
        </p>
      </section>
      <ItemLink
        href="/en/showcase"
        title="Explore applications"
        detail="See how a reproducible build is documented."
      />
      <ItemLink
        href="/en/support"
        title="Technical support"
        detail="Find help for a specific board or release."
      />
    </PageIntro>
  );
}
