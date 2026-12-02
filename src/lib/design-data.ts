import type { Catalog, Editorial, ResourceFile } from "./catalog-types";

// FAKE DATA for the site-wide design review. The technical editor replaces each
// group with approved records and immutable sources. Never send editorial fields to the UI.
function fake(owner: string, replaceWith: string): Editorial {
  return { provenance: "fake data", owner, replaceWith };
}

const silicon = fake(
  "Hardware editor",
  "Approved silicon revision, specification and upstream commit.",
);
const boards = fake(
  "Board owner",
  "Board marking, compatible profile, bring-up results, imagery rights and purchase mapping.",
);
const docs = fake(
  "Documentation editor",
  "Revision-specific instructions and a retained passing result.",
);
const software = fake(
  "Tool maintainer",
  "Supported commands, release, license, host platforms, assets and SHA-256 digests.",
);
const books = fake(
  "Publication owner",
  "Approved edition, immutable manual, hardware and source revisions.",
);
const apps = fake(
  "Application author",
  "Permission, attribution, matching hardware and a reproducible application.",
);

const cliSource = `// SPDX-License-Identifier: Apache-2.0
import { readFile } from "node:fs/promises";

const [command, filename] = process.argv.slice(2);
if (command !== "inspect" || !filename) {
  console.error("Usage: node retro.mjs inspect <profile.json>");
  process.exitCode = 2;
} else {
  try {
    const board = JSON.parse(await readFile(filename, "utf8"));
    if (typeof board.board !== "string" || typeof board.revision !== "string" || typeof board.profile !== "string") {
      throw new Error("Invalid board profile");
    }
    console.log(board.board + " / " + board.revision + " / " + board.profile);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
`;

function file(
  id: string,
  title: string,
  filename: string,
  mediaType: string,
  body: string,
  editorial: Editorial,
): ResourceFile {
  return {
    id,
    slug: id,
    title,
    filename,
    mediaType,
    body,
    editorial,
    license: "Apache-2.0",
  };
}
function boardProfile(board: string, revision: string, profile: string) {
  return JSON.stringify({ board, revision, profile }, null, 2) + "\n";
}

