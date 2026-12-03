"use client";
import { useEffect, useState } from "react";
import { api, UserT, AdminDiplomaT } from "@/lib/api";
import ImageUpload from "@/components/ImageUpload";

interface ImportResultT { creados: number; actualizados: number; inscripciones: number; errores: string[]; }

type ImpRow = { name: string; email: string; password: string };
function parseLines(text: string): ImpRow[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => { const [n, e, p] = l.split(/[,;\t]/).map((x) => (x || "").trim()); return { name: n, email: (e || "").toLowerCase(), password: (p || "") }; })
    .filter((u) => u.name && u.email.includes("@"));
}
function dedupe(rows: ImpRow[]): ImpRow[] {
  const seen = new Set<string>(); const out: ImpRow[] = [];
  for (const u of rows) { const k = (u.email || "").toLowerCase(); if (k.includes("@") && u.name && !seen.has(k)) { seen.add(k); out.push({ name: u.name, email: k, password: u.password || "" }); } }
  return out;
}
function loadXLSX(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as any;
    if (w.XLSX) return resolve(w.XLSX);
    const sc = document.createElement("script");
    sc.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    sc.onload = () => resolve(w.XLSX);
    sc.onerror = () => reject(new Error("No se pudo cargar el lector de Excel"));
    document.head.appendChild(sc);
  });
}

