import { redirect } from "next/navigation";
import { getIyrcWorkspaceData } from "@/actions/iyrc";
import IyrcTunasBangsaClient from "@/components/cashflow/IyrcTunasBangsaClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tunas Bangsa - Pelaporan Keuangan IYRC China 2026",
};

export default async function TunasBangsaPage() {
  const data = await getIyrcWorkspaceData();

  if ("unauthorized" in data && data.unauthorized) {
    redirect("/login");
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <IyrcTunasBangsaClient
        iyrcProject={data.iyrcProject}
        initialTransactions={data.iyrcTransactions || []}
        coaAccounts={data.coaAccounts || []}
      />
    </div>
  );
}
