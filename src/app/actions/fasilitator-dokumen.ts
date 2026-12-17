"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SNT_MANAGE_ROLES, checkAuth } from "@/lib/auth-check";
import {
  getDefaultSntReportProfile,
  resolveSntReportProfile,
  type SntReportProfile,
} from "@/lib/snt-report-templates";
import type { FacilitatorDokumenConfig } from "@/lib/snt-fasilitator-dokumen";

export async function getSntReportProfileForDokumen(): Promise<SntReportProfile> {
  const { error } = await checkAuth(SNT_MANAGE_ROLES);
  if (error) return getDefaultSntReportProfile();

  const draft = await prisma.sntReportDraft.findUnique({
    where: {
      templateCode_periodKey: {
        templateCode: "PROFILE",
        periodKey: "GLOBAL",
      },
    },
    select: { content: true },
  });

  if (draft?.content && typeof draft.content === "object") {
    return resolveSntReportProfile(draft.content as Partial<SntReportProfile>);
  }
  return getDefaultSntReportProfile();
}

export async function saveFasilitatorDokumenConfig(
  fasilitatorId: string,
  config: FacilitatorDokumenConfig
) {
  const { error } = await checkAuth(SNT_MANAGE_ROLES);
  if (error) return { error };

  try {
    await prisma.fasilitator.update({
      where: { id: fasilitatorId },
      data: {
        dokumenData: config as unknown as Prisma.InputJsonValue,
      },
    });

    revalidatePath("/fasilitator");
    revalidatePath(`/fasilitator/${fasilitatorId}`);
    revalidatePath(`/fasilitator/${fasilitatorId}/dokumen`);
    return { success: true };
  } catch (err: unknown) {
    console.error("saveFasilitatorDokumenConfig error:", err);
    return {
      error: err instanceof Error ? err.message : "Gagal menyimpan draf dokumen.",
    };
  }
}
