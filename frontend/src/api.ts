export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

type Opts = { method?: string; body?: unknown; form?: FormData };

async function raw(path: string, token: string, o: Opts): Promise<Response> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  let body: BodyInit | undefined;
  if (o.form) body = o.form;
  else if (o.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(o.body); }
  const r = await fetch(path, { method: o.method ?? "GET", headers, body });
  if (r.status === 401) { sessionStorage.clear(); location.reload(); }
  if (!r.ok) {
    let msg = `Error ${r.status}`;
    try {
      const j = await r.json();
      msg = typeof j.detail === "string" ? j.detail : Array.isArray(j.detail) ? j.detail.map((d: { msg: string }) => d.msg).join("; ") : msg;
    } catch { /* abaikan */ }
    throw new ApiError(r.status, msg);
  }
  return r;
}

export async function api<T>(path: string, token: string, o: Opts = {}): Promise<T> {
  return (await raw(path, token, o)).json() as Promise<T>;
}

export async function download(path: string, token: string, filename: string) {
  const blob = await (await raw(path, token, {})).blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
