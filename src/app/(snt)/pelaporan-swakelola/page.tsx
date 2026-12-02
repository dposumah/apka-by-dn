import { redirect } from "next/navigation";
import { getSwakelolaWorkspaceData } from "@/app/actions/snt-reports";
import { PelaporanSwakelolaClientPage } from "./client-page";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Pelaporan Swakelola — BKU, Realisasi Anggaran & Rekap Pajak",
};

export default async function PelaporanSwakelolaPage() {
  const data = await getSwakelolaWorkspaceData();

  if (data.unauthorized) {
    redirect("/login");
  }

  return (
    <PelaporanSwakelolaClientPage
      categories={data.categories}
      profile={data.profile}
      savedConfig={data.savedConfig}
      canManage={Boolean(data.canManage)}
    />
  );
}
