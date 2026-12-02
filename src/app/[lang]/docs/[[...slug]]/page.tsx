import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
} from "fumadocs-ui/layouts/docs/page";
import defaultMdxComponents from "fumadocs-ui/mdx";
import { pageMetadata } from "@/lib/metadata";
import { source } from "@/lib/source";

export const dynamicParams = false;

export function generateStaticParams() {
  return source.generateParams();
}

type Props = PageProps<"/[lang]/docs/[[...slug]]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  return pageMetadata(
    page.url,
    page.data.title,
    page.data.description ?? "Hardware documentation",
  );
}

export default async function DocumentationPage({ params }: Props) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const { body: Body, title, description, toc } = page.data;
  return (
    <DocsPage
      toc={toc}
      tableOfContent={{
        container: { role: "navigation", "aria-label": "On this page" },
      }}
      tableOfContentPopover={{
        container: { role: "navigation", "aria-label": "On this page" },
      }}
    >
      <DocsTitle id="content-start" tabIndex={-1}>
        {title}
      </DocsTitle>
      <DocsDescription>{description}</DocsDescription>
      <DocsBody>
        <Body components={defaultMdxComponents} />
      </DocsBody>
    </DocsPage>
  );
}
