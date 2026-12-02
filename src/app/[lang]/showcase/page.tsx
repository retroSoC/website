import { byId, catalog } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { PageIntro, ItemLink } from "@/components/catalog-ui";
export const metadata = pageMetadata(
  "/en/showcase",
  "Showcase",
  "Reproduce applications with matching hardware and software.",
);
export default function Showcase() {
  return (
    <PageIntro
      title="Showcase"
      description="Applications you can reproduce with the listed board, tools and instructions."
    >
      {catalog.showcases.map((app) => (
        <ItemLink
          key={app.id}
          href={"/en/showcase/" + app.slug}
          title={app.title}
          detail={byId(catalog.boards, app.boardId).title + " · " + app.credit}
        />
      ))}
      {!catalog.showcases.length && <p>No applications are available.</p>}
    </PageIntro>
  );
}