export const designCatalog: Catalog = {
  chips: [
    {
      id: "aster",
      slug: "aster-s1",
      title: "Aster S1",
      family: "Aster",
      generation: "S1",
      configuration: "AS1-CONTROL",
      cores: "1 × RV32IMC",
      sram: "128 KiB",
      clock: "48 MHz",
      summary:
        "A compact control profile for sensors, serial instruments and deterministic I/O.",
      editorial: silicon,
    },
    {
      id: "vesper",
      slug: "vesper-m2",
      title: "Vesper M2",
      family: "Vesper",
      generation: "M2",
      configuration: "VM2-DUAL",
      cores: "RV32IM + RV64GC",
      sram: "256 KiB",
      clock: "80 MHz",
      summary:
        "A dual-core profile that pairs system management with an application processor.",
      editorial: silicon,
    },
  ],
  guides: [
    {
      id: "field-guide",
      slug: "field-kit-bringup",
      title: "Field Kit bring-up",
      chipId: "aster",
      editorial: docs,
    },
    {
      id: "studio-guide",
      slug: "studio-board-bringup",
      title: "Studio Board bring-up",
      chipId: "vesper",
      editorial: docs,
    },
  ],
  boards: [
    {
      id: "field-a2",
      slug: "field-kit-a2",
      title: "Field Kit",
      revision: "Rev A.2",
      purchaseUrl: "https://shop.field-lab.example/products/field-kit-a2",
      image: {
        url: "/media/field-kit",
        alt: "Green Field Kit board with a USB-C port and two gold expansion rows",
        credit: "Field Systems Lab",
      },
      chipId: "aster",
      guideId: "field-guide",
      profileAsset: "field-profile",
      interfaces: "USB serial · GPIO · I²C",
      summary:
        "A bench companion for the Aster S1 control profile, with a serial console and two expansion headers.",
      editorial: boards,
    },
    {
      id: "studio-b1",
      slug: "studio-board-b1",
      title: "Studio Board",
      revision: "Rev B.1",
      chipId: "vesper",
      guideId: "studio-guide",
      profileAsset: "studio-profile",
      interfaces: "USB serial · SPI · expansion header",
      summary:
        "A development carrier for the Vesper M2 management and application cores.",
      editorial: boards,
    },
  ],
  files: [
    file(
      "retro-cli",
      "retro command-line tool",
      "retro.mjs",
      "text/javascript",
      cliSource,
      software,
    ),
    file(
      "field-profile",
      "Field Kit profile",
      "field-kit-a2.json",
      "application/json",
      boardProfile("Field Kit", "Rev A.2", "AS1-CONTROL"),
      boards,
    ),
    file(
      "studio-profile",
      "Studio Board profile",
      "studio-board-b1.json",
      "application/json",
      boardProfile("Studio Board", "Rev B.1", "VM2-DUAL"),
      boards,
    ),
    file(
      "aster-manual",
      "Aster S1 technical manual",
      "aster-s1-manual.md",
      "text/markdown",
      "# Aster S1 technical manual\n\nEdition 1.2 · AS1-CONTROL\n\nThe Field Kit Rev A.2 board profile identifies the control configuration. Inspect the profile before selecting software.\n",
      books,
    ),
    file(
      "vesper-manual",
      "Vesper M2 technical manual",
      "vesper-m2-manual.md",
      "text/markdown",
      "# Vesper M2 technical manual\n\nEdition 0.8 · VM2-DUAL\n\nThe Studio Board Rev B.1 profile identifies both compute domains. Match the revision on the board before using a guide.\n",
      books,
    ),
  ],
  publications: [
    {
      id: "aster-book",
      slug: "aster-s1-manual",
      title: "Aster S1 technical manual",
      chipId: "aster",
      edition: "1.2",
      revision: "AS1-CONTROL",
      sourceRevision: "as1-docs-r12",
      format: "Markdown",
      status: "Reference edition",
      assetId: "aster-manual",
      editorial: books,
    },
    {
      id: "vesper-book",
      slug: "vesper-m2-manual",
      title: "Vesper M2 technical manual",
      chipId: "vesper",
      edition: "0.8",
      revision: "VM2-DUAL",
      sourceRevision: "vm2-docs-r08",
      format: "Markdown",
      status: "Draft",
      assetId: "vesper-manual",
      editorial: books,
    },
  ],
  software: [
    {
      id: "retro",
      slug: "retro",
      title: "retro CLI",
      version: "1.4.2",
      platform: "Node.js 22+ · Linux, macOS, Windows",
      license: "Apache-2.0",
      chipIds: ["aster", "vesper"],
      boardIds: ["field-a2", "studio-b1"],
      assetIds: ["retro-cli"],
      guideId: "field-guide",
      workflow: {
        command: "node retro.mjs inspect field-kit-a2.json",
        output: "Field Kit / Rev A.2 / AS1-CONTROL",
      },
      editorial: software,
    },
    {
      id: "studio-tools",
      slug: "studio-tools",
      title: "Studio firmware tools",
      version: "0.8",
      platform: "Linux x86-64",
      license: "Apache-2.0",
      chipIds: ["vesper"],
      boardIds: ["studio-b1"],
      assetIds: [],
      guideId: "studio-guide",
      editorial: software,
    },
  ],
  showcases: [
    {
      id: "bench-identity",
      slug: "bench-profile-check",
      title: "Identify a board at the bench",
      boardId: "field-a2",
      softwareId: "retro",
      credit: "Field Systems Lab",
      summary:
        "Check the board revision and control profile on your workstation before selecting a firmware image.",
      steps: [
        "Download the command-line tool and the board profile into one directory.",
        "Run the inspection command from that directory.",
        "Match all three fields in the result against the revision in the board guide.",
      ],
      editorial: apps,
    },
  ],
};
