import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { Chip, ResourceFile } from "@/lib/catalog-types";
import { digest, resourceUrl } from "@/lib/catalog";

export function PageIntro({
  title,
  description,
  parent,
  media,
  children,
}: {
  title: string;
  description: string;
  media?: React.ReactNode;
  parent?: { href: string; title: string };
  children?: React.ReactNode;
}) {
  return (
    <main id="content-start" tabIndex={-1} className="site-shell library-page">
      <header className={media ? "page-intro with-media" : "page-intro"}>
        <div>
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/en">Home</Link>
            {parent && (
              <>
                <ChevronRight />
                <Link href={parent.href}>{parent.title}</Link>
              </>
            )}
          </nav>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {media}
      </header>
      {children}
    </main>
  );
}
export function ChipCards({
  chips,
  heading: Heading = "h2",
}: {
  chips: Chip[];
  heading?: "h2" | "h3";
}) {
  return (
    <div className="chip-grid">
      {chips.map((chip) => (
        <Link
          className="chip-card"
          href={"/en/chips/" + chip.slug}
          key={chip.id}
        >
          <span className="part-code">{chip.configuration}</span>
          <Heading>{chip.title}</Heading>
          <p>{chip.summary}</p>
          <span className="chip-card-bottom">
            {chip.cores}
            <ArrowRight size={19} aria-hidden="true" />
          </span>
        </Link>
      ))}
    </div>
  );
}
export function ItemLink({
  href,
  title,
  detail,
}: {
  href: string;
  title: string;
  detail: string;
}) {
  return (
    <Link className="item-link" href={href}>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <ArrowRight size={19} aria-hidden="true" />
    </Link>
  );
}
export function Specs({ items }: { items: [string, string][] }) {
  return (
    <dl className="spec-list">
      {items.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function FileLink({
  file,
  checksum = false,
}: {
  file: ResourceFile;
  checksum?: boolean;
}) {
  return (
    <div className="file-link">
      <a href={resourceUrl(file)} download={file.filename}>
        {file.title} <span className="part-code">{file.filename}</span>
      </a>
      {checksum && (
        <details>
          <summary>SHA-256 checksum</summary>
          <code>{digest(file)}</code>
        </details>
      )}
    </div>
  );
}
