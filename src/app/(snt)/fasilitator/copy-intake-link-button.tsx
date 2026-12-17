"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink } from "lucide-react";

export function CopyIntakeLinkButton() {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const base =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${base}/pendataan-fasilitator`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Salin tautan pendataan fasilitator baru berikut:", url);
    }
  };

  return (
    <div className="inline-flex items-center rounded-md border border-slate-200 bg-white overflow-hidden">
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 px-3.5 h-10 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
        title="Salin link formulir pendataan fasilitator baru untuk dibagikan via WhatsApp"
      >
        {copied ? (
          <>
            <Check className="h-4 w-4 text-emerald-600" />
            <span className="text-emerald-700">Link Disalin</span>
          </>
        ) : (
          <>
            <Copy className="h-4 w-4 text-slate-600" />
            <span>Salin Link Pendataan</span>
          </>
        )}
      </button>
      <Link
        href="/pendataan-fasilitator"
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center justify-center h-10 px-2.5 border-l border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
        title="Buka formulir pendataan di tab baru"
      >
        <ExternalLink className="h-4 w-4" />
      </Link>
    </div>
  );
}
