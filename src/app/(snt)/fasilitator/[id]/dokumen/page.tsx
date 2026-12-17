export const dynamic = "force-dynamic";

import Link from "next/link";
import { getFasilitatorDetail } from "@/app/actions/rab";
import { getSntReportProfileForDokumen } from "@/app/actions/fasilitator-dokumen";
import { FasilitatorDokumenClient } from "./client-page";

export default async function FasilitatorDokumenPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const [fasilitator, reportProfile] = await Promise.all([
    getFasilitatorDetail(id),
    getSntReportProfileForDokumen(),
  ]);

  if (!fasilitator) {
    return (
      <div className="p-8 space-y-4">
        <p className="text-slate-700">Data fasilitator tidak ditemukan.</p>
        <Link href="/fasilitator" className="text-blue-700 hover:underline text-sm">
          Kembali ke Daftar Fasilitator
        </Link>
      </div>
    );
  }

  return (
    <FasilitatorDokumenClient
      fasilitator={JSON.parse(JSON.stringify(fasilitator))}
      reportProfile={reportProfile}
    />
  );
}
