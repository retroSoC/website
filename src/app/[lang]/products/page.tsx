import { byId, catalog } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { PageIntro, ItemLink } from "@/components/catalog-ui";
export const metadata = pageMetadata(
  "/en/products",
  "Development boards",
  "Find board revisions, compatible chip profiles and getting-started guides.",
);
export default function Boards() {
  return (
    <PageIntro
      title="Development boards"
      description="Match the revision printed on your board to its chip profile and getting-started guide."
    >
      {catalog.boards.length ? (
        catalog.boards.map((board) => (
          <ItemLink
            key={board.id}
            href={"/en/products/" + board.slug}
            title={board.title}
            detail={[
              board.revision,
              byId(catalog.chips, board.chipId).title,
              board.interfaces,
            ].join(" · ")}
          />
        ))
      ) : (
        <p>No board revisions are available.</p>
      )}
    </PageIntro>
  );
}
