import { AccountScreen } from "@/components/account-screen";
export const metadata = { title: "Set a new password | retroSoC" };
export default function Page({
  searchParams,
}: PageProps<"/[lang]/update-password">) {
  return <AccountScreen screen="update-password" searchParams={searchParams} />;
}
