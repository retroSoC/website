import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { byId, catalog, guideUrl } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { storeDestination, storeSettings } from "@/lib/site";
import { PageIntro, Specs, ItemLink, FileLink } from "@/components/catalog-ui";
export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.boards.map(({ slug }) => ({ slug }));
}
type Props = PageProps<"/[lang]/products/[slug]">;
async function revision({ params }: Props) {
  const { slug } = await params;
  return catalog.boards.find((b) => b.slug === slug) ?? notFound();
}
export async function generateMetadata(props: Props) {
  const b = await revision(props);
  return pageMetadata(
    "/en/products/" + b.slug,
    b.title + " " + b.revision,
    b.summary,
  );
}
export default async function BoardPage(props: Props) {
  const board = await revision(props),
    chip = byId(catalog.chips, board.chipId);
  const media = board.image ? (
    <figure className="board-photo">
      <Image
        src={board.image.url}
        alt={board.image.alt}
        width={1152}
        height={768}
        sizes="(max-width: 760px) 100vw, 50vw"
        unoptimized
      />
      <figcaption>
        {board.title} · {board.revision} · {board.image.credit}
      </figcaption>
    </figure>
  ) : undefined;
  const purchase =
    board.purchaseUrl &&
    storeDestination(storeSettings().url, board.purchaseUrl);
  return (
    <PageIntro
      title={board.title}
      description={board.summary}
      media={media}
      parent={{ href: "/en/products", title: "Boards" }}
    >
      <div className="detail-grid">
        <section>
          <h2>Board specifications</h2>
          <Specs
            items={[
              ["Board revision", board.revision],
              ["Chip", chip.title],
              ["Interfaces", board.interfaces],
            ]}
          />
          <Link className="text-action" href={"/en/chips/" + chip.slug}>
            View chip profile
          </Link>

          {purchase && (
            <a className="action-link" href={purchase}>
              Buy from the store
            </a>
          )}
        </section>
        <section>
          <h2>Start developing</h2>
          <ItemLink
            href={guideUrl(board.guideId)}
            title={byId(catalog.guides, board.guideId).title}
            detail={"Setup and expected result for " + board.revision}
          />
          <FileLink file={byId(catalog.files, board.profileAsset)} />
          <h2>Compatible software</h2>
          {catalog.software
            .filter((tool) => tool.boardIds.includes(board.id))
            .map((tool) => (
              <ItemLink
                key={tool.id}
                href={"/en/downloads#" + tool.slug}
                title={tool.title}
                detail={tool.version + " · " + tool.platform}
              />
            ))}
        </section>
      </div>
    </PageIntro>
  );
}
