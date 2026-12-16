"use client";

import IyrcProgramWorkspaceClient from "@/components/cashflow/IyrcProgramWorkspaceClient";
import type {
  CashflowCoaOption,
  CashflowTxRecord,
} from "@/components/cashflow/MarkPaidModal";

interface CashflowProjectOption {
  id: string;
  name: string;
  description?: string | null;
}

interface IyrcTunasBangsaClientProps {
  iyrcProject: CashflowProjectOption | null;
  initialTransactions: CashflowTxRecord[];
  coaAccounts: CashflowCoaOption[];
}

export default function IyrcTunasBangsaClient(props: IyrcTunasBangsaClientProps) {
  return <IyrcProgramWorkspaceClient program="TUNAS_BANGSA" {...props} />;
}
