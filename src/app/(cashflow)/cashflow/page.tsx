import { redirect } from "next/navigation";
import { getIyrcWorkspaceData } from "@/actions/iyrc";
import IyrcOverviewClient from "@/components/cashflow/IyrcOverviewClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Ringkasan & Keuntungan IYRC China 2026",
};

export default async function CashflowPage() {
  const data = await getIyrcWorkspaceData();

  if ("unauthorized" in data && data.unauthorized) {
    redirect("/login");
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <IyrcOverviewClient
        iyrcProject={data.iyrcProject}
        initialTransactions={data.iyrcTransactions || []}
        coaAccounts={data.coaAccounts || []}
      />
    </div>
  );
}
