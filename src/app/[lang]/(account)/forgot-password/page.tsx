import { AccountScreen } from "@/components/account-screen";
export const metadata = { title: "Reset your password | retroSoC" };
export default function Page({
  searchParams,
}: PageProps<"/[lang]/forgot-password">) {
  return <AccountScreen screen="forgot-password" searchParams={searchParams} />;
}
