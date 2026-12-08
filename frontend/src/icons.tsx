import type { ReactNode } from "react";

type P = { className?: string };
const mk = (d: ReactNode) => ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>{d}</svg>
);

export const I = {
  Grid: mk(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>),
  Check: mk(<><rect x="3" y="3" width="18" height="18" rx="3" /><path d="m8 12 3 3 5-6" /></>),
  Clock: mk(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  Bars: mk(<><path d="M4 20V10M10 20V4M16 20v-8M22 20H2" /></>),
  Shield: mk(<><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" /></>),
  ShieldCheck: mk(<><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></>),
  Bell: mk(<><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>),
  Logout: mk(<><path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9" /></>),
  Refresh: mk(<><path d="M20 11a8 8 0 0 0-14-4M4 4v4h4M4 13a8 8 0 0 0 14 4M20 20v-4h-4" /></>),
  Menu: mk(<><path d="M4 6h16M4 12h16M4 18h16" /></>),
  Collapse: mk(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>),
  Download: mk(<><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" /></>),
  List: mk(<><path d="M5 7h14M5 12h14M5 17h14" /></>),
  Pencil: mk(<><path d="m4 20 4-1 11-11a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></>),
  Alert: mk(<><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17h.01" /></>),
};
