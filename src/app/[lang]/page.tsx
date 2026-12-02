import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, Download } from "lucide-react";
import { catalog } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { ChipCards } from "@/components/catalog-ui";

export const metadata = pageMetadata(
  "/en",
  "Open-source RISC-V silicon",
  "Explore chip profiles, compatible development boards and the software to get started.",
);
export default function Home() {
  return (
    <main id="content-start" tabIndex={-1}>
      <section className="wafer-stage" aria-labelledby="intro">
        <Image
          className="wafer-image"
          src="/images/wafer.webp"
          alt=""
          fill
          preload
          sizes="100vw"
        />
        <div className="stage-shade" />
        <div className="site-shell stage-content">
          <h1 id="intro">
            Open-source
            <br />
            RISC-V silicon.
          </h1>
          <p>
            Choose a chip profile, find your board and bring the first tools to
            your bench.
          </p>
          <Link
            className="primary-action"
            href={catalog.chips.length ? "/en/chips" : "/en/docs"}
          >
            {catalog.chips.length ? "Explore chips" : "Read the docs"}{" "}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </section>
      {catalog.chips.length > 0 && (
        <section className="site-shell profile-section">
          <h2>Chip profiles</h2>
          <ChipCards chips={catalog.chips} heading="h3" />
        </section>
      )}
      <section className="resource-band">
        <div className="site-shell resource-section">
          <h2>
            Developer
            <br />
            resources.
          </h2>
          <div className="resource-stack">
            <Link href="/en/docs">
              <BookOpen aria-hidden="true" />
              <span>
                <strong>Documentation</strong>
                <small>Revision-specific guides and technical manuals</small>
              </span>
              <ArrowRight aria-hidden="true" />
            </Link>
            {catalog.files.length > 0 && (
              <Link href="/en/downloads">
                <Download aria-hidden="true" />
                <span>
                  <strong>Downloads</strong>
                  <small>Software, board profiles and release checksums</small>
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
