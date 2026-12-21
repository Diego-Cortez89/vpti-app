import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { AreaChart, Donut, Spark } from "./charts";
import { I } from "./icons";
import { LsList } from "./pages";
import type { LS, Summary, User } from "./types";
import { inputCls } from "./ui";

type Props = { token: string; user: User; open: (id: number) => void; tick: number };
type Stats = {
  total: number; issued: number; avg_cycle_hours: number; sla_compliance: number | null;
  throughput: { date: string; submitted: number; issued: number }[];
};

const glass = "rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] to-white/[0.02] backdrop-blur-xl";

function Kpi({ label, value, unit, icon, chip, tint, children }:
  { label: string; value: ReactNode; unit?: string; icon: ReactNode; chip: string; tint: string; children?: ReactNode }) {
  return (
    <div className={`relative h-[170px] overflow-hidden p-5 ${glass} ${tint}`}>
      <div className="flex items-start justify-between">
        <span className="text-sm text-slate-300">{label}</span>
        <span className={`grid h-9 w-9 place-items-center rounded-xl ${chip}`}>{icon}</span>
      </div>
      <div className="mt-4 text-[32px] font-bold leading-none">
        {value}{unit && <span className="ml-1.5 text-sm font-normal text-slate-400">{unit}</span>}
      </div>
      {children}
    </div>
  );
}

