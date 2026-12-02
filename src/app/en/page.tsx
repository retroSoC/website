import type { Metadata } from "next";
import { indexableOrigin } from "@/lib/site";

const origin = indexableOrigin();

export const metadata: Metadata = {
  title: "retroSoC",
  alternates: origin ? { canonical: origin + "/en" } : undefined,
  robots: { index: Boolean(origin), follow: Boolean(origin) },
};

export default function LandingPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-white p-4 text-[#1d1d1f]">
      <h1 className="text-5xl leading-none font-semibold tracking-[-0.06em] sm:text-7xl">
        retroSoC
      </h1>
    </main>
  );
}
