import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../globals.css";

export const metadata: Metadata = {
  title: {
    default: "retroSoC | Open-source RISC-V silicon",
    template: "%s | retroSoC",
  },
  description:
    "Explore the retroSoC family of open-source RISC-V chips and their technical publications.",
};

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ lang: "en" }];
}

export default async function SiteLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (lang !== "en") notFound();
  return (
    <html lang={lang}>
      <body>{children}</body>
    </html>
  );
}
