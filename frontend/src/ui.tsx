import type { ReactNode } from "react";
import type { Sla } from "./types";

export const STAGE_COLOR: Record<string, string> = {
  "Pengajuan": "bg-slate-400/15 text-slate-300", "Verifikasi Dokumen": "bg-sky-400/15 text-sky-300",
  "Verifikasi Fisik": "bg-indigo-400/15 text-indigo-300", "Laporan Lapangan": "bg-violet-400/15 text-violet-300",
  "Verifikasi Final": "bg-cyan-400/15 text-cyan-300", "Revisi": "bg-amber-400/15 text-amber-300",
  "Menunggu Approval": "bg-orange-400/15 text-orange-300", "Terbit": "bg-emerald-400/15 text-emerald-300",
};
export const FLOW = ["Pengajuan", "Verifikasi Dokumen", "Verifikasi Fisik", "Laporan Lapangan", "Verifikasi Final", "Menunggu Approval", "Terbit"];
export const ACTION_LABEL: Record<string, string> = {
  start_doc_verification: "Mulai verifikasi dokumen", complete_doc_verification: "Selesaikan verifikasi dokumen",
  complete_physical: "Simpan hasil pemeriksaan fisik", submit_field_report: "Kirim laporan lapangan",
  final_verify: "Verifikasi final → ajukan approval", approve_issue: "Setujui & terbitkan LS", reject_issue: "Tolak (kembalikan ke verifikasi final)",
};
export const FIELD_LABEL: Record<string, string> = { weight_kg: "Berat (kg)", destination: "Tujuan", commodity: "Komoditas", customer: "Nama Customer" };

export const fmt = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "-";

export const Badge = ({ s }: { s: string }) => (
  <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${STAGE_COLOR[s] ?? "bg-slate-100"}`}>{s}</span>
);

const SLA_STYLE = { ok: "bg-emerald-400/15 text-emerald-300", warning: "bg-amber-400/15 text-amber-300", breach: "bg-rose-400/15 text-rose-300" };
const SLA_TEXT = { ok: "Aman", warning: "Hampir", breach: "Lewat" };
export const SlaPill = ({ sla }: { sla: Sla }) =>
  sla ? <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${SLA_STYLE[sla.status]}`}>{SLA_TEXT[sla.status]} · {sla.elapsed_h}/{sla.limit_h}j</span>
      : <span className="text-slate-400 text-xs">-</span>;

export const Card = ({ label, value, tone = "" }: { label: string; value: ReactNode; tone?: string }) => (
  <div className="bg-white rounded-xl shadow-sm p-4">
    <div className="text-xs text-slate-500">{label}</div>
    <div className={`text-3xl font-bold ${tone}`}>{value}</div>
  </div>
);
export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <div><h3 className="font-semibold text-sm mb-1">{title}</h3>{children}</div>
);
export const Box = ({ children }: { children: ReactNode }) => <div className="divide-y border rounded">{children}</div>;
export const Row = ({ a, b }: { a: ReactNode; b: ReactNode }) => (
  <div className="flex justify-between gap-3 px-3 py-2 text-sm"><span>{a}</span><span className="text-slate-600 text-right">{b}</span></div>
);
export const Empty = ({ t }: { t: string }) => <p className="text-sm text-slate-400 px-3 py-2">{t}</p>;

const TONES = { primary: "bg-blue-700 text-white", danger: "bg-red-600 text-white", ok: "bg-emerald-600 text-white", ghost: "bg-white/5 border text-slate-200" };
export const Btn = ({ children, onClick, tone = "primary", disabled }: { children: ReactNode; onClick: () => void; tone?: keyof typeof TONES; disabled?: boolean }) => (
  <button onClick={onClick} disabled={disabled} className={`px-3 py-1.5 rounded text-sm font-medium disabled:opacity-50 ${TONES[tone]}`}>{children}</button>
);
export const inputCls = "border rounded px-3 py-2 bg-white text-sm w-full";
