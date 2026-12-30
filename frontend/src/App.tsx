import { useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { Dashboard } from "./Dashboard";
import Register from "./Register";
import DetailModal from "./Detail";
import { I } from "./icons";
import { Admin, Approvals, Reports, SlaPage } from "./pages";
import type { Notif, User } from "./types";
import { fmt, inputCls } from "./ui";

type Icon = (p: { className?: string }) => ReactNode;
const NAV: { group: string; items: { id: string; label: string; icon: Icon; roles?: string[] }[] }[] = [
  { group: "OVERVIEW", items: [{ id: "dash", label: "Dashboard", icon: I.Grid }] },
  { group: "OPERASIONAL", items: [{ id: "approve", label: "Persetujuan", icon: I.Check }, { id: "sla", label: "Monitoring SLA", icon: I.Clock }] },
  { group: "ANALISIS", items: [{ id: "report", label: "Laporan", icon: I.Bars }] },
  { group: "SISTEM", items: [{ id: "admin", label: "Admin & Audit", icon: I.Shield, roles: ["admin", "supervisor"] }] },
];
const TITLE: Record<string, [string, string]> = {
  dash: ["Dashboard", "Ringkasan aktivitas dan penerbitan Laporan Surveyor"],
  approve: ["Persetujuan", "Antrian penerbitan LS dan revisi data"],
  sla: ["Monitoring SLA", "Batas waktu tiap tahap dan LS yang perlu perhatian"],
  report: ["Laporan", "Statistik kinerja dan ekspor data"],
  admin: ["Admin & Audit", "Manajemen pengguna dan jejak aktivitas"],
};

const Logo = () => (
  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-sm font-bold text-slate-900">LS</div>
);

function Login({ onLogin, onRegister }: { onLogin: (t: string, u: User) => void; onRegister: () => void }) {
  const [username, setU] = useState("admin");
  const [password, setP] = useState("");
  const [err, setErr] = useState("");
  const submit = async () => {
    const r = await fetch("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username, password }),
    });
    if (r.status === 401) return setErr("Username atau password salah");
    if (r.status === 429) return setErr("Terlalu banyak percobaan gagal. Coba lagi dalam 5 menit.");
    if (!r.ok) return setErr(`Server bermasalah (kode ${r.status}). Pastikan backend berjalan.`);
    const d = await r.json();
    onLogin(d.access_token, d.user);
  };
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm space-y-3 rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Logo />
          <div><div className="font-bold">VPTI LS</div><div className="text-[10px] tracking-[.2em] text-slate-400">MONITORING SYSTEM</div></div>
        </div>
        <input className={inputCls} value={username} onChange={e => setU(e.target.value.trim())} placeholder="Username" />
        <input className={inputCls} type="password" value={password} onChange={e => setP(e.target.value)} onKeyDown={e => e.key === "Enter" && submit()} placeholder="Password" />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button onClick={submit} className="w-full rounded-lg bg-emerald-500 py-2 font-semibold text-slate-900">Masuk</button>
        <div className="text-center text-xs text-slate-400">Belum memiliki akun? <button onClick={onRegister} className="font-semibold text-emerald-300 underline">Daftar perusahaan</button></div>
      </div>
    </div>
  );
}

