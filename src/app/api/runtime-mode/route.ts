import { NextResponse } from "next/server";
import { isOfflineModeEnabled } from "@/lib/offline-storage";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { offlineMode: isOfflineModeEnabled() },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
