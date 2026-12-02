import { notFound } from "next/navigation";
import { catalog } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { PageIntro, Specs, ItemLink } from "@/components/catalog-ui";
export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.chips.map(({ slug }) => ({ slug }));
}
type Props = PageProps<"/[lang]/chips/[slug]">;
async function profile({ params }: Props) {
  const { slug } = await params;
  return catalog.chips.find((item) => item.slug === slug) ?? notFound();
}
export async function generateMetadata(props: Props) {
  const chip = await profile(props);
  return pageMetadata("/en/chips/" + chip.slug, chip.title, chip.summary);
}
export default async function ChipPage(props: Props) {
  const chip = await profile(props);
  const boards = catalog.boards.filter((board) => board.chipId === chip.id);
  return (
    <PageIntro
      title={chip.title}
      description={chip.summary}
      parent={{ href: "/en/chips", title: "Chips" }}
    >
      <div className="detail-grid">
        <section>
          <h2>Specifications</h2>
          <Specs
            items={[
              ["Generation", chip.generation],
              ["Configuration", chip.configuration],
              ["Compute", chip.cores],
              ["On-chip SRAM", chip.sram],
              ["System clock", chip.clock],
            ]}
          />
        </section>
        <section>
          <h2>Compatible boards</h2>
          {boards.length ? (
            boards.map((board) => (
              <ItemLink
                key={board.id}
                href={"/en/products/" + board.slug}
                title={board.title}
                detail={board.revision}
              />
            ))
          ) : (
            <p>No board revision is available.</p>
          )}
          <h2>Technical publications</h2>
          {catalog.publications
            .filter((book) => book.chipId === chip.id)
            .map((book) => (
              <ItemLink
                key={book.id}
                href={"/en/downloads#" + book.slug}
                title={book.title}
                detail={"Edition " + book.edition + " · " + book.status}
              />
            ))}
        </section>
      </div>
    </PageIntro>
  );
}
