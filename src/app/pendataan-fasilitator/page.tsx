import type { Metadata } from "next";
import { PendataanFasilitatorClient } from "./client-page";

export const metadata: Metadata = {
  title: "Pendataan Fasilitator SNT · Robotic Explorer",
  description:
    "Formulir resmi pendataan identitas inti, rekening pencairan, KTP, dan pas foto fasilitator program KKA SNT.",
};

export const dynamic = "force-dynamic";

export default async function PendataanFasilitatorPage(props: {
  searchParams?: Promise<{ lokasi?: string }>;
}) {
  const sp = props.searchParams ? await props.searchParams : {};
  const initialLokasi = typeof sp?.lokasi === "string" ? sp.lokasi.trim() : "";

  return <PendataanFasilitatorClient initialLokasi={initialLokasi} />;
}
