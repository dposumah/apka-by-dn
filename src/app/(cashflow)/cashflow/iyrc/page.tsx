import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "IYRC China 2026 - Pencatatan & Laba Rugi",
};

export default function IyrcRedirectPage() {
  redirect("/cashflow");
}
