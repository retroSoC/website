import { pageMetadata } from "@/lib/metadata";
import { storeSettings } from "@/lib/site";
import { PageIntro, ItemLink } from "@/components/catalog-ui";
export const metadata = pageMetadata(
  "/en/support",
  "Technical support",
  "Resolve board, documentation and software questions.",
);
export default function Support() {
  const store = storeSettings();
  return (
    <PageIntro
      title="Technical support"
      description="Start with the revision printed on your board and the software version you are running."
    >
      <ItemLink
        href="/en/products"
        title="Identify your board"
        detail="Match the board revision with a supported chip profile."
      />
      <ItemLink
        href="/en/docs"
        title="Find a setup guide"
        detail="Check the expected output and troubleshooting steps."
      />
      <ItemLink
        href="/en/downloads"
        title="Check your download"
        detail="Compare the release, platform and SHA-256 checksum."
      />
      {store.support && (
        <a className="text-action" href={store.support}>
          Store and order support
        </a>
      )}
    </PageIntro>
  );
}
