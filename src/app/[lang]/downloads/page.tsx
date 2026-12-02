import { byId, catalog, guideUrl } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { PageIntro, FileLink, ItemLink } from "@/components/catalog-ui";
export const metadata = pageMetadata(
  "/en/downloads",
  "Downloads",
  "Find versioned software, board profiles and technical manuals.",
);
export default function Downloads() {
  return (
    <PageIntro
      title="Downloads"
      description="Select a release for your hardware and verify its file checksum before use."
    >
      <section className="page-section">
        <h2>Software releases</h2>
        {catalog.software.map((tool) => (
          <article className="library-record" id={tool.slug} key={tool.id}>
            <h3>
              {tool.title} <span>{tool.version}</span>
            </h3>
            <p>
              {tool.platform} · {tool.license}
            </p>
            <p>
              {tool.boardIds
                .map((id) => {
                  const b = byId(catalog.boards, id);
                  return b.title + " " + b.revision;
                })
                .join(" / ")}
            </p>
            {tool.assetIds.length ? (
              tool.assetIds.map((id) => (
                <FileLink key={id} file={byId(catalog.files, id)} checksum />
              ))
            ) : (
              <ItemLink
                href={guideUrl(tool.guideId)}
                title="Read the development guide"
                detail="A packaged release is currently unavailable."
              />
            )}
          </article>
        ))}
        {!catalog.software.length && <p>No software releases are available.</p>}
      </section>
      <section className="page-section">
        <h2>Board profiles</h2>
        {catalog.boards.map((board) => (
          <FileLink
            key={board.id}
            file={byId(catalog.files, board.profileAsset)}
            checksum
          />
        ))}
        {!catalog.boards.length && <p>No board profiles are available.</p>}
      </section>
      <section className="page-section">
        <h2>Technical publications</h2>
        {catalog.publications.map((book) => (
          <article className="library-record" key={book.id} id={book.slug}>
            <h3>{book.title}</h3>
            <p>
              {book.revision} · Edition {book.edition} · {book.status} ·{" "}
              {book.format}
            </p>
            <p>
              Source revision <code>{book.sourceRevision}</code>
            </p>
            <FileLink file={byId(catalog.files, book.assetId)} checksum />
          </article>
        ))}
        {!catalog.publications.length && <p>No publications are available.</p>}
      </section>
    </PageIntro>
  );
}
