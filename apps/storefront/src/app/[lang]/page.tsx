import { ArrowRight, ArrowUpRight, BookOpen, Cpu } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { resources } from "@/lib/resources";

export default function Home() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <nav className="site-shell nav-bar" aria-label="Main navigation">
          <Link href="/en" className="wordmark" aria-label="retroSoC home">
            retroSoC
          </Link>
          <div className="nav-links">
            <Link href="/en/docs">Documentation</Link>
            <a href={resources.hardware}>
              GitHub <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </nav>
      </header>
      <main id="main">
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
              Explore the chip families, hardware sources and technical
              publications behind retroSoC.
            </p>
            <Link className="primary-action" href="/en/docs">
              Read the docs <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </section>
        <section
          className="site-shell resource-section"
          aria-labelledby="resources"
        >
          <div>
            <h2 id="resources">
              Developer
              <br className="wide-only" /> resources.
            </h2>
            <p>Match your hardware to a profile and datasheet.</p>
          </div>
          <Accordion className="resource-list">
            <AccordionItem value="families">
              <AccordionTrigger>
                <span className="resource-name">
                  <Cpu aria-hidden="true" />
                  Chip families
                </span>
              </AccordionTrigger>
              <AccordionContent>
                Compare the Tiny and Mini profiles and see how they fit into the
                family roadmap.{" "}
                <a className="resource-link" href={resources.families}>
                  Explore the family guide{" "}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="publications">
              <AccordionTrigger>
                <span className="resource-name">
                  <BookOpen aria-hidden="true" />
                  Technical publications
                </span>
              </AccordionTrigger>
              <AccordionContent>
                Find the datasheet edition, hardware profile and source revision
                for each publication.{" "}
                <a className="resource-link" href={resources.publications}>
                  Browse publications{" "}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </section>
      </main>
    </>
  );
}
