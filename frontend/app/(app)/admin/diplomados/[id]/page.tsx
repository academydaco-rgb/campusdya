"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { toEmbed } from "@/components/ProtectedVideo";
import { api, uploadImage, AdminDiplomaT, AdminModuleT, AdminLessonT, PhaseLiteT, TeacherT , uploadFile, uploadTranscripts} from "@/lib/api";

function ImageUpload({ value, onChange, hint, ratio }: { value?: string | null; onChange: (url: string) => void; hint: string; ratio: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true); setErr("");
    try { onChange(await uploadImage(f)); }
    catch (ex) { setErr(ex instanceof Error ? ex.message : "Error al subir"); }
    finally { setBusy(false); e.target.value = ""; }
  }
  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <div style={{ width: ratio === "square" ? 64 : 112, height: 64, borderRadius: 10, border: "1px solid var(--line)", flexShrink: 0,
          background: value ? `center/cover url(${value})` : "rgba(5,8,15,.6)" }} />
        <label className="btn btn-ghost" style={{ fontSize: 13 }}>
          {busy ? "Subiendo…" : value ? "Cambiar imagen" : "Subir imagen"}
          <input type="file" accept="image/*,.heic,.heif" onChange={pick} style={{ display: "none" }} />
        </label>
        <span className="muted" style={{ fontSize: 12 }}>{hint}</span>
      </div>
      {err && <div style={{ color: "var(--danger)", fontSize: 12, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

/** Mueve un elemento una posición y guarda el orden 0..n de toda la lista (deja el orden limpio). */
async function moverEnLista(items: { id: string }[], index: number, dir: -1 | 1, path: string) {
  const to = index + dir;
  if (to < 0 || to >= items.length) return;
  const arr = [...items];
  const [it] = arr.splice(index, 1);
  arr.splice(to, 0, it);
  await Promise.all(arr.map((x, i) => api.put(`${path}/${x.id}`, { order: i })));
}

function MoveBtns({ onUp, onDown, first, last, label }: { onUp: () => void; onDown: () => void; first: boolean; last: boolean; label: string }) {
  return (
    <span style={{ display: "inline-flex", gap: 4, flexShrink: 0 }}>
      <button type="button" className="btn btn-ghost" style={{ padding: "4px 9px", fontSize: 13, opacity: first ? .35 : 1 }} disabled={first} onClick={onUp} title={`Subir ${label}`} aria-label={`Subir ${label}`}>▲</button>
      <button type="button" className="btn btn-ghost" style={{ padding: "4px 9px", fontSize: 13, opacity: last ? .35 : 1 }} disabled={last} onClick={onDown} title={`Bajar ${label}`} aria-label={`Bajar ${label}`}>▼</button>
    </span>
  );
}

function Stat({ n, l, ok }: { n: number; l: string; ok?: boolean }) {
  return <div style={{ display: "flex", flexDirection: "column" }}><b style={{ fontSize: 22, color: ok ? "#34d399" : "#fff", lineHeight: 1 }}>{n}</b><span className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>{l}</span></div>;
}

function TutorTranscripts({ diplomaId }: { diplomaId: string }) {
  const [status, setStatus] = useState<{ total: number; con_tutor: number; sin_tutor: number; configurado: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ matched: number; total: number; chunks: number; unmatched?: string[] } | null>(null);
  const [err, setErr] = useState("");
  function loadStatus() { api.get<{ total: number; con_tutor: number; sin_tutor: number; configurado: boolean }>(`/api/admin/diplomas/${diplomaId}/transcripts/status`).then(setStatus).catch(() => {}); }
  useEffect(loadStatus, [diplomaId]);
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true); setErr(""); setReport(null);
    try { const r = await uploadTranscripts(diplomaId, f); setReport(r); loadStatus(); }
    catch (ex) { setErr(ex instanceof Error ? ex.message : "Error al procesar"); }
    finally { setBusy(false); e.target.value = ""; }
  }
  return (
    <div className="card" style={{ padding: 20, marginBottom: 22 }}>
      <h2 style={{ fontSize: 17, marginBottom: 6 }}>Tutor IA · Transcripciones</h2>
      <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 14 }}>Sube un archivo (PDF, Word o .txt) con las clases de este diplomado. El sistema lo parte por lección y activa el chat del Tutor IA en cada una. Cada clase se empareja por su título; las que no vengan en el archivo igual responden con el material general del diplomado.</p>
      {status && (
        <div style={{ display: "flex", gap: 22, marginBottom: 16, flexWrap: "wrap" }}>
          <Stat n={status.con_tutor} l="con transcripción" ok />
          <Stat n={status.sin_tutor} l="sin transcripción" />
          <Stat n={status.total} l="lecciones" />
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <label className="btn btn-primary" style={{ fontSize: 14, cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 }}>
          {busy ? "Procesando… (puede tardar ~1 min)" : "Subir transcripciones"}
          <input type="file" accept=".pdf,.docx,.txt,.md" disabled={busy} onChange={pick} style={{ display: "none" }} />
        </label>
        {status && !status.configurado && <span className="muted" style={{ fontSize: 12 }}>Falta configurar la API del Tutor IA en el servidor.</span>}
      </div>
      {err && <div style={{ color: "var(--danger)", fontSize: 13, marginTop: 12 }}>{err}</div>}
      {report && (
        <div style={{ marginTop: 14, fontSize: 13 }}>
          <div style={{ color: "#34d399", fontWeight: 700 }}>Listo: {report.matched} de {report.total} lecciones con tutor ({report.chunks} fragmentos indexados).</div>
          {report.unmatched && report.unmatched.length > 0 && (
            <div style={{ marginTop: 8, color: "var(--muted)", lineHeight: 1.6 }}>No encontré transcripción para: <b style={{ color: "#fff" }}>{report.unmatched.join(" · ")}</b>. Revisa que el título de esas lecciones aparezca igual en el archivo.</div>
          )}
        </div>
      )}
    </div>
  );
}

export default function EditDiploma() {
  const params = useParams<{ id: string }>();
  const id = params?.id as string;
  const [dip, setDip] = useState<AdminDiplomaT | null>(null);
  const [phases, setPhases] = useState<PhaseLiteT[]>([]);
  const [teachers, setTeachers] = useState<TeacherT[]>([]);
  const [modules, setModules] = useState<AdminModuleT[]>([]);
  const [lessons, setLessons] = useState<Record<string, AdminLessonT[]>>({});
  const [msg, setMsg] = useState("");
  const [newModule, setNewModule] = useState("");

  const loadLessons = useCallback(async (moduleId: string) => {
    const ls = await api.get<AdminLessonT[]>(`/api/admin/lessons?module_id=${moduleId}`);
    setLessons((prev) => ({ ...prev, [moduleId]: ls }));
  }, []);

  const load = useCallback(async () => {
    const [d, ph, mods, tch] = await Promise.all([
      api.get<AdminDiplomaT>(`/api/admin/diplomas/${id}`),
      api.get<PhaseLiteT[]>("/api/admin/phases"),
      api.get<AdminModuleT[]>(`/api/admin/modules?diploma_id=${id}`),
      api.get<TeacherT[]>("/api/admin/teachers"),
    ]);
    setDip(d); setPhases(ph); setModules(mods); setTeachers(tch);
    await Promise.all(mods.map((m) => loadLessons(m.id)));
  }, [id, loadLessons]);

  useEffect(() => { if (id) load().catch((e) => setMsg(e.message)); }, [id, load]);

  async function guardarDiploma(e: React.FormEvent) {
    e.preventDefault();
    if (!dip) return;
    await api.put(`/api/admin/diplomas/${id}`, {
      title: dip.title, description: dip.description, cover_url: dip.cover_url,
      status: dip.status, order: dip.order, phase_id: dip.phase_id || null, teacher_id: dip.teacher_id || null, teacher2_id: dip.teacher2_id || null, contact_whatsapp: (dip.contact_whatsapp || "").trim() || null, badge_image_url: dip.badge_image_url || null,
      hero_image_url: dip.hero_image_url || null, intro_video_url: toEmbed(dip.intro_video_url) || null,
      has_routes: !!dip.has_routes, route_a_name: (dip.route_a_name || "").trim() || null, route_b_name: (dip.route_b_name || "").trim() || null,
      buttons: (dip.buttons || []).filter((b) => (b.label || "").trim() && (b.url || "").trim()).slice(0, 4),
    });
    setMsg("Guardado ✓"); setTimeout(() => setMsg(""), 1500);
  }

  // Guarda al instante una imagen apenas se sube (sin esperar al botón Guardar)
  async function saveImage(patch: Partial<AdminDiplomaT>) {
    if (!dip) return;
    const next = { ...dip, ...patch };
    setDip(next);
    try {
      await api.put(`/api/admin/diplomas/${id}`, {
        title: next.title, description: next.description, cover_url: next.cover_url,
        status: next.status, order: next.order, phase_id: next.phase_id || null, teacher_id: next.teacher_id || null, teacher2_id: next.teacher2_id || null, contact_whatsapp: (next.contact_whatsapp || "").trim() || null, badge_image_url: next.badge_image_url || null,
        hero_image_url: next.hero_image_url || null, intro_video_url: toEmbed(next.intro_video_url) || null,
        has_routes: !!next.has_routes, route_a_name: (next.route_a_name || "").trim() || null, route_b_name: (next.route_b_name || "").trim() || null,
        buttons: (next.buttons || []).filter((b) => (b.label || "").trim() && (b.url || "").trim()).slice(0, 4),
      });
      setMsg("Imagen guardada ✓"); setTimeout(() => setMsg(""), 1500);
    } catch { setMsg("No se pudo guardar la imagen"); setTimeout(() => setMsg(""), 2500); }
  }
  async function crearModulo() {
    if (!newModule.trim()) return;
    await api.post("/api/admin/modules", { diploma_id: id, title: newModule.trim(), status: "published", order: modules.length });
    setNewModule(""); await load();
  }
  async function borrarModulo(mid: string) { await api.del(`/api/admin/modules/${mid}`); await load(); }

  if (!dip) return <span className="muted">{msg || "Cargando…"}</span>;

  return (
    <div className="grid" style={{ gap: 22 }}>
      <Link href="/admin/diplomados" className="muted" style={{ fontSize: 13 }}>← Diplomados</Link>

      <form onSubmit={guardarDiploma} className="card" style={{ padding: 22, display: "grid", gap: 14 }}>
        <div><label className="label">Título</label><input className="input" value={dip.title} onChange={(e) => setDip({ ...dip, title: e.target.value })} /></div>
        <div><label className="label">Descripción</label><textarea className="input" rows={2} value={dip.description || ""} onChange={(e) => setDip({ ...dip, description: e.target.value })} /></div>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "1fr 1fr 1fr" }}>
          <div><label className="label">Profesor</label>
            <select className="input" value={dip.teacher_id || ""} onChange={(e) => setDip({ ...dip, teacher_id: e.target.value || null })}>
              <option value="">— sin profesor —</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div><label className="label">Fase</label>
            <select className="input" value={dip.phase_id || ""} onChange={(e) => setDip({ ...dip, phase_id: e.target.value || null })}>
              <option value="">— sin fase —</option>
              {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div><label className="label">Estado</label>
            <select className="input" value={dip.status} onChange={(e) => setDip({ ...dip, status: e.target.value })}>
              <option value="draft">Borrador</option><option value="published">Publicado</option>
            </select>
          </div>
        </div>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "1fr 1fr" }}>
          <div><label className="label">2º profesor (opcional)</label>
            <select className="input" value={dip.teacher2_id || ""} onChange={(e) => setDip({ ...dip, teacher2_id: e.target.value || null })}>
              <option value="">— sin segundo profesor —</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div><label className="label">WhatsApp del diplomado (compartido)</label>
            <input className="input" value={dip.contact_whatsapp || ""} onChange={(e) => setDip({ ...dip, contact_whatsapp: e.target.value })} placeholder="57300… (vacío = usa el del profesor)" />
          </div>
        </div>
        <div>
          <label className="label">Portada del diplomado</label>
          <ImageUpload value={dip.cover_url} onChange={(url) => saveImage({ cover_url: url })} ratio="square" hint="Cuadrada · 1080 × 1080 px (PNG o JPG)" />
        </div>
        <div style={{ display: "grid", gap: 12, padding: 16, borderRadius: 14, border: "1px dashed var(--line-2)", background: "rgba(0,255,255,.04)" }}>
          <div style={{ fontWeight: 800, color: "#fff", fontSize: 14 }}>🎬 Cabecera del diplomado (estilo Netflix)</div>
          <div>
            <label className="label">Portada de la cabecera (fondo)</label>
            <ImageUpload value={dip.hero_image_url} onChange={(url) => saveImage({ hero_image_url: url })} ratio="wide" hint="Horizontal · 1920 × 800 px (JPG o WEBP)" />
          </div>
          <div>
            <label className="label">Video de presentación (VideoPress)</label>
            <input className="input" value={dip.intro_video_url || ""} onChange={(e) => setDip({ ...dip, intro_video_url: e.target.value })}
              placeholder="https://videopress.com/embed/XXXXXXXX" />
            {dip.intro_video_url?.trim()
              ? (toEmbed(dip.intro_video_url)
                  ? <div style={{ fontSize: 12.5, marginTop: 6, color: "var(--f4)", fontWeight: 700 }}>✓ Video reconocido. Guarda el diplomado para publicarlo.</div>
                  : <div style={{ fontSize: 12.5, marginTop: 6, color: "var(--danger)", fontWeight: 700 }}>✕ Enlace no válido. Pega el enlace de VideoPress (videopress.com/v/… o el código de inserción).</div>)
              : <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Pega el enlace de VideoPress o el código de inserción completo.</div>}
          </div>
        </div>
        <div style={{ display: "grid", gap: 12, padding: 16, borderRadius: 14, border: "1px dashed var(--line-2)", background: "rgba(217,70,239,.05)" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontWeight: 800, color: "#fff", fontSize: 14 }}>
            <input type="checkbox" checked={!!dip.has_routes} onChange={(e) => setDip({ ...dip, has_routes: e.target.checked })} style={{ width: 18, height: 18, accentColor: "#d946ef" }} />
            ⑂ Este diplomado tiene bifurcación (Ruta A / Ruta B)
          </label>
          {dip.has_routes && (<>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "1fr 1fr" }}>
              <div><label className="label">Nombre de la Ruta A</label>
                <input className="input" value={dip.route_a_name || ""} onChange={(e) => setDip({ ...dip, route_a_name: e.target.value })} placeholder="Ej: Proveedor" /></div>
              <div><label className="label">Nombre de la Ruta B</label>
                <input className="input" value={dip.route_b_name || ""} onChange={(e) => setDip({ ...dip, route_b_name: e.target.value })} placeholder="Ej: Dropshipper" /></div>
            </div>
            <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
              Guarda el diplomado y abajo, en cada módulo, elige si es <b>Común</b>, <b>Ruta A</b> o <b>Ruta B</b>. La bifurcación empieza en el primer módulo que marques como A o B; los módulos comunes que pongas después vuelven a unir las dos rutas.
            </div>
          </>)}
        </div>
        <div style={{ display: "grid", gap: 10, padding: 16, borderRadius: 14, border: "1px dashed var(--line-2)", background: "rgba(79,124,255,.06)" }}>
          <div style={{ fontWeight: 800, color: "#fff", fontSize: 14 }}>Botones bajo la presentación (máx 4)</div>
          <div className="muted" style={{ fontSize: 12.5, marginTop: -2 }}>Aparecen debajo del video de presentación. Nombre + enlace. Se ven en azul estrellado (como los números de los módulos).</div>
          {(dip.buttons || []).map((b, i) => (
            <div key={i} style={{ display: "grid", gap: 8, gridTemplateColumns: "1fr 1.4fr auto", alignItems: "center" }}>
              <input className="input" value={b.label || ""} placeholder="Nombre del botón" onChange={(e) => { const arr = [...(dip.buttons || [])]; arr[i] = { ...arr[i], label: e.target.value }; setDip({ ...dip, buttons: arr }); }} />
              <input className="input" value={b.url || ""} placeholder="https://…" onChange={(e) => { const arr = [...(dip.buttons || [])]; arr[i] = { ...arr[i], url: e.target.value }; setDip({ ...dip, buttons: arr }); }} />
              <button type="button" className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 12, color: "var(--danger)" }} onClick={() => setDip({ ...dip, buttons: (dip.buttons || []).filter((_, j) => j !== i) })}>Quitar</button>
            </div>
          ))}
          {(dip.buttons || []).length < 4 && (
            <button type="button" className="btn btn-ghost" style={{ fontSize: 13, justifySelf: "start" }} onClick={() => setDip({ ...dip, buttons: [...(dip.buttons || []), { label: "", url: "" }] })}>+ Agregar botón</button>
          )}
        </div>
        <div>
          <label className="label">Insignia del diplomado</label>
          <ImageUpload value={dip.badge_image_url} onChange={(url) => saveImage({ badge_image_url: url })} ratio="square" hint="Cuadrada · 512 × 512 px (PNG con fondo transparente)" />
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button className="btn btn-primary">Guardar diplomado</button>
          {msg && <span className="muted" style={{ fontSize: 13 }}>{msg}</span>}
        </div>
      </form>

      <TutorTranscripts diplomaId={id} />

      <div>
        <h2 style={{ fontSize: 17, marginBottom: 12 }}>Módulos y lecciones</h2>
        <div className="card" style={{ padding: 14, display: "flex", gap: 10, marginBottom: 14 }}>
          <input className="input" value={newModule} onChange={(e) => setNewModule(e.target.value)} placeholder="Nuevo módulo…" />
          <button className="btn btn-primary" onClick={crearModulo} type="button">Agregar módulo</button>
        </div>
        <div className="grid" style={{ gap: 14 }}>
          {modules.map((m, mi) => (
            <ModuleBlock key={m.id} index={mi} module={m} lessons={lessons[m.id] || []}
              hasRoutes={!!dip.has_routes} routeA={dip.route_a_name || "Ruta A"} routeB={dip.route_b_name || "Ruta B"}
              onLessons={() => loadLessons(m.id)} onModule={load} onDelete={() => borrarModulo(m.id)}
              first={mi === 0} last={mi === modules.length - 1}
              onMove={async (dir) => { await moverEnLista(modules, mi, dir, "/api/admin/modules"); await load(); }} />
          ))}
          {modules.length === 0 && <span className="muted">Agrega el primer módulo arriba.</span>}
        </div>
      </div>
    </div>
  );
}

