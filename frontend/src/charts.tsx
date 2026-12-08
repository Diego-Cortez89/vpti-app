export type Pt = [number, number];

/** Kurva halus (Catmull-Rom -> Bezier); kontrol y dijepit agar tidak menembus dasar grafik. */
export function smooth(pts: Pt[], H: number): string {
  if (pts.length < 2) return "";
  const cl = (y: number) => Math.max(0, Math.min(H, y));
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${cl(p1[1] + (p2[1] - p0[1]) / 6)} ${p2[0] - (p3[0] - p1[0]) / 6},${cl(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

const toPts = (values: number[], W: number, H: number, max: number, top: number, bottom: number): Pt[] =>
  values.map((v, i) => [i * (W / Math.max(values.length - 1, 1)), H - bottom - (v / max) * (H - top - bottom)] as Pt);

export function Spark({ values, color, id }: { values: number[]; color: string; id: string }) {
  const W = 300, H = 56, max = Math.max(1, ...values);
  const line = smooth(toPts(values, W, H, max, 10, 3), H);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute bottom-3 left-5 right-5 h-12 w-[calc(100%-2.5rem)]">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity=".35" /><stop offset="100%" stopColor={color} stopOpacity="0" />
      </linearGradient></defs>
      {line && <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} />}
      {line && <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export type Series = { name: string; color: string; values: number[] };

export function AreaChart({ series, labels, idp }: { series: Series[]; labels: string[]; idp: string }) {
  const W = 900, H = 240;
  const max = Math.max(4, ...series.flatMap(s => s.values));
  return (
    <div>
      <div className="relative h-60">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <defs>{series.map((s, i) => (
            <linearGradient key={i} id={`${idp}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity=".38" /><stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>))}</defs>
          {[0, 1, 2, 3].map(i => (
            <line key={i} x1="0" x2={W} y1={(H / 4) * i + 1} y2={(H / 4) * i + 1} stroke="rgba(148,163,184,.25)" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
          ))}
          {series.map((s, i) => {
            const line = smooth(toPts(s.values, W, H, max, 12, 2), H);
            return line ? (
              <g key={i}>
                <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${idp}-${i})`} />
                <path d={line} fill="none" stroke={s.color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
              </g>) : null;
          })}
        </svg>
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-slate-500">{labels.map((l, i) => <span key={i}>{l}</span>)}</div>
    </div>
  );
}

export type Seg = { value: number; color: string };

export function Donut({ segs, center, sub }: { segs: Seg[]; center: string; sub: string }) {
  const R = 58, C = 2 * Math.PI * R, total = segs.reduce((a, s) => a + s.value, 0) || 1;
  let offset = 0;
  return (
    <div className="relative mx-auto h-40 w-40">
      <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
        <circle cx="75" cy="75" r={R} fill="none" stroke="rgba(148,163,184,.15)" strokeWidth="14" />
        {segs.filter(s => s.value > 0).map((s, i) => {
          const len = (s.value / total) * C;
          const el = <circle key={i} cx="75" cy="75" r={R} fill="none" stroke={s.color} strokeWidth="14"
            strokeDasharray={`${Math.max(len - 2, 0)} ${C}`} strokeDashoffset={-offset} />;
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <div className="text-2xl font-bold">{center}</div>
        <div className="text-[11px] text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
