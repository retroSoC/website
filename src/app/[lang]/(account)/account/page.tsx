import { AccountScreen } from "@/components/account-screen";
export const metadata = { title: "Your account | retroSoC" };
export default function Page({ searchParams }: PageProps<"/[lang]/account">) {
  return <AccountScreen screen="account" searchParams={searchParams} />;
}
