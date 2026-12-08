import { slaInfo } from "./sla";

export const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

export const LS_SELECT = "SELECT l.*, p.pi_number, p.customer, p.commodity FROM ls l JOIN pi p ON p.id = l.pi_id";

export function lsRow(l: any, now = new Date()) {
  return {
    id: l.id, ls_number: l.ls_number, pi_number: l.pi_number, customer: l.customer, commodity: l.commodity,
    stage: l.stage, officer: l.officer, submitted_at: iso(l.submitted_at), due_at: iso(l.due_at),
    issued_at: iso(l.issued_at), stage_entered_at: iso(l.stage_entered_at), weight_kg: l.weight_kg,
    destination: l.destination, version: l.version,
    overdue: l.stage !== "Terbit" && new Date(l.due_at) < now, sla: slaInfo(l, now),
  };
}