export default function AdminUsers() {
  const [users, setUsers] = useState<UserT[]>([]);
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("alumno");
  const [pwd, setPwd] = useState("");
  const [cred, setCred] = useState("");
  const [diplomas, setDiplomas] = useState<AdminDiplomaT[]>([]);
  const [enrollAll, setEnrollAll] = useState(false);
  const [selDip, setSelDip] = useState<Set<string>>(new Set());
  const [csv, setCsv] = useState("");
  const [fileRows, setFileRows] = useState<ImpRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ImportResultT | null>(null);
  const [msg, setMsg] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoCover, setVideoCover] = useState<string | null>(null);
  const [videoMsg, setVideoMsg] = useState("");

  async function load() { setUsers(await api.get<UserT[]>(`/api/admin/users?q=${encodeURIComponent(q)}`)); }
  useEffect(() => {
    load().catch((e) => setMsg(e.message));
    api.get<{ video_url?: string | null; cover_url?: string | null }>("/api/settings/dashboard-video")
      .then((v) => { setVideoUrl(v.video_url || ""); setVideoCover(v.cover_url || null); }).catch(() => {});
    api.get<AdminDiplomaT[]>("/api/admin/diplomas").then(setDiplomas).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleDip(id: string) {
    setSelDip((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  async function guardarVideo() {
    await api.put("/api/admin/settings/dashboard-video", { video_url: videoUrl.trim() || null, cover_url: videoCover });
    setVideoMsg("Guardado ✓"); setTimeout(() => setVideoMsg(""), 1500);
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    try {
      const r = await api.post<{ password?: string; email_sent?: boolean }>("/api/admin/users", { name: name.trim(), email: email.trim(), role, password: pwd.trim() || null, enroll_all: enrollAll, diploma_ids: enrollAll ? [] : Array.from(selDip) });
      setCred(`Usuario creado. Contraseña: ${r.password || pwd} · ${r.email_sent ? "Enviada por correo ✓" : "Correo no configurado (comparte la contraseña manualmente)"}`);
      setName(""); setEmail(""); setRole("alumno"); setPwd(""); setEnrollAll(false); setSelDip(new Set()); await load();
    } catch (err) { setMsg(err instanceof Error ? err.message : "Error"); }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setResult(null); setFileName(f.name);
    try {
      let rows: ImpRow[] = [];
      if (/\.csv$/i.test(f.name)) {
        rows = parseLines(await f.text());
      } else {
        const XLSX = await loadXLSX();
        const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false });
        rows = data.map((r) => ({ name: String(r?.[0] ?? "").trim(), email: String(r?.[1] ?? "").trim().toLowerCase(), password: String(r?.[2] ?? "").trim() }));
      }
      const clean = dedupe(rows);
      setFileRows(clean);
      setMsg(clean.length ? `${clean.length} usuarios válidos detectados en ${f.name}` : "No se detectaron usuarios válidos (revisa columnas nombre y correo).");
    } catch (err) { setMsg(err instanceof Error ? err.message : "Error leyendo el archivo"); setFileRows([]); setFileName(""); }
    e.target.value = "";
  }

  async function importar() {
    const rows = fileRows.length ? fileRows : dedupe(parseLines(csv));
    if (rows.length === 0) { setMsg("No hay usuarios válidos. Sube el Excel con nombre, correo y clave."); return; }
    const sinClave = rows.filter((u) => !u.password || !u.password.trim()).length;
    if (sinClave > 0) { setMsg(`Hay ${sinClave} fila(s) sin clave. Como el masivo no envía correo, llena la columna 'clave' con la misma contraseña para todos.`); return; }
    setImporting(true); setProgress(0); setMsg("");
    const agg: ImportResultT = { creados: 0, actualizados: 0, inscripciones: 0, errores: [] };
    const CHUNK = 40;
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const batch = rows.slice(i, i + CHUNK);
        const r = await api.post<ImportResultT>("/api/admin/users/import", { users: batch, enroll_all: enrollAll, diploma_ids: enrollAll ? [] : Array.from(selDip) });
        agg.creados += r.creados; agg.actualizados += r.actualizados; agg.inscripciones += r.inscripciones;
        if (r.errores?.length) agg.errores.push(...r.errores);
        setProgress(Math.min(100, Math.round(((i + batch.length) / rows.length) * 100)));
        setResult({ creados: agg.creados, actualizados: agg.actualizados, inscripciones: agg.inscripciones, errores: [...agg.errores] });
      }
      setMsg(`Importación terminada: ${agg.creados} creados, ${agg.actualizados} ya existían, ${agg.errores.length} errores.`);
      setCsv(""); setFileRows([]); setFileName("");
    } catch (err) {
      setMsg(`Se detuvo en ${progress}%: ${err instanceof Error ? err.message : "error"}. Vuelve a importar el MISMO archivo: no duplica ni reenvía a los ya creados.`);
    } finally { setImporting(false); await load(); }
  }

  return (
    <div className="grid" style={{ gap: 20 }}>
      <div className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
        <div style={{ fontWeight: 800 }}>🎬 Video de bienvenida del dashboard</div>
        <p className="muted" style={{ fontSize: 13, marginTop: -4 }}>Aparece al costado derecho del saludo en el dashboard de los alumnos.</p>
        <div><label className="label">Enlace del video (VideoPress / embed)</label><input className="input" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://videopress.com/embed/…" /></div>
        <div><label className="label">Portada del video</label><ImageUpload value={videoCover} onChange={setVideoCover} ratio="wide" hint="Horizontal · 1280 × 720 px (16:9)" /></div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button className="btn btn-primary" onClick={guardarVideo} type="button">Guardar video</button>
          {videoCover && <button className="btn btn-ghost" onClick={() => setVideoCover(null)} type="button">Quitar portada</button>}
          {videoMsg && <span className="muted" style={{ fontSize: 13 }}>{videoMsg}</span>}
        </div>
      </div>

      <form onSubmit={crear} className="card" style={{ padding: 18, display: "grid", gap: 12, gridTemplateColumns: "2fr 2fr 1fr 1.4fr auto", alignItems: "end" }}>
        <div><label className="label">Nombre</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label">Correo</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label className="label">Rol</label>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="alumno">Alumno</option><option value="instructor">Instructor</option><option value="admin">Admin</option>
          </select>
        </div>
        <div><label className="label">Contraseña</label><input className="input" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="Opcional (se genera)" /></div>
        <button className="btn btn-primary">Crear</button>
      </form>
      <div className="card" style={{ padding: 16, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="label" style={{ margin: 0 }}>Inscribir al crear:</span>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={enrollAll} onChange={(e) => setEnrollAll(e.target.checked)} /> Todos los diplomados
          </label>
        </div>
        {!enrollAll && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {diplomas.map((d) => (
              <label key={d.id} className="chip" style={{ cursor: "pointer", borderColor: selDip.has(d.id) ? "var(--cyan)" : "var(--line)", color: selDip.has(d.id) ? "var(--cyan)" : "var(--muted)" }}>
                <input type="checkbox" checked={selDip.has(d.id)} onChange={() => toggleDip(d.id)} style={{ marginRight: 4 }} /> {d.title}
              </label>
            ))}
            {diplomas.length === 0 && <span className="muted" style={{ fontSize: 12 }}>No hay diplomados para inscribir.</span>}
          </div>
        )}
      </div>
      {cred && <div className="card" style={{ padding: 14, borderColor: "var(--line-2)", fontSize: 13.5 }}>{cred}</div>}

      <div className="card" style={{ padding: 18, display: "grid", gap: 10 }}>
        <label className="label" style={{ margin: 0 }}>Importar usuarios masivamente (Excel) — columnas: <b>nombre</b>, <b>correo</b> y <b>clave</b></label>
        <div className="muted" style={{ fontSize: 12.5 }}>Sube el .xlsx (o .csv) con columnas <b>nombre</b>, <b>correo</b> y <b>clave</b>. Pon la MISMA clave para todos; el usuario la cambia luego en Mi Perfil. La importación masiva <b>no envía correos</b> (el correo con credenciales solo se manda en la creación manual de arriba). Si marcaste diplomados, también quedan inscritos. Procesa por lotes; si se corta, vuelve a subir el MISMO archivo: no duplica.</div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} disabled={importing} />
          {fileName && <span className="muted" style={{ fontSize: 13 }}>{fileName} · {fileRows.length} usuarios</span>}
        </div>
        <details>
          <summary className="muted" style={{ fontSize: 12.5, cursor: "pointer" }}>…o pegar manualmente (nombre,correo,clave por línea)</summary>
          <textarea className="input" rows={4} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={"Juan Pérez,juan@gmail.com,Claves123\nMaría López,maria@gmail.com,Claves123"} style={{ marginTop: 8 }} />
        </details>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button className="btn btn-primary" onClick={importar} type="button" disabled={importing}>{importing ? `Importando… ${progress}%` : "Importar usuarios"}</button>
          {result && <span className="muted" style={{ fontSize: 13 }}>Creados: {result.creados} · Ya existían: {result.actualizados} · Errores: {result.errores.length}</span>}
        </div>
        {importing && (
          <div style={{ height: 8, borderRadius: 6, background: "rgba(255,255,255,.08)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${progress}%`, background: "linear-gradient(90deg,#00ffff,#4f7cff)", transition: "width .3s" }} />
          </div>
        )}
        {result && result.errores.length > 0 && (
          <div style={{ marginTop: 4, fontSize: 12, color: "#fca5a5" }}>{result.errores.slice(0, 8).join(" · ")}{result.errores.length > 8 ? ` …(+${result.errores.length - 8} más)` : ""}</div>
        )}
      </div>

      {msg && <div style={{ color: "#fca5a5" }}>{msg}</div>}

      <div className="card" style={{ padding: 18 }}>
        <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o correo…" />
          <button className="btn btn-ghost" onClick={() => load()} type="button">Buscar</button>
        </div>
        <div className="grid" style={{ gap: 8 }}>
          {users.map((u) => <UserRow key={u.id} user={u} onChange={load} />)}
          {users.length === 0 && <span className="muted">Sin usuarios todavía.</span>}
        </div>
      </div>
    </div>
  );
}

function UserRow({ user, onChange }: { user: UserT; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [pwd, setPwd] = useState("");
  const [msg, setMsg] = useState("");
  const disabled = user.status === "disabled";

  async function guardarClave() {
    if (pwd.trim().length < 6) { setMsg("Mínimo 6 caracteres"); return; }
    await api.put(`/api/admin/users/${user.id}`, { password: pwd.trim() });
    setPwd(""); setMsg("Contraseña actualizada ✓"); setTimeout(() => setMsg(""), 1800);
  }
  async function toggleEstado() {
    await api.put(`/api/admin/users/${user.id}`, { status: disabled ? "active" : "disabled" });
    onChange();
  }
  async function eliminar() {
    await api.del(`/api/admin/users/${user.id}`); onChange();
  }

  return (
    <div style={{ borderRadius: 10, border: "1px solid var(--line)", background: "rgba(5,8,15,.5)", opacity: disabled ? .6 : 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px" }}>
        <span style={{ flex: 1, fontSize: 14 }}>{user.name}</span>
        <span className="muted" style={{ fontSize: 12 }}>{user.email}</span>
        <span className="chip" style={{ fontSize: 11 }}>{user.role}</span>
        <span className="chip" style={{ fontSize: 11, color: disabled ? "var(--f3)" : "var(--f4)" }}>{user.status}</span>
        <button className="btn btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => setOpen((v) => !v)}>Gestionar</button>
      </div>
      {open && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", padding: "0 12px 12px" }}>
          <input className="input" type="text" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="Nueva contraseña" style={{ maxWidth: 220 }} />
          <button className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 12 }} onClick={guardarClave} type="button">Cambiar clave</button>
          <button className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 12 }} onClick={toggleEstado} type="button">{disabled ? "Reactivar" : "Deshabilitar"}</button>
          <button className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 12, color: "var(--danger)" }} onClick={eliminar} type="button">Eliminar</button>
          {msg && <span className="muted" style={{ fontSize: 12 }}>{msg}</span>}
        </div>
      )}
    </div>
  );
}

