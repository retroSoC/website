import { byId, catalog, guideUrl } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { PageIntro, FileLink, ItemLink } from "@/components/catalog-ui";
export const metadata = pageMetadata(
  "/en/tools/retro",
  "retro CLI",
  "Inspect a board profile with the retro command-line tool.",
);
export default function Tool() {
  const tool = catalog.software.find((item) => item.id === "retro");
  return (
    <PageIntro
      title="retro CLI"
      description="Inspect a board profile from your terminal."
    >
      {tool?.workflow ? (
        <>
          <section className="page-section">
            <h2>Get the tool</h2>
            <p>
              Version {tool.version} · {tool.platform} · {tool.license}
            </p>
            {tool.assetIds.map((id) => (
              <FileLink key={id} file={byId(catalog.files, id)} checksum />
            ))}
            <p>Save the tool and board profile in the same directory.</p>
            <FileLink
              file={byId(
                catalog.files,
                byId(catalog.boards, tool.boardIds[0]).profileAsset,
              )}
            />
          </section>
          <section className="page-section">
            <h2>Inspect a profile</h2>
            <pre>
              <code>{tool.workflow.command}</code>
            </pre>
            <p>Expected output</p>
            <pre>
              <samp>{tool.workflow.output}</samp>
            </pre>
            <ItemLink
              href={guideUrl(tool.guideId)}
              title="Open the board guide"
              detail="Match the result to your hardware revision."
            />
          </section>
        </>
      ) : (
        <ItemLink
          href="/en/docs"
          title="Hardware documentation"
          detail="Check the guides while a CLI release is unavailable."
        />
      )}
    </PageIntro>
  );
}
