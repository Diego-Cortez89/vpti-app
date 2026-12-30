import { useState, type FormEvent } from "react";
import { inputCls } from "./ui";

type Props = { onBack: () => void };
const initial = {
  username:"", password:"", business_type:"PT", company_name:"", nib:"", npwp:"", api_type:"API-U",
  province:"", city:"", company_address:"", postal_code:"", company_email:"", company_phone:"", fax:"",
  pic_name:"", pic_id:"", pic_email:"", pic_phone:""
};
export default function Register({ onBack }: Props) {
  const [f,setF] = useState(initial);
  const [nibFile,setNibFile] = useState<File|null>(null);
  const [npwpFile,setNpwpFile] = useState<File|null>(null);
  const [agree,setAgree] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState("");
  const change = (k:keyof typeof initial,v:string) => setF(old=>({...old,[k]:v}));
  const field = (key:keyof typeof initial,label:string,type="text",placeholder=label) => (
    <label className="block space-y-1 text-sm"><span className="font-medium text-slate-300">{label} *</span>
      <input className={inputCls} type={type} value={f[key]} onChange={e=>change(key,e.target.value)} placeholder={placeholder} required /></label>
  );
  const fileField = (label:string,file:File|null,set:(x:File|null)=>void) => (
    <label className="block rounded-xl border border-dashed border-slate-500/50 bg-white/5 p-4 text-sm">
      <span className="block font-semibold text-slate-200">{label} *</span>
      <span className="my-2 block text-xs text-slate-400">PDF, JPG, atau PNG • Maksimal 1 MB</span>
      <input className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-500 file:px-3 file:py-2 file:font-semibold file:text-slate-900" type="file" accept=".pdf,.jpg,.jpeg,.png" required onChange={e=>set(e.target.files?.[0]??null)} />
      <span className="mt-2 block truncate text-xs text-slate-400">{file?.name ?? "Belum ada dokumen dipilih"}</span>
    </label>
  );
  const submit = async (e:FormEvent) => {
    e.preventDefault(); setError(""); setSuccess("");
    if (!nibFile || !npwpFile) return setError("Dokumen NIB dan NPWP wajib diunggah.");
    if (!agree) return setError("Persetujuan layanan wajib dicentang.");
    const data = new FormData();
    Object.entries(f).forEach(([k,v])=>data.append(k,v));
    data.append("nib_file",nibFile); data.append("npwp_file",npwpFile);
    setBusy(true);
    try {
      const r = await fetch("/api/register",{method:"POST",body:data});
      const d = await r.json().catch(()=>({}));
      if (!r.ok) throw new Error(d.detail ?? "Pendaftaran gagal. Silakan coba kembali.");
      setSuccess(d.message ?? "Pendaftaran berhasil dikirim.");
      setF(initial); setNibFile(null); setNpwpFile(null); setAgree(false);
    } catch(e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  if (success) return <div className="mx-auto grid min-h-screen max-w-xl place-items-center p-5"><div className="w-full rounded-2xl border border-emerald-400/30 bg-white/5 p-7 text-center"><div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-400/15 text-2xl text-emerald-300">✓</div><h1 className="text-xl font-bold">Pendaftaran Terkirim</h1><p className="mt-3 text-sm text-slate-300">{success}</p><p className="mt-2 text-xs text-slate-400">Admin akan memeriksa data dan dokumen. Akun belum dapat digunakan sebelum diaktifkan.</p><button onClick={onBack} className="mt-6 rounded-lg bg-emerald-500 px-5 py-2 font-semibold text-slate-900">Kembali ke Login</button></div></div>;
  return <div className="min-h-screen px-4 py-8 sm:px-6">
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between"><div><p className="text-xs font-semibold tracking-[.2em] text-emerald-300">VPTI • MONITORING SYSTEM</p><h1 className="mt-1 text-2xl font-bold">Pendaftaran Hak Akses</h1><p className="mt-1 text-sm text-slate-400">Lengkapi data perusahaan untuk mengajukan akses ke sistem VPTI LS.</p></div><button onClick={onBack} className="rounded-lg border border-white/15 px-4 py-2 text-sm">Kembali</button></div>
      <form onSubmit={submit} className="space-y-5">
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6"><h2 className="font-semibold">1. Akun Pengguna</h2><p className="mb-4 mt-1 text-xs text-slate-400">Akun akan aktif setelah diverifikasi admin.</p><div className="grid gap-3 sm:grid-cols-2">{field("username","Username")}{field("password","Password","password","Minimal 12 karakter, huruf, angka, simbol")}</div></section>
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6"><h2 className="font-semibold">2. Identitas Perusahaan</h2><p className="mb-4 mt-1 text-xs text-slate-400">Isi sesuai dokumen resmi dan data perizinan.</p><div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span className="font-medium text-slate-300">Bentuk Usaha *</span><select className={inputCls} value={f.business_type} onChange={e=>change("business_type",e.target.value)}><option>PT</option><option>CV</option><option>Perorangan</option><option>Koperasi</option><option>BUMN</option><option>Lainnya</option></select></label>
          {field("company_name","Nama Perusahaan","text","Nama importir tanpa PT/CV")}
          {field("nib","Nomor Induk Berusaha (NIB)")}
          {field("npwp","NPWP Perusahaan (15/16 digit)","text","Masukkan angka NPWP")}
          <label className="space-y-1 text-sm"><span className="font-medium text-slate-300">Jenis API *</span><select className={inputCls} value={f.api_type} onChange={e=>change("api_type",e.target.value)}><option>API-U</option><option>API-P</option><option>Belum ada</option></select></label>
        </div><div className="mt-4 grid gap-3 sm:grid-cols-2">{fileField("Dokumen NIB",nibFile,setNibFile)}{fileField("Dokumen NPWP / TIN",npwpFile,setNpwpFile)}</div></section>
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6"><h2 className="font-semibold">3. Alamat dan Kontak Perusahaan</h2><p className="mb-4 mt-1 text-xs text-slate-400">Gunakan alamat dan kontak resmi perusahaan.</p><div className="grid gap-3 sm:grid-cols-2">{field("province","Provinsi")}{field("city","Kabupaten / Kota")}{field("company_address","Alamat Perusahaan")}{field("postal_code","Kode Pos")}{field("company_email","Email Perusahaan","text","email@perusahaan.co.id; pisahkan dengan koma")}{field("company_phone","Telepon Perusahaan","tel")}{field("fax","Fax")}</div></section>
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6"><h2 className="font-semibold">4. Penanggung Jawab</h2><p className="mb-4 mt-1 text-xs text-slate-400">Kontak PIC yang dapat dihubungi untuk verifikasi.</p><div className="grid gap-3 sm:grid-cols-2">{field("pic_name","Nama Penanggung Jawab")}{field("pic_id","Nomor KTP (opsional)")}{field("pic_email","Email Penanggung Jawab","email")}{field("pic_phone","Nomor Telepon Penanggung Jawab","tel")}</div></section>
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6"><h2 className="font-semibold">5. Perjanjian Penggunaan dan Privasi</h2><div className="mt-3 max-h-64 overflow-y-auto rounded-lg bg-slate-950/60 p-4 text-xs leading-6 text-slate-300"><h3 className="font-bold text-white">Ringkasan Ketentuan Penggunaan Layanan VPTI</h3><p className="mt-2 text-amber-300">Catatan: naskah ini merupakan ringkasan awal untuk kebutuhan aplikasi dan wajib diganti atau disahkan oleh pihak perusahaan sebelum digunakan sebagai perjanjian resmi.</p><p className="mt-2">Dengan mendaftar, pengguna menyatakan bahwa data dan dokumen yang disampaikan benar, sah, lengkap, dan dapat dipertanggungjawabkan. Pengguna memberikan izin kepada pengelola sistem untuk memproses data perusahaan dan data penanggung jawab untuk verifikasi pendaftaran, pengelolaan akses, pelaksanaan layanan VPTI, audit, dan pemenuhan kewajiban hukum.</p><p className="mt-2">Pengguna wajib menjaga kerahasiaan kredensial, segera melaporkan dugaan penyalahgunaan akun, dan tidak mengirimkan dokumen atau informasi palsu. Pengelola dapat menolak atau menonaktifkan akses apabila data tidak valid, terdapat penyalahgunaan, atau terdapat kewajiban hukum yang mengharuskannya.</p><p className="mt-2">Data pribadi dan dokumen disimpan dengan pengamanan yang wajar dan hanya diakses oleh petugas berwenang untuk tujuan verifikasi serta layanan. Pengguna dapat menghubungi pengelola melalui saluran resmi perusahaan untuk permintaan terkait data pribadi.</p></div><label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={agree} onChange={e=>setAgree(e.target.checked)} /><span>Saya telah membaca, memahami, dan menyetujui Perjanjian Penggunaan Layanan VPTI dan Kebijakan Privasi serta menyatakan seluruh data dan dokumen yang disampaikan benar dan dapat dipertanggungjawabkan. *</span></label></section>
        {error && <p className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-300">{error}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={onBack} className="rounded-lg border border-white/15 px-5 py-3 text-sm">Batal</button><button disabled={busy} className="rounded-lg bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">{busy?"Mengirim pendaftaran…":"Kirim Pendaftaran"}</button></div>
      </form>
    </div>
  </div>;
}
