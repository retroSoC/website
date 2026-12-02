import { AccountScreen } from "@/components/account-screen";
export const metadata = { title: "Create an account | retroSoC" };
export default function Page({ searchParams }: PageProps<"/[lang]/signup">) {
  return <AccountScreen screen="signup" searchParams={searchParams} />;
}
