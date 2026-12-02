import { catalog } from "@/lib/catalog";
import { pageMetadata } from "@/lib/metadata";
import { PageIntro, ChipCards } from "@/components/catalog-ui";
import Link from "next/link";

export const metadata = pageMetadata(
  "/en/chips",
  "Chip profiles",
  "Compare supported configurations and choose a matching board.",
);
export default function Chips() {
  return (
    <PageIntro
      title="Chip profiles"
      description="Compare compute, memory and clock configurations before choosing a board."
    >
      {catalog.chips.length ? (
        <>
          <ChipCards chips={catalog.chips} />
          <section className="page-section">
            <h2>Compare specifications</h2>
            <div
              className="table-scroll"
              role="region"
              aria-label="Chip specification comparison"
              tabIndex={0}
            >
              <table>
                <caption className="sr-only">Supported chip profiles</caption>
                <thead>
                  <tr>
                    <th scope="col">Profile</th>
                    <th scope="col">Cores</th>
                    <th scope="col">SRAM</th>
                    <th scope="col">System clock</th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.chips.map((chip) => (
                    <tr key={chip.id}>
                      <th scope="row">
                        <Link href={"/en/chips/" + chip.slug}>
                          {chip.title}
                        </Link>
                      </th>
                      <td>{chip.cores}</td>
                      <td>{chip.sram}</td>
                      <td>{chip.clock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <p>No chip profiles are available.</p>
      )}
    </PageIntro>
  );
}