function ModuleBlock({ index, module, lessons, onLessons, onModule, onDelete, hasRoutes, routeA, routeB, first, last, onMove }: {
  index: number; module: AdminModuleT; lessons: AdminLessonT[]; onLessons: () => void; onModule: () => void; onDelete: () => void;
  hasRoutes: boolean; routeA: string; routeB: string; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void;
}) {
  async function moverLeccion(i: number, dir: -1 | 1) { await moverEnLista(lessons, i, dir, "/api/admin/lessons"); onLessons(); }
  const [editName, setEditName] = useState(false);
  const [name, setName] = useState(module.title);
  async function guardarNombre() {
    const t = name.trim();
    if (!t) return;
    await api.put(`/api/admin/modules/${module.id}`, { title: t });
    setEditName(false); onModule();
  }
  async function setRoute(r: string) { await api.put(`/api/admin/modules/${module.id}`, { route: r || null }); onModule(); }
  const [title, setTitle] = useState("");
  const [video, setVideo] = useState("");

  async function crearLeccion() {
    if (!title.trim()) return;
    await api.post("/api/admin/lessons", { module_id: module.id, title: title.trim(), videopress_url: video.trim() || null, status: "published", order: lessons.length });
    setTitle(""); setVideo(""); onLessons();
  }
  async function borrar(lid: string) { await api.del(`/api/admin/lessons/${lid}`); onLessons(); }

  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <MoveBtns label="módulo" first={first} last={last} onUp={() => onMove(-1)} onDown={() => onMove(1)} />
        {editName ? (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flex: 1, minWidth: 0 }}>
            <span className="muted" style={{ fontWeight: 700, flexShrink: 0 }}>Módulo {index + 1} ·</span>
            <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); guardarNombre(); } if (e.key === "Escape") { setName(module.title); setEditName(false); } }}
              style={{ padding: "7px 10px", fontSize: 14 }} />
            <button className="btn btn-primary" style={{ padding: "6px 12px", fontSize: 12 }} onClick={guardarNombre} type="button">Guardar</button>
            <button className="btn btn-ghost" style={{ padding: "6px 10px", fontSize: 12 }} onClick={() => { setName(module.title); setEditName(false); }} type="button">Cancelar</button>
          </div>
        ) : (
          <>
            <span style={{ fontWeight: 700 }}><span className="muted">Módulo {index + 1} · </span>{module.title}</span>
            <button className="btn btn-ghost" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => setEditName(true)} type="button">✏️ Editar nombre</button>
          </>
        )}
        {hasRoutes && module.route && (
          <span className="chip" style={{ fontSize: 11, fontWeight: 800, color: module.route === "A" ? "#05050c" : "#fff", background: module.route === "A" ? "#00ffff" : "#d946ef" }}>
            Ruta {module.route}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {hasRoutes && (
          <select className="input" style={{ width: "auto", padding: "6px 10px", fontSize: 12.5 }} value={module.route || ""} onChange={(e) => setRoute(e.target.value)}>
            <option value="">Común (todos)</option>
            <option value="A">Ruta A · {routeA}</option>
            <option value="B">Ruta B · {routeB}</option>
          </select>
        )}
        <button className="btn btn-ghost" style={{ padding: "6px 10px", fontSize: 12 }} onClick={onDelete} type="button">Eliminar módulo</button>
      </div>
      <div style={{ display: "grid", gap: 8 }}>
        {lessons.map((l, li) => (
          <LessonRow key={l.id} index={li} lesson={l} onSaved={onLessons} onDelete={() => borrar(l.id)}
            first={li === 0} last={li === lessons.length - 1} onMove={(dir) => moverLeccion(li, dir)} />
        ))}
      </div>
      <div style={{ marginTop: 12, display: "grid", gap: 8, gridTemplateColumns: "1fr 1fr auto" }}>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título de la lección" />
        <input className="input" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="URL del video (VideoPress)" />
        <button className="btn btn-primary" onClick={crearLeccion} type="button">Agregar</button>
      </div>
    </div>
  );
}

