import Link from "next/link";
import { catalog } from "@/lib/catalog";
import { publishedSections } from "@/lib/public-routes";
import { storeSettings } from "@/lib/site";
import { authConfig } from "@/lib/auth/config";
const sections = publishedSections(catalog);
export function SiteHeader() {
  const auth = authConfig();
  const store = storeSettings();
  return (
    <div className="site-header">
      <nav className="site-shell nav-bar" aria-label="Main navigation">
        <Link className="wordmark" href="/en" aria-label="retroSoC home">
          retroSoC
        </Link>
        <div className="nav-links">
          {sections
            .filter((item) => item.primary)
            .map((item) => (
              <Link key={item.href} href={item.href}>
                {item.title}
              </Link>
            ))}
          {store.url && <a href={store.url}>Store</a>}
          {auth && <Link href="/en/account">Account</Link>}
        </div>
      </nav>
    </div>
  );
}
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-shell">
        <Link className="wordmark" href="/en">
          retroSoC
        </Link>
        <nav aria-label="Footer navigation">
          {sections.map((item) => (
            <Link href={item.href} key={item.href}>
              {item.title}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
