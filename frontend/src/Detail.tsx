import { useEffect, useState, type ReactNode } from "react";
import { api, download } from "./api";
import type { Detail, User } from "./types";
import { ACTION_LABEL, FIELD_LABEL, FLOW, Badge, Box, Btn, Empty, Row, Section, SlaPill, fmt, inputCls } from "./ui";

type Props = { id: number; token: string; user: User; onClose: () => void; onChanged: () => void };
const NOTE_REQUIRED = ["complete_physical", "submit_field_report", "reject_issue"];

export default function DetailModal({ id, token, user, onClose, onChanged }: Props) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState("Sesuai");
  const [rf, setRf] = useState("weight_kg");
  const [rv, setRv] = useState("");
  const [rr, setRr] = useState("");
  const [decNote, setDecNote] = useState("");

  const load = () => api<Detail>(`/api/ls/${id}`, token).then(setD).catch(e => setErr((e as Error).message));
  useEffect(() => { load(); }, [id]);

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setErr(""); setOk("");
    try {
      const r = (await fn()) as { message?: string } | undefined;
      setOk(r?.message ?? "Berhasil");
      after?.();
      await load();
      onChanged();
    } catch (e) { setErr((e as Error).message); }
  };

  if (!d) return <Shell onClose={onClose}>{err ? <p className="text-red-600">{err}</p> : <p>Memuat…</p>}</Shell>;

  const effective = d.stage === "Revisi" ? d.prev_stage ?? "" : d.stage;
  const idx = FLOW.indexOf(effective);
  const pendingRev = d.revisions.find(r => r.status === "Diajukan");
  const canDecide = pendingRev && ["supervisor", "admin"].includes(user.role);

  return (
    <Shell onClose={onClose}>
      <div>
        <h2 className="text-lg font-bold">{d.ls_number} <span className="text-xs font-normal text-slate-500">v{d.version}</span></h2>
        <p className="text-sm text-slate-500">{d.pi_number} • {d.customer} • {d.commodity} • {d.weight_kg} kg • {d.destination}</p>
      </div>
      <div className="flex flex-wrap gap-1">
        {FLOW.map((s, i) => (
          <span key={s} className={`text-[11px] px-2 py-0.5 rounded ${i === idx ? "bg-blue-700 text-white" : i < idx ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-400"}`}>{s}</span>
        ))}
        {d.stage === "Revisi" && <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500 text-white">Sedang revisi</span>}
      </div>
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <Badge s={d.stage} /> <SlaPill sla={d.sla} /> <span>Petugas: {d.officer}</span>
        <span className={d.overdue ? "text-red-600 font-medium" : ""}>Target: {fmt(d.due_at)}</span>
        {d.issued_at && <span>Terbit: {fmt(d.issued_at)}</span>}
      </div>

      {err && <p className="text-sm bg-red-50 text-red-700 rounded px-3 py-2">{err}</p>}
      {ok && <p className="text-sm bg-emerald-50 text-emerald-700 rounded px-3 py-2">{ok}</p>}

      {d.available_actions.length > 0 && (
        <Section title="Aksi workflow">
          <div className="border rounded p-3 space-y-2 bg-slate-50">
            {d.available_actions.includes("complete_physical") && (
              <select className={inputCls} value={result} onChange={e => setResult(e.target.value)}>
                <option>Sesuai</option><option>Tidak Sesuai</option>
              </select>
            )}
            <textarea className={inputCls} rows={2} value={note} onChange={e => setNote(e.target.value)}
              placeholder={d.available_actions.some(a => NOTE_REQUIRED.includes(a)) ? "Catatan / laporan (wajib untuk aksi ini)" : "Catatan (opsional)"} />
            <div className="flex flex-wrap gap-2">
              {d.available_actions.map(a => (
                <Btn key={a} tone={a === "reject_issue" ? "danger" : a === "approve_issue" ? "ok" : "primary"}
                  onClick={() => {
                    if (a === "approve_issue" && !confirm("Setujui dan terbitkan LS ini?")) return;
                    run(() => api(`/api/ls/${id}/actions/${a}`, token, { method: "POST", body: { note, result } }), () => setNote(""));
                  }}>{ACTION_LABEL[a] ?? a}</Btn>
              ))}
            </div>
          </div>
        </Section>
      )}

      {pendingRev && (
        <Section title="Revisi menunggu persetujuan">
          <div className="border border-amber-300 bg-amber-50 rounded p-3 space-y-2 text-sm">
            <div><b>{FIELD_LABEL[pendingRev.field] ?? pendingRev.field}</b>: {pendingRev.old} → <b>{pendingRev.new}</b></div>
            <div className="text-slate-600">Alasan: {pendingRev.reason} • diajukan oleh {pendingRev.requested_by}</div>
            {canDecide && (
              <>
                <input className={inputCls} value={decNote} onChange={e => setDecNote(e.target.value)} placeholder="Catatan keputusan (wajib bila menolak)" />
                <div className="flex gap-2">
                  <Btn tone="ok" onClick={() => run(() => api(`/api/revisions/${pendingRev.id}/decide`, token, { method: "POST", body: { decision: "approve", note: decNote } }), () => setDecNote(""))}>Setujui revisi</Btn>
                  <Btn tone="danger" onClick={() => run(() => api(`/api/revisions/${pendingRev.id}/decide`, token, { method: "POST", body: { decision: "reject", note: decNote } }), () => setDecNote(""))}>Tolak revisi</Btn>
                </div>
              </>
            )}
          </div>
        </Section>
      )}

      <Section title="Dokumen">
        <Box>
          {d.documents.map(x => (
            <div key={x.id} className="px-3 py-2 text-sm space-y-1">
              <div className="flex justify-between gap-2 items-center">
                <span>{x.name}</span>
                <span className="flex items-center gap-2">
                  <span className={x.status === "Valid" ? "text-emerald-600" : x.status === "Ditolak" ? "text-red-600" : "text-slate-500"}>{x.status}</span>
                  {d.can_verify_docs && (
                    <>
                      <Btn tone="ok" onClick={() => run(() => api(`/api/ls/${id}/documents/${x.id}/verify`, token, { method: "POST", body: { status: "Valid", note: null } }))}>Valid</Btn>
                      <Btn tone="danger" onClick={() => {
                        const n = prompt("Alasan penolakan dokumen:");
                        if (n) run(() => api(`/api/ls/${id}/documents/${x.id}/verify`, token, { method: "POST", body: { status: "Ditolak", note: n } }));
                      }}>Tolak</Btn>
                    </>
                  )}
                </span>
              </div>
              {x.note && <div className="text-xs text-red-600">Catatan: {x.note}</div>}
            </div>
          ))}
        </Box>
      </Section>

      <Section title="Pemeriksaan">
        <Box>
          {d.inspections.length ? d.inspections.map((x, i) => (
            <Row key={i} a={<span>{x.kind} • {x.inspector}<div className="text-xs text-slate-500">{x.notes}</div></span>} b={`${x.result} (${fmt(x.inspected_at)})`} />
          )) : <Empty t="Belum ada" />}
        </Box>
      </Section>

      <Section title="Lampiran / bukti">
        <Box>
          {d.attachments.length ? d.attachments.map(a => (
            <div key={a.id} className="flex justify-between gap-2 px-3 py-2 text-sm">
              <button className="text-blue-700 underline text-left" onClick={() => download(`/api/attachments/${a.id}`, token, a.filename).catch(e => setErr((e as Error).message))}>{a.filename}</button>
              <span className="text-slate-500 text-xs text-right">{a.kind} • {(a.size / 1024).toFixed(0)} KB • {a.uploaded_by}</span>
            </div>
          )) : <Empty t="Belum ada lampiran" />}
          {d.can_upload && (
            <div className="px-3 py-2">
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="text-sm" onChange={e => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.append("file", f); fd.append("kind", "Bukti Pemeriksaan");
                run(() => api(`/api/ls/${id}/attachments`, token, { method: "POST", form: fd }));
                e.target.value = "";
              }} />
              <div className="text-xs text-slate-400">PDF/JPG/PNG, maks 5 MB</div>
            </div>
          )}
        </Box>
      </Section>

      <Section title="Riwayat revisi">
        <Box>
          {d.revisions.length ? d.revisions.map(r => (
            <Row key={r.id} a={<span>{FIELD_LABEL[r.field] ?? r.field}: {r.old} → {r.new}<div className="text-xs text-slate-500">{r.reason}{r.decision_note ? ` • ${r.decision_note}` : ""}</div></span>}
              b={<span>{r.status}<div className="text-xs">{r.requested_by}{r.decided_by ? ` → ${r.decided_by}` : ""}</div></span>} />
          )) : <Empty t="Tidak ada revisi" />}
        </Box>
        {d.can_revise && (
          <div className="mt-2 border rounded p-3 space-y-2">
            <div className="text-sm font-medium">Ajukan revisi data</div>
            <div className="flex gap-2">
              <select className={inputCls} value={rf} onChange={e => setRf(e.target.value)}>
                {Object.entries(FIELD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input className={inputCls} value={rv} onChange={e => setRv(e.target.value)} placeholder="Nilai baru" />
            </div>
            <input className={inputCls} value={rr} onChange={e => setRr(e.target.value)} placeholder="Alasan revisi (min. 5 karakter)" />
            <Btn tone="ghost" onClick={() => run(() => api(`/api/ls/${id}/revisions`, token, { method: "POST", body: { field: rf, new_value: rv, reason: rr } }), () => { setRv(""); setRr(""); })}>Ajukan ke supervisor</Btn>
          </div>
        )}
      </Section>

      <Section title="Versi data">
        <Box>
          {d.versions.map(v => (
            <Row key={v.version} a={<span>v{v.version} • {v.changed_by}<div className="text-xs text-slate-500">{v.reason}</div></span>}
              b={<span>{String(v.snapshot.weight_kg)} kg • {String(v.snapshot.destination)}<div className="text-xs">{fmt(v.at)}</div></span>} />
          ))}
        </Box>
      </Section>

      <Section title="Riwayat tahap (audit trail)">
        <Box>
          {d.history.map((h, i) => (
            <Row key={i} a={<span>{h.from_stage ?? "—"} → {h.to_stage}{h.note && <div className="text-xs text-slate-500">{h.note}</div>}</span>} b={<span>{h.by_user}<div className="text-xs">{fmt(h.at)}</div></span>} />
          ))}
        </Box>
      </Section>
    </Shell>
  );
}

function Shell({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-end sm:place-items-center z-20" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-3xl max-h-[92vh] overflow-auto rounded-t-2xl sm:rounded-xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} className="float-right text-slate-500 text-2xl leading-none">×</button>
        {children}
      </div>
    </div>
  );
}
