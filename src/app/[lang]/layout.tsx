import { notFound } from "next/navigation";
import { SiteHeader, SiteFooter } from "@/components/site-navigation";
import "../globals.css";
import "../library.css";

export const dynamicParams = false;
export function generateStaticParams() {
  return [{ lang: "en" }];
}
export default async function SiteLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  if ((await params).lang !== "en") notFound();
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#content-start">
          Skip to content
        </a>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
