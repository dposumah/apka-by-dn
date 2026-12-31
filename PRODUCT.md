# PRODUCT.md — APKA (PT. JT Robotic Explorer Finance Suite)

## Product Truth
- **Organization**: PT. JT Robotic Explorer (Robotic Explorer) — robotics & coding extracurricular provider for partner schools (TK/SD/SMP), in-house Markas classes, holiday camps, national KKA SNT facilitation programs, and IYRC competition delegations.
- **Application**: APKA (`apka`) is an internal financial & accounting operations suite built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Prisma + PostgreSQL/Supabase, NextAuth, and Recharts.
- **Workspaces**:
  1. **APKA Induk** (`/dashboard`, `/jurnal`, `/buku-besar`, `/anggaran`, `/proyeksi-re`, `/laporan`, `/analisis-ai`): Core corporate accounting, budgeting, operational projection, and financial reporting.
  2. **KKA SNT 2026** (`/dashboard-rab`, `/fasilitator`, `/alat-bahan-iot`): Swakelola RAB monitoring, facilitator honorariums, transport claims, and IoT procurement.
  3. **Cashflow IYRC 2026** (`/cashflow`, `/cashflow/tunas-bangsa`, `/cashflow/gretha`): Project-specific cashflow and P&L tracking.
- **Primary Users**: Admin / Director (CEO) and Accountant making operational staffing, school expansion, student target, cash reserve, and budgeting decisions.

## Interface Mode & Visual System
- **Mode**: **Operate** — functional, scannable, dense financial tables, clear controls, restrained color semantics, zero decorative chrome.
- **Existing Visual Tokens** (from `src/app/globals.css`):
  - Canvas `#f8fafc` (`bg-slate-50`), Card `#ffffff`, Border `#e2e8f0` (`border-slate-200`), Text `#0f172a` (`text-slate-900`), Muted `#64748b` (`text-slate-500`).
  - Primary Accent `#1d4ed8` (`blue-700`), Success `#059669` (`emerald-600/700`), Danger `#e11d48` (`rose-600`), Warning `#d97706` (`amber-600/700`).
  - Typography: `Inter`, system sans-serif, `tabular-nums` for all currency, counts, percentages, and table figures.
  - Icons: `lucide-react` exclusively (no emojis standing in for icons).