function LessonRow({ index, lesson, onSaved, onDelete, first, last, onMove }: {
  index: number; lesson: AdminLessonT; onSaved: () => void; onDelete: () => void; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void;
}) {
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(lesson.title);
  const [video, setVideo] = useState(lesson.videopress_url || "");
  const [content, setContent] = useState(lesson.content || "");
  const [materials, setMaterials] = useState<{ nombre: string; url: string }[]>(
    Array.isArray(lesson.materials) ? (lesson.materials as { nombre: string; url: string }[]) : []
  );
  const [saving, setSaving] = useState(false);
  const [upBusy, setUpBusy] = useState(false);

  function setMat(i: number, patch: Partial<{ nombre: string; url: string }>) {
    setMaterials((m) => m.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  }
  function addMat() { setMaterials((m) => [...m, { nombre: "", url: "" }]); }
  function delMat(i: number) { setMaterials((m) => m.filter((_, j) => j !== i)); }
  async function subirMat(i: number, file: File) {
    setUpBusy(true);
    try { const r = await uploadFile(file); setMat(i, { url: r.url, nombre: materials[i]?.nombre || r.name }); }
    catch (e) { alert(e instanceof Error ? e.message : "Error al subir"); }
    finally { setUpBusy(false); }
  }

  async function guardar() {
    if (!title.trim()) return;
    setSaving(true);
    try {
      const mats = materials.filter((m) => m.url.trim()).map((m) => ({ nombre: m.nombre.trim() || "Descargar", url: m.url.trim() }));
      await api.put(`/api/admin/lessons/${lesson.id}`, { title: title.trim(), videopress_url: video.trim() || null, content: content.trim() || null, materials: mats });
      setEdit(false); onSaved();
    } finally { setSaving(false); }
  }

  if (edit) {
    return (
      <div style={{ display: "grid", gap: 8, padding: "12px 14px", borderRadius: 10, border: "1px solid var(--line-2)", background: "rgba(5,8,15,.6)" }}>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título" />
        <input className="input" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="URL del video (VideoPress)" />
        <textarea className="input" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Contenido / descripción (opcional)" rows={3} style={{ resize: "vertical" }} />
        <div style={{ display: "grid", gap: 8, padding: "10px 12px", borderRadius: 10, border: "1px dashed var(--line-2)" }}>
          <div className="label" style={{ margin: 0 }}>Archivos / materiales de la clase</div>
          {materials.map((m, i) => (
            <div key={i} style={{ display: "grid", gap: 6, gridTemplateColumns: "1fr 1fr auto", alignItems: "center" }}>
              <input className="input" value={m.nombre} onChange={(e) => setMat(i, { nombre: e.target.value })} placeholder="Nombre del botón" />
              <input className="input" value={m.url} onChange={(e) => setMat(i, { url: e.target.value })} placeholder="Enlace o sube un archivo →" />
              <div style={{ display: "flex", gap: 6 }}>
                <label className="btn btn-ghost" style={{ fontSize: 12, padding: "6px 10px" }}>{upBusy ? "…" : "Subir"}
                  <input type="file" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) subirMat(i, f); e.target.value = ""; }} />
                </label>
                <button type="button" className="btn btn-ghost" style={{ fontSize: 12, padding: "6px 9px" }} onClick={() => delMat(i)}>✕</button>
              </div>
            </div>
          ))}
          <button type="button" className="btn btn-ghost" style={{ fontSize: 12, justifySelf: "start" }} onClick={addMat}>+ Agregar archivo</button>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-primary" onClick={guardar} disabled={saving} type="button">Guardar</button>
          <button className="btn btn-ghost" onClick={() => { setEdit(false); setTitle(lesson.title); setVideo(lesson.videopress_url || ""); setContent(lesson.content || ""); }} type="button">Cancelar</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)", background: "rgba(5,8,15,.5)" }}>
      <MoveBtns label="lección" first={first} last={last} onUp={() => onMove(-1)} onDown={() => onMove(1)} />
      <span className="muted" style={{ fontSize: 12 }}>{index + 1}</span>
      <span style={{ flex: 1, fontSize: 14 }}>{lesson.title}</span>
      {lesson.videopress_url ? <span className="chip" style={{ color: "var(--cyan)", fontSize: 11 }}>🎬 video</span> : <span className="chip" style={{ color: "var(--f3)", fontSize: 11 }}>sin video</span>}
      <button className="btn btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => setEdit(true)} type="button">Editar</button>
      <button className="btn btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }} onClick={onDelete} type="button">✕</button>
    </div>
  );
}