export function Dashboard({ token, user, open, tick }: Props) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [now, setNow] = useState(new Date());
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<7 | 14>(14);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [s, st] = await Promise.all([api<Summary>("/api/dashboard/summary", token), api<Stats>("/api/stats", token)]);
      setSummary(s); setStats(st);
    } catch { /* biarkan data lama */ } finally { setBusy(false); }
  }, [token]);

  useEffect(() => { load(); }, [load, tick]);
  useEffect(() => { if (paused) return; const t = setInterval(load, 30000); return () => clearInterval(t); }, [paused, load]);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);

  const tp = stats?.throughput ?? [];
  const sub = tp.map(t => t.submitted), iss = tp.map(t => t.issued);
  const shown = tp.slice(-range);

  // Kepatuhan SLA: LS aktif (aman/hampir/lewat) + LS terbit (tepat/terlambat target)
  const issued = stats?.issued ?? 0;
  const onTime = stats?.sla_compliance == null ? 0 : Math.round((issued * stats.sla_compliance) / 100);
  const late = issued - onTime;
  const okA = summary?.sla.ok ?? 0, warnA = summary?.sla.warning ?? 0, breachA = summary?.sla.breach ?? 0;
  const aman = okA + onTime, hampir = warnA, lewat = breachA + late;
  const total = aman + hampir + lewat;
  const pct = total ? Math.round((aman / total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-sm text-slate-400">{now.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
          <h2 className="text-3xl font-bold">Halo, {user.full_name}</h2>
          <p className="text-sm text-slate-300">Ringkasan operasional LS dari data aplikasi yang sedang berjalan</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {["admin", "supervisor", "verifikator"].includes(user.role) && <button onClick={() => setShowCreate(true)} className="rounded-lg bg-emerald-500 px-3 py-2 font-semibold text-slate-950">+ Input LS Baru</button>}
          <span className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
            <span className={`h-2 w-2 rounded-full ${paused ? "bg-slate-500" : "bg-emerald-400"}`} />
            <b>{paused ? "Jeda" : "Live"}</b><span className="text-slate-400">• {now.toLocaleTimeString("id-ID")}</span>
          </span>
          <button onClick={() => setPaused(!paused)} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 font-semibold">{paused ? "Lanjut" : "Jeda"}</button>
          <button onClick={load} className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 font-semibold">
            <I.Refresh className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />Segarkan
          </button>
        </div>
      </div>

      {showCreate && <CreateLsForm token={token} defaultOfficer={user.full_name} onClose={() => setShowCreate(false)} onSaved={(id) => { setShowCreate(false); load(); open(id); }} />}

      {summary && stats && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Total LS" value={summary.total} icon={<I.List className="h-4 w-4" />} chip="bg-slate-400/15 text-slate-300" tint="" />
            <Kpi label="Masuk hari ini" value={summary.today} icon={<I.Download className="h-4 w-4" />} chip="bg-sky-400/15 text-sky-300" tint="">
              <Spark values={sub} color="#38bdf8" id="sp-in" />
            </Kpi>
            <Kpi label="Terbit hari ini" value={summary.issued_today} icon={<I.Check className="h-4 w-4" />} chip="bg-emerald-400/15 text-emerald-300" tint="">
              <Spark values={iss} color="#34d399" id="sp-out" />
            </Kpi>
            <Kpi label="Menunggu approval" value={summary.pending_approval} icon={<I.Clock className="h-4 w-4" />} chip="bg-orange-400/15 text-orange-300" tint="shadow-[inset_0_0_80px_rgba(251,146,60,.07)]" />
            <Kpi label="Revisi pending" value={summary.pending_revisions} icon={<I.Pencil className="h-4 w-4" />} chip="bg-amber-400/15 text-amber-300" tint="shadow-[inset_0_0_80px_rgba(251,191,36,.07)]" />
            <Kpi label="SLA terlampaui" value={summary.sla.breach} icon={<I.Alert className="h-4 w-4" />} chip="bg-rose-400/15 text-rose-300" tint="shadow-[inset_0_0_80px_rgba(251,113,133,.07)]" />
            <Kpi label="Rata-rata proses" value={stats.avg_cycle_hours} unit="jam" icon={<I.Clock className="h-4 w-4" />} chip="bg-violet-400/15 text-violet-300" tint="shadow-[inset_0_0_80px_rgba(167,139,250,.08)]" />
            <Kpi label="Terbit sesuai SLA" value={stats.sla_compliance ?? "-"} unit={stats.sla_compliance == null ? undefined : "%"} icon={<I.ShieldCheck className="h-4 w-4" />} chip="bg-teal-400/15 text-teal-300" tint="shadow-[inset_0_0_80px_rgba(45,212,191,.08)]" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className={`p-5 lg:col-span-2 ${glass}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">Tren LS</h3>
                  <p className="text-xs text-slate-400">Masuk dan terbit per hari</p>
                </div>
                <div className="flex rounded-lg border border-white/10 bg-white/5 p-0.5 text-xs">
                  {([7, 14] as const).map(r => (
                    <button key={r} onClick={() => setRange(r)}
                      className={`rounded-md px-3 py-1 font-medium ${range === r ? "bg-white !text-slate-900" : "text-slate-300"}`}>{r} hari</button>
                  ))}
                </div>
              </div>
              <div className="my-4 flex gap-4 text-xs text-slate-300">
                <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-sky-400" />LS masuk</span>
                <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-400" />LS terbit</span>
              </div>
              <AreaChart idp="trend" labels={shown.map(t => t.date.slice(8))}
                series={[{ name: "LS masuk", color: "#38bdf8", values: shown.map(t => t.submitted) },
                         { name: "LS terbit", color: "#34d399", values: shown.map(t => t.issued) }]} />
            </div>

            <div className={`p-5 ${glass}`}>
              <h3 className="font-semibold">Kepatuhan SLA</h3>
              <p className="mb-4 text-xs text-slate-400">{total} LS • aktif dan sudah terbit</p>
              <Donut center={`${pct}%`} sub="dalam batas"
                segs={[{ value: aman, color: "#34d399" }, { value: hampir, color: "#fbbf24" }, { value: lewat, color: "#fb7185" }]} />
              <div className="mt-5 space-y-3 text-sm">
                {[
                  { c: "bg-emerald-400", t: "Aman", s: `${okA} aktif • ${onTime} terbit sesuai SLA`, n: aman },
                  { c: "bg-amber-400", t: "Hampir", s: "aktif, 80–100% dari batas", n: hampir },
                  { c: "bg-rose-400", t: "Lewat", s: `${breachA} aktif • ${late} terbit terlambat`, n: lewat },
                ].map(r => (
                  <div key={r.t} className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <i className={`mt-1.5 h-2.5 w-2.5 rounded-full ${r.c}`} />
                      <div><div className="font-medium">{r.t}</div><div className="text-xs text-slate-400">{r.s}</div></div>
                    </div>
                    <b>{r.n}</b>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <Explorer token={token} open={open} tick={tick} stages={summary.stages} />
        </>
      )}
    </div>
  );
}

function Explorer({ token, open, tick, stages }: { token: string; open: (id: number) => void; tick: number; stages: Summary["stages"] }) {
  const [rows, setRows] = useState<LS[]>([]);
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [today, setToday] = useState(false);
  const [sla, setSla] = useState("");
  useEffect(() => {
    const p = new URLSearchParams({ search, stage, today: String(today), sla });
    const t = setTimeout(() => api<LS[]>(`/api/ls?${p}`, token).then(setRows).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [token, search, stage, today, sla, tick]);
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-semibold">Daftar LS</h3>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {stages.map(s => (
          <button key={s.stage} onClick={() => setStage(stage === s.stage ? "" : s.stage)}
            className={`shrink-0 rounded-xl border px-3 py-2 text-left ${glass} ${stage === s.stage ? "!border-emerald-400/70" : ""}`}>
            <div className="text-xs text-slate-400">{s.stage}</div><div className="text-xl font-semibold">{s.count}</div>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className={inputCls + " flex-1"} placeholder="Cari LS, PI, atau customer…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className={inputCls + " sm:w-44"} value={sla} onChange={e => setSla(e.target.value)}>
          <option value="">Semua SLA</option><option value="ok">Aman</option><option value="warning">Hampir</option><option value="breach">Lewat</option>
        </select>
        <label className="flex items-center gap-2 rounded border bg-white px-3 py-2 text-sm">
          <input type="checkbox" checked={today} onChange={e => setToday(e.target.checked)} /> Hari ini saja
        </label>
      </div>
      <LsList rows={rows} open={open} />
    </section>
  );
}


function CreateLsForm({ token, onClose, onSaved, defaultOfficer }: { token: string; onClose: () => void; onSaved: (id: number) => void; defaultOfficer: string }) {
  const [form, setForm] = useState({ ls_number: "", pi_number: "", customer: "", commodity: "", weight_kg: "", destination: "", officer: defaultOfficer });
  const [docs, setDocs] = useState("Invoice, Packing List, Sertifikat Asal");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (key: keyof typeof form, value: string) => setForm(old => ({ ...old, [key]: value }));
  const submit = async (e: import("react").FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const result = await api<{ id: number }>("/api/ls", token, { method: "POST", body: {
        ...form, weight_kg: Number(form.weight_kg), documents: docs.split(",").map(x => x.trim()).filter(Boolean)
      }});
      onSaved(result.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const field = (key: keyof typeof form, label: string, placeholder = label, type = "text") => (
    <label className="block space-y-1 text-sm"><span className="font-medium text-slate-700">{label}</span>
      <input required type={type} min={type === "number" ? "1" : undefined} className={inputCls} value={form[key]} onChange={e => change(key, e.target.value)} placeholder={placeholder} />
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-3" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between"><div><h3 className="text-lg font-bold">Input Data LS Baru</h3><p className="text-xs text-slate-500">Data akan disimpan ke PostgreSQL dan masuk tahap Pengajuan.</p></div>
          <button type="button" onClick={onClose} className="text-2xl text-slate-500">×</button></div>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("ls_number", "Nomor LS")}
          {field("pi_number", "Nomor PI")}
          {field("customer", "Nama Customer")}
          {field("commodity", "Komoditas")}
          {field("weight_kg", "Berat (kg)", "Masukkan berat dalam kg", "number")}
          {field("destination", "Negara / Tujuan")}
          <div className="sm:col-span-2">{field("officer", "Petugas / Surveyor")}</div>
          <label className="block space-y-1 text-sm sm:col-span-2"><span className="font-medium text-slate-700">Dokumen yang harus diverifikasi (pisahkan dengan koma)</span>
            <input className={inputCls} value={docs} onChange={e => setDocs(e.target.value)} required /></label>
        </div>
        {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded border px-4 py-2 text-sm">Batal</button>
          <button disabled={busy} className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan ke Database"}</button></div>
      </form>
    </div>
  );
}
