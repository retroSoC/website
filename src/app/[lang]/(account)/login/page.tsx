import { AccountScreen } from "@/components/account-screen";
export const metadata = { title: "Sign in | retroSoC" };
export default function Page({ searchParams }: PageProps<"/[lang]/login">) {
  return <AccountScreen screen="login" searchParams={searchParams} />;
}
