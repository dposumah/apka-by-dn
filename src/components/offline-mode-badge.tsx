"use client";

import React, { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export function OfflineModeBadge() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/runtime-mode", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.offlineMode === true) {
          setIsOffline(true);
        }
      })
      .catch(() => {
        // Ignore network errors silently
      });
    return () => {
      active = false;
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      className="fixed bottom-3 left-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-900/95 px-3 py-1 text-[11px] font-semibold text-emerald-50 shadow-lg print:hidden"
      title="Aplikasi berjalan 100% lokal (database & file nota lokal). Gunakan 3-SINKRON-OFFLINE-KE-ONLINE.bat saat siap kirim ke online."
    >
      <WifiOff className="h-3.5 w-3.5 text-emerald-300" />
      <span>MODE OFFLINE LOKAL</span>
    </div>
  );
}
