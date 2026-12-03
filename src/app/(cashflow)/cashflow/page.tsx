import { getCashflowProjects, getCashflowTransactions } from "@/actions/cashflow";
import CashflowDashboardClient from "./CashflowDashboardClient";
import Link from "next/link";
import { PlusCircle, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export const dynamic = 'force-dynamic';

export const metadata = {
  title: "Dashboard Cashflow 3 Proyek",
};

export default async function CashflowPage() {
  const [projects, allTransactions] = await Promise.all([
    getCashflowProjects(),
    getCashflowTransactions(),
  ]);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Dashboard Arus Kas &amp; Profit
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Pemantauan arus kas masuk, pengeluaran, dan margin proyek Bina Insani, ASMI, dan IYRC.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/cashflow/laporan">
              <FileText className="h-4 w-4 text-slate-500" />
              <span>Laporan Arus Kas</span>
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/cashflow/transactions">
              <PlusCircle className="h-4 w-4" />
              <span>Kelola Transaksi</span>
            </Link>
          </Button>
        </div>
      </div>

      <CashflowDashboardClient
        initialTransactions={allTransactions}
        projects={projects}
      />
    </div>
  );
}
