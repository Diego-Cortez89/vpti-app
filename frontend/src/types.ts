export type User = { id?: number; username: string; full_name: string; role: string; active?: boolean };
export type Sla = { status: "ok" | "warning" | "breach"; elapsed_h: number; limit_h: number; pct: number } | null;
export type LS = {
  id: number; ls_number: string; pi_number: string; customer: string; commodity: string; stage: string;
  officer: string; submitted_at: string; due_at: string; issued_at: string | null; stage_entered_at: string | null;
  weight_kg: number; destination: string; version: number; overdue: boolean; sla: Sla;
};
export type Rev = {
  id: number; ls_id: number; ls_number?: string; customer?: string; field: string; old: string; new: string;
  reason: string | null; status: string; requested_by: string; requested_at: string | null;
  decided_by: string | null; decision_note: string | null;
};
export type Detail = LS & {
  prev_stage: string | null;
  documents: { id: number; name: string; status: string; note: string | null; verified_by: string | null }[];
  inspections: { kind: string; inspector: string; inspected_at: string; result: string; notes: string | null }[];
  revisions: Rev[];
  history: { from_stage: string | null; to_stage: string; by_user: string; note: string | null; at: string }[];
  versions: { version: number; snapshot: Record<string, string | number>; changed_by: string; reason: string | null; at: string }[];
  attachments: { id: number; kind: string; filename: string; size: number; uploaded_by: string; uploaded_at: string }[];
  available_actions: string[]; can_verify_docs: boolean; can_revise: boolean; can_upload: boolean;
};
export type Summary = {
  total: number; today: number; issued_today: number; overdue: number; pending_approval: number; pending_revisions: number;
  sla: { ok: number; warning: number; breach: number }; stages: { stage: string; count: number }[];
};
export type Notif = { id: number; message: string; ls_id: number | null; level: string; at: string; read: boolean };
