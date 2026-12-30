import { useEffect, useState } from "react";
import { api, download } from "./api";
import type { LS, Rev, Summary, User } from "./types";
import { Badge, Btn, Card, FIELD_LABEL, SlaPill, STAGE_COLOR, fmt, inputCls } from "./ui";

type P = { token: string; user: User; open: (id: number) => void; tick: number };

export function LsList({ rows, open }: { rows: LS[]; open: (id: number) => void }) {
  if (!rows.length) return <p className="text-center text-slate-500 py-8">Tidak ada data.</p>;
  return (
    <>
      <div className="hidden md:block bg-white rounded-xl shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="p-3">LS</th><th>Customer</th><th>Tahap</th><th>SLA tahap</th><th>Petugas</th><th>Target</th></tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className="border-t hover:bg-slate-50 cursor-pointer" onClick={() => open(r.id)}>
                <td className="p-3"><div className="font-medium">{r.ls_number}</div><div className="text-xs text-slate-500">{r.pi_number}</div></td>
                <td>{r.customer}</td><td><Badge s={r.stage} /></td><td><SlaPill sla={r.sla} /></td><td>{r.officer}</td>
                <td className={r.overdue ? "text-red-600 font-medium" : ""}>{fmt(r.due_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="md:hidden space-y-2">
        {rows.map(r => (
          <div key={r.id} className="bg-white rounded-xl shadow-sm p-3 space-y-1" onClick={() => open(r.id)}>
            <div className="flex justify-between"><span className="font-semibold">{r.ls_number}</span><Badge s={r.stage} /></div>
            <div className="text-sm text-slate-600">{r.customer} • {r.pi_number}</div>
            <div className="flex justify-between items-center"><SlaPill sla={r.sla} /><span className={`text-xs ${r.overdue ? "text-red-600" : "text-slate-500"}`}>Target: {fmt(r.due_at)}</span></div>
          </div>
        ))}
      </div>
    </>
  );
}

export function Approvals({ token, user, open, tick }: P) {
  const [ls, setLs] = useState<LS[]>([]);
  const [revs, setRevs] = useState<Rev[]>([]);
  useEffect(() => {
    api<LS[]>("/api/ls?stage=Menunggu%20Approval", token).then(setLs).catch(() => {});
    api<Rev[]>("/api/revisions?status=Diajukan", token).then(setRevs).catch(() => {});
  }, [token, tick]);
  const can = ["supervisor", "admin"].includes(user.role);
  return (
    <div className="space-y-5">
      {!can && <p className="text-sm bg-amber-50 text-amber-800 rounded px-3 py-2">Anda hanya dapat melihat antrian. Persetujuan dilakukan supervisor/admin.</p>}
      <section>
        <h2 className="font-semibold mb-2">Penerbitan LS menunggu approval ({ls.length})</h2>
        <LsList rows={ls} open={open} />
      </section>
      <section>
        <h2 className="font-semibold mb-2">Revisi data menunggu persetujuan ({revs.length})</h2>
        {!revs.length && <p className="text-center text-slate-500 py-6">Tidak ada revisi pending.</p>}
        <div className="space-y-2">
          {revs.map(r => (
            <div key={r.id} onClick={() => open(r.ls_id)} className="bg-white rounded-xl shadow-sm p-3 cursor-pointer hover:bg-slate-50">
              <div className="flex justify-between"><b>{r.ls_number}</b><span className="text-xs text-slate-500">{fmt(r.requested_at)}</span></div>
              <div className="text-sm">{r.customer} • {FIELD_LABEL[r.field] ?? r.field}: {r.old} → <b>{r.new}</b></div>
              <div className="text-xs text-slate-500">{r.reason} • oleh {r.requested_by}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

type SlaOv = { stages: { stage: string; limit_h: number; ok: number; warning: number; breach: number }[]; items: LS[] };
export function SlaPage({ token, user, open, tick }: P) {
  const [d, setD] = useState<SlaOv | null>(null);
  const [msg, setMsg] = useState("");
  const load = () => api<SlaOv>("/api/sla/overview", token).then(setD).catch(() => {});
  useEffect(() => { load(); }, [token, tick]);
  const scan = async () => {
    const r = await api<{ created: number }>("/api/sla/scan", token, { method: "POST" });
    setMsg(`Scan selesai: ${r.created} notifikasi baru`); load();
  };
  if (!d) return <p>Memuat…</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="font-semibold">Monitoring SLA per tahap</h2>
        {["supervisor", "admin"].includes(user.role) && <Btn tone="ghost" onClick={scan}>Scan SLA sekarang</Btn>}
      </div>
      {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {d.stages.map(s => {
          const tot = s.ok + s.warning + s.breach || 1;
          return (
            <div key={s.stage} className="bg-white rounded-xl shadow-sm p-3 space-y-2">
              <div className="flex justify-between"><span className={`text-xs px-2 py-0.5 rounded-full ${STAGE_COLOR[s.stage]}`}>{s.stage}</span><span className="text-xs text-slate-500">batas {s.limit_h} jam</span></div>
              <div className="flex h-2 rounded overflow-hidden bg-slate-100">
                <div className="bg-emerald-500" style={{ width: `${(s.ok / tot) * 100}%` }} />
                <div className="bg-amber-400" style={{ width: `${(s.warning / tot) * 100}%` }} />
                <div className="bg-red-500" style={{ width: `${(s.breach / tot) * 100}%` }} />
              </div>
              <div className="text-xs text-slate-600">Aman {s.ok} • Hampir {s.warning} • Lewat {s.breach}</div>
            </div>
          );
        })}
      </div>
      <h3 className="font-semibold">LS yang hampir / melewati SLA ({d.items.length})</h3>
      <LsList rows={d.items} open={open} />
    </div>
  );
}

type Stats = {
  total: number; issued: number; avg_cycle_hours: number; sla_compliance: number | null;
  throughput: { date: string; submitted: number; issued: number }[];
  by_officer: { officer: string; total: number; issued: number; breach: number }[];
  top_customers: { customer: string; count: number }[];
};
export function Reports({ token, tick }: P) {
  const [s, setS] = useState<Stats | null>(null);
  const [stage, setStage] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { api<Stats>("/api/stats", token).then(setS).catch(() => {}); }, [token, tick]);
  const exp = (ext: "xlsx" | "pdf") => {
    const p = new URLSearchParams();
    if (stage) p.set("stage", stage);
    if (from) p.set("date_from", from);
    if (to) p.set("date_to", to);
    download(`/api/reports/ls.${ext}?${p}`, token, `laporan-ls.${ext}`).catch(e => setErr((e as Error).message));
  };
  if (!s) return <p>Memuat…</p>;
  const max = Math.max(1, ...s.throughput.flatMap(t => [t.submitted, t.issued]));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card label="Total LS" value={s.total} />
        <Card label="LS terbit" value={s.issued} tone="text-emerald-600" />
        <Card label="Rata-rata proses (jam)" value={s.avg_cycle_hours} tone="text-blue-700" />
        <Card label="Kepatuhan target" value={s.sla_compliance === null ? "-" : `${s.sla_compliance}%`} tone="text-indigo-700" />
      </div>
      <div className="bg-white rounded-xl shadow-sm p-4">
        <div className="flex justify-between mb-2"><h3 className="font-semibold">Tren 14 hari</h3>
          <span className="text-xs text-slate-500"><span className="inline-block w-2 h-2 bg-blue-600 mr-1" />Masuk <span className="inline-block w-2 h-2 bg-emerald-500 mx-1 ml-3" />Terbit</span></div>
        <div className="flex items-end gap-1 h-36">
          {s.throughput.map(t => (
            <div key={t.date} className="flex-1 flex flex-col items-center justify-end h-full">
              <div className="flex items-end gap-px h-28 w-full justify-center">
                <div className="bg-blue-600 w-1/2 rounded-t" style={{ height: `${(t.submitted / max) * 100}%` }} title={`Masuk ${t.submitted}`} />
                <div className="bg-emerald-500 w-1/2 rounded-t" style={{ height: `${(t.issued / max) * 100}%` }} title={`Terbit ${t.issued}`} />
              </div>
              <div className="text-[9px] text-slate-500 mt-1">{t.date.slice(8)}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        <div className="bg-white rounded-xl shadow-sm p-4 overflow-x-auto">
          <h3 className="font-semibold mb-2">Kinerja petugas</h3>
          <table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Petugas</th><th>Total</th><th>Terbit</th><th>SLA lewat</th></tr></thead>
            <tbody>{s.by_officer.map(o => <tr key={o.officer} className="border-t"><td className="py-1">{o.officer}</td><td>{o.total}</td><td>{o.issued}</td><td className={o.breach ? "text-red-600" : ""}>{o.breach}</td></tr>)}</tbody></table>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-4">
          <h3 className="font-semibold mb-2">Top customer</h3>
          {s.top_customers.map(c => <div key={c.customer} className="flex justify-between text-sm border-t py-1"><span>{c.customer}</span><b>{c.count}</b></div>)}
        </div>
      </div>
      <div className="bg-white rounded-xl shadow-sm p-4 space-y-2">
        <h3 className="font-semibold">Ekspor laporan</h3>
        <div className="grid sm:grid-cols-4 gap-2">
          <select className={inputCls} value={stage} onChange={e => setStage(e.target.value)}>
            <option value="">Semua tahap</option>
            {Object.keys(STAGE_COLOR).map(x => <option key={x}>{x}</option>)}
          </select>
          <input type="date" className={inputCls} value={from} onChange={e => setFrom(e.target.value)} />
          <input type="date" className={inputCls} value={to} onChange={e => setTo(e.target.value)} />
          <div className="flex gap-2"><Btn onClick={() => exp("xlsx")}>Excel</Btn><Btn tone="ghost" onClick={() => exp("pdf")}>PDF</Btn></div>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </div>
  );
}

type Audit = { user: string; action: string; entity: string | null; entity_id: number | null; detail: string | null; at: string };

type RegistrationRow = { id:number; username:string; business_type:string; company_name:string; nib:string; npwp:string; api_type:string; province:string; city:string; company_address:string; company_email:string; company_phone:string; pic_name:string; pic_email:string; pic_phone:string; status:string; created_at:string; documents:{id:number;kind:string;filename:string;size:number}[] };
function RegistrationQueue({ token }: { token:string }) {
  const [rows,setRows] = useState<RegistrationRow[]>([]);
  const [err,setErr] = useState("");
  const load = () => api<RegistrationRow[]>("/api/registrations",token).then(setRows).catch(e=>setErr((e as Error).message));
  useEffect(()=>{load();},[token]);
  const downloadDoc = async (id:number,name:string) => {
    try {
      const r = await fetch(`/api/registration-documents/${id}`,{headers:{Authorization:`Bearer ${token}`}});
      if(!r.ok) throw new Error("Gagal mengunduh dokumen");
      const blob = await r.blob(), url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
    } catch(e) { setErr((e as Error).message); }
  };
  const decide = async (id:number,status:"Disetujui"|"Ditolak") => {
    const note = status === "Ditolak" ? prompt("Alasan penolakan (minimal 5 karakter):") : (prompt("Catatan verifikasi (opsional):") ?? "");
    if (note === null) return;
    try { await api(`/api/registrations/${id}`,token,{method:"PATCH",body:{status,note}}); load(); }
    catch(e) { setErr((e as Error).message); }
  };
  return <section className="rounded-xl border border-white/10 bg-white/5 p-4 space-y-3">
    <div className="flex items-center justify-between"><div><h3 className="font-semibold">Pendaftaran perusahaan</h3><p className="text-xs text-slate-400">Verifikasi data sebelum mengaktifkan akun pengguna.</p></div><Btn tone="ghost" onClick={load}>Muat ulang</Btn></div>
    {err && <p className="text-sm text-red-600">{err}</p>}
    {!rows.length && <p className="py-4 text-center text-sm text-slate-400">Belum ada pendaftaran atau data tidak dapat dimuat.</p>}
    <div className="space-y-3">{rows.map(r=><div key={r.id} className="rounded-lg border border-white/10 bg-slate-950/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><b>{r.company_name}</b><div className="text-xs text-slate-400">{r.business_type} • {r.api_type} • NIB {r.nib}</div></div><span className={r.status==="Disetujui"?"text-xs text-emerald-300":r.status==="Ditolak"?"text-xs text-rose-300":"text-xs text-amber-300"}>{r.status}</span></div>
      <div className="mt-2 grid gap-1 text-xs text-slate-300 sm:grid-cols-2"><div>NPWP: {r.npwp}</div><div>Lokasi: {r.city}, {r.province}</div><div>Email perusahaan: {r.company_email}</div><div>Telepon: {r.company_phone}</div><div>PIC: {r.pic_name} ({r.pic_email})</div><div>Akun: {r.username}</div><div className="sm:col-span-2">Alamat: {r.company_address}</div><div className="sm:col-span-2">Dokumen: {r.documents?.map(d=><button key={d.id} type="button" onClick={()=>downloadDoc(d.id,d.filename)} className="mr-2 text-emerald-300 underline">{d.kind}: {d.filename} ({Math.ceil(d.size/1024)} KB)</button>)}</div></div>
      {r.status==="Menunggu Verifikasi" && <div className="mt-3 flex gap-2"><Btn tone="ok" onClick={()=>decide(r.id,"Disetujui")}>Setujui & aktifkan akun</Btn><Btn tone="danger" onClick={()=>decide(r.id,"Ditolak")}>Tolak</Btn></div>}
    </div>)}</div>
  </section>;
}

export function Admin({ token, user }: P) {
  const [users, setUsers] = useState<User[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [f, setF] = useState({ username: "", full_name: "", role: "verifikator", password: "" });
  const [err, setErr] = useState("");
  const isAdmin = user.role === "admin";
  const load = () => {
    if (isAdmin) api<User[]>("/api/users", token).then(setUsers).catch(() => {});
    api<Audit[]>("/api/audit?limit=60", token).then(setAudit).catch(() => {});
  };
  useEffect(load, [token]);
  const call = async (fn: () => Promise<unknown>) => {
    setErr("");
    try { await fn(); load(); } catch (e) { setErr((e as Error).message); }
  };
  const patch = (id: number, body: object) => call(() => api(`/api/users/${id}`, token, { method: "PATCH", body }));
  return (
    <div className="space-y-5">
      {user.role === "admin" ? <RegistrationQueue token={token} /> : null}
      {err && <p className="text-sm bg-red-50 text-red-700 rounded px-3 py-2">{err}</p>}
      {isAdmin && (
        <section className="bg-white rounded-xl shadow-sm p-4 space-y-3">
          <h3 className="font-semibold">Manajemen user</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr><th>User</th><th>Nama</th><th>Role</th><th>Aktif</th><th></th></tr></thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id} className="border-t">
                    <td className="py-1">{u.username}</td><td>{u.full_name}</td>
                    <td><select className="border rounded px-1" value={u.role} onChange={e => patch(u.id!, { role: e.target.value })}>
                      {["admin", "supervisor", "verifikator", "viewer"].map(r => <option key={r}>{r}</option>)}</select></td>
                    <td><input type="checkbox" checked={!!u.active} onChange={e => patch(u.id!, { active: e.target.checked })} /></td>
                    <td><button className="text-blue-700 text-xs underline" onClick={() => { const p = prompt("Password baru (min. 8, huruf+angka):"); if (p) patch(u.id!, { password: p }); }}>Reset password</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid sm:grid-cols-5 gap-2">
            <input className={inputCls} placeholder="username" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} />
            <input className={inputCls} placeholder="Nama lengkap" value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} />
            <select className={inputCls} value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{["admin", "supervisor", "verifikator", "viewer"].map(r => <option key={r}>{r}</option>)}</select>
            <input className={inputCls} type="password" placeholder="password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
            <Btn onClick={() => call(async () => { await api("/api/users", token, { method: "POST", body: f }); setF({ ...f, username: "", full_name: "", password: "" }); })}>Tambah user</Btn>
          </div>
        </section>
      )}
      <section className="bg-white rounded-xl shadow-sm p-4 overflow-x-auto">
        <h3 className="font-semibold mb-2">Audit log (60 terakhir)</h3>
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500"><tr><th>Waktu</th><th>User</th><th>Aksi</th><th>Objek</th><th>Detail</th></tr></thead>
          <tbody>{audit.map((a, i) => (
            <tr key={i} className="border-t"><td className="py-1 whitespace-nowrap">{fmt(a.at)}</td><td>{a.user}</td><td className="font-medium">{a.action}</td><td>{a.entity ? `${a.entity} #${a.entity_id ?? ""}` : "-"}</td><td className="text-slate-500">{a.detail}</td></tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}
