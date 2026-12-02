import { notFound } from "next/navigation";
import { byId, catalog, guideUrl } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { PageIntro, ItemLink } from "@/components/catalog-ui";
export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.showcases.map(({ slug }) => ({ slug }));
}
type Props = PageProps<"/[lang]/showcase/[slug]">;
async function application({ params }: Props) {
  const { slug } = await params;
  return catalog.showcases.find((item) => item.slug === slug) ?? notFound();
}
export async function generateMetadata(props: Props) {
  const app = await application(props);
  return pageMetadata("/en/showcase/" + app.slug, app.title, app.summary);
}
export default async function Case(props: Props) {
  const app = await application(props),
    board = byId(catalog.boards, app.boardId),
    tool = byId(catalog.software, app.softwareId);
  return (
    <PageIntro
      title={app.title}
      description={app.summary}
      parent={{ href: "/en/showcase", title: "Showcase" }}
    >
      <p className="byline">By {app.credit}</p>
      <div className="detail-grid">
        <section>
          <h2>Reproduce the application</h2>
          <ol className="procedure">
            {app.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {tool.workflow && (
            <>
              <pre>
                <code>{tool.workflow.command}</code>
              </pre>
              <p>Expected output</p>
              <pre>
                <samp>{tool.workflow.output}</samp>
              </pre>
            </>
          )}
        </section>
        <section>
          <h2>Hardware and software</h2>
          <ItemLink
            href={"/en/products/" + board.slug}
            title={board.title}
            detail={board.revision}
          />
          <ItemLink
            href={"/en/downloads#" + tool.slug}
            title={tool.title}
            detail={tool.version}
          />
          <ItemLink
            href={guideUrl(board.guideId)}
            title="Board guide"
            detail="Setup and expected result"
          />
        </section>
      </div>
    </PageIntro>
  );
}
