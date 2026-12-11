import { redirect } from "next/navigation";
import { getIyrcWorkspaceData } from "@/actions/iyrc";
import IyrcReportClient from "@/components/cashflow/IyrcReportClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Laporan Detail & Cetak IYRC China 2026",
};

export default async function CashflowLaporanPage() {
  const data = await getIyrcWorkspaceData();

  if ("unauthorized" in data && data.unauthorized) {
    redirect("/login");
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <IyrcReportClient initialTransactions={data.iyrcTransactions || []} />
    </div>
  );
}
