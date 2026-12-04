import { redirect } from "next/navigation";
import { getDocumentRegisterData } from "@/app/actions/snt-reports";
import { BukuRegisterClientPage } from "./client-page";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Buku Register Nomor — Kwitansi, Invoice & Nota SNT Wilayah 2",
};

export default async function BukuRegisterPage() {
  const data = await getDocumentRegisterData();

  if (data.unauthorized) {
    redirect("/login");
  }

  return (
    <BukuRegisterClientPage
      initialEntries={data.entries}
      canManage={Boolean(data.canManage)}
      initialKwitansiRange={data.kwitansiBookingRange}
      initialSlipRange={data.slipHonorariumRange}
    />
  );
}