function Bell({ token, open }: { token: string; open: (id: number) => void }) {
  const [n, setN] = useState<{ unread: number; items: Notif[] }>({ unread: 0, items: [] });
  const [show, setShow] = useState(false);
  const load = () => api<{ unread: number; items: Notif[] }>("/api/notifications", token).then(setN).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [token]);
  const color: Record<string, string> = { info: "border-sky-400", warning: "border-amber-400", danger: "border-rose-500" };
  return (
    <div className="relative">
      <button onClick={() => { setShow(!show); load(); }} className="relative grid h-9 w-11 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-300">
        <I.Bell className="h-4 w-4" />
        {n.unread > 0 && <span className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{n.unread}</span>}
      </button>
      {show && (
        <div className="absolute right-0 z-50 mt-2 max-h-96 w-80 max-w-[90vw] overflow-auto rounded-xl border bg-white shadow-xl">
          <div className="flex justify-between border-b px-3 py-2 text-sm">
            <b>Notifikasi</b>
            <button className="text-xs text-blue-700" onClick={() => api("/api/notifications/read-all", token, { method: "POST" }).then(load)}>Tandai semua dibaca</button>
          </div>
          {!n.items.length && <p className="p-3 text-sm text-slate-400">Tidak ada notifikasi</p>}
          {n.items.map(i => (
            <div key={i.id} className={`cursor-pointer border-b border-l-4 px-3 py-2 text-sm hover:bg-slate-50 ${color[i.level] ?? ""} ${i.read ? "opacity-60" : ""}`}
              onClick={() => { api(`/api/notifications/${i.id}/read`, token, { method: "POST" }).then(load); if (i.ls_id) { open(i.ls_id); setShow(false); } }}>
              <div>{i.message}</div><div className="text-[11px] text-slate-500">{fmt(i.at)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(sessionStorage.getItem("token") ?? "");
  const [user, setUser] = useState<User | null>(JSON.parse(sessionStorage.getItem("user") ?? "null"));
  const [tab, setTab] = useState("dash");
  const [detail, setDetail] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [registering, setRegistering] = useState(window.location.pathname === "/register");

  if (!token || !user)
    return registering ? <Register onBack={() => { history.pushState({}, "", "/"); setRegistering(false); }} /> : <Login onRegister={() => { history.pushState({}, "", "/register"); setRegistering(true); }} onLogin={(t, u) => { sessionStorage.setItem("token", t); sessionStorage.setItem("user", JSON.stringify(u)); setToken(t); setUser(u); }} />;

  const logout = () => { sessionStorage.clear(); location.reload(); };
  const P = { token, user, open: setDetail, tick };
  const [title, subtitle] = TITLE[tab];
  const wide = collapsed ? "lg:w-[76px]" : "lg:w-64";

  return (
    <div className="flex min-h-screen">
      {drawer && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setDrawer(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-white/10 bg-[#0a111c] transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${wide} ${drawer ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-5">
          <div className="flex items-center gap-3 overflow-hidden"><Logo />
            {!collapsed && <div><div className="font-bold leading-tight">VPTI LS</div><div className="text-[10px] tracking-[.2em] text-slate-400">MONITORING SYSTEM</div></div>}
          </div>
          <button onClick={() => setCollapsed(!collapsed)} className="hidden text-slate-500 lg:block"><I.Collapse className="h-4 w-4" /></button>
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {NAV.map(g => {
            const items = g.items.filter(i => !i.roles || i.roles.includes(user.role));
            if (!items.length) return null;
            return (
              <div key={g.group}>
                {!collapsed && <div className="mb-2 px-2 text-[10px] tracking-[.25em] text-slate-500">{g.group}</div>}
                {items.map(i => {
                  const on = tab === i.id, Ic = i.icon;
                  return (
                    <button key={i.id} onClick={() => { setTab(i.id); setDrawer(false); }}
                      className={`mb-1 flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-sm ${on ? "border-emerald-400/30 bg-emerald-400/10 font-semibold text-emerald-300" : "border-transparent text-slate-300 hover:bg-white/5"}`}>
                      <Ic className="h-4 w-4 shrink-0" />
                      {!collapsed && <><span className="flex-1 text-left">{i.label}</span>{on && <i className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}</>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-500 text-sm font-bold text-slate-900">{user.full_name.charAt(0)}</div>
            {!collapsed && <><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{user.full_name}</div><div className="text-xs text-slate-500">{user.role}</div></div>
              <button onClick={logout} title="Keluar" className="text-slate-400"><I.Logout className="h-4 w-4" /></button></>}
          </div>
          {!collapsed && <div className="mt-3 text-[9px] tracking-[.2em] text-slate-600">VPTI • LS MONITORING</div>}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0a111c]/85 px-4 py-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3">
            <button onClick={() => setDrawer(true)} className="text-slate-300 lg:hidden"><I.Menu /></button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold">{title}</h1>
                <span className="hidden rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-emerald-300 sm:inline">LIVE WORKSPACE</span>
              </div>
              <p className="hidden text-xs text-slate-400 sm:block">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Bell token={token} open={setDetail} />
            <div className="hidden border-l border-white/10 pl-4 text-right sm:block">
              <div className="text-sm font-semibold">{user.full_name}</div><div className="text-[11px] text-slate-500">{user.role}</div>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
          {tab === "dash" && <Dashboard {...P} />}
          {tab === "approve" && <Approvals {...P} />}
          {tab === "sla" && <SlaPage {...P} />}
          {tab === "report" && <Reports {...P} />}
          {tab === "admin" && <Admin {...P} />}
        </main>
      </div>
      {detail !== null && <DetailModal id={detail} token={token} user={user} onClose={() => setDetail(null)} onChanged={() => setTick(x => x + 1)} />}
    </div>
  );
}
