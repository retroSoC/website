import "server-only";
import { createFixtureReader } from "./fixtures.mts";
import { openFixture } from "./policy.mts";

export function fixtureCatalog() {
  return openFixture(process.env, createFixtureReader);
}
