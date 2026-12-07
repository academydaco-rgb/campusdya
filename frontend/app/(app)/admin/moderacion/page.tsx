"use client";
import { useEffect, useState } from "react";
import { api, FeedbackT } from "@/lib/api";
import { Clock, Check, X, UserX, UserCheck, Search } from "lucide-react";

interface CommentModT { id: string; body: string; status: string; author_name?: string | null; }
interface Author { id: string | null; name: string; avatar_url?: string | null; role: string; }
interface PendingPost { id: string; category: string; title?: string | null; body: string; image_url?: string | null; created_at: string; author: Author; }
interface PendingComment { id: string; body: string; created_at: string; author: Author; post_id: string; post_preview: string; }
interface ModUser { id: string; name: string; email: string; role: string; avatar_url?: string | null; muted: boolean; }

export default function Moderacion() {
  const [pposts, setPposts] = useState<PendingPost[]>([]);
  const [pcoms, setPcoms] = useState<PendingComment[]>([]);
  const [users, setUsers] = useState<ModUser[]>([]);
  const [uq, setUq] = useState("");
  const [comments, setComments] = useState<CommentModT[]>([]);
  const [feedback, setFeedback] = useState<FeedbackT[]>([]);

  async function loadCommunity() {
    try {
      const d = await api.get<{ posts: PendingPost[]; comments: PendingComment[] }>("/api/community/admin/pending");
      setPposts(d.posts || []); setPcoms(d.comments || []);
    } catch { /* noop */ }
  }
  async function loadUsers(q = "") {
    try { setUsers(await api.get<ModUser[]>(`/api/community/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`)); } catch { /* noop */ }
  }
  async function loadLegacy() {
    setComments(await api.get<CommentModT[]>("/api/admin/comments"));
    setFeedback(await api.get<FeedbackT[]>("/api/admin/feedback"));
  }
  useEffect(() => { loadCommunity().catch(() => {}); loadUsers().catch(() => {}); loadLegacy().catch(() => {}); }, []);

  async function approvePost(id: string) { await api.post(`/api/community/admin/posts/${id}/approve`, {}); setPposts((l) => l.filter((x) => x.id !== id)); }
  async function rejectPost(id: string) { await api.post(`/api/community/admin/posts/${id}/reject`, {}); setPposts((l) => l.filter((x) => x.id !== id)); }
  async function approveCom(id: string) { await api.post(`/api/community/admin/comments/${id}/approve`, {}); setPcoms((l) => l.filter((x) => x.id !== id)); }
  async function rejectCom(id: string) { await api.post(`/api/community/admin/comments/${id}/reject`, {}); setPcoms((l) => l.filter((x) => x.id !== id)); }
  async function toggleMute(u: ModUser) {
    try {
      const r = await api.post<{ muted: boolean }>(`/api/community/admin/users/${u.id}/mute`, {});
      setUsers((l) => l.map((x) => x.id === u.id ? { ...x, muted: r.muted } : x));
    } catch (e: any) { alert(e?.message || "No se pudo cambiar el estado"); }
  }

  // legacy (comentarios de lecciones + feedback)
  async function togC(id: string, status: string) { await api.put(`/api/admin/comments/${id}?status=${status}`); await loadLegacy(); }
  async function delC(id: string) { await api.del(`/api/admin/comments/${id}`); await loadLegacy(); }
  async function togF(id: string, status: string) { await api.put(`/api/admin/feedback/${id}?status=${status}`); await loadLegacy(); }
  async function delF(id: string) { await api.del(`/api/admin/feedback/${id}`); await loadLegacy(); }

  return (
    <div className="grid" style={{ gap: 28 }}>
      {/* ───── Publicaciones pendientes ───── */}
      <section>
        <h2 style={{ fontSize: 16, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <Clock size={16} /> Publicaciones por aprobar {pposts.length > 0 && <span className="mod-count">{pposts.length}</span>}
        </h2>
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 12 }}>Las publicaciones de los alumnos no son visibles hasta que las apruebes aquí.</p>
        <div className="grid" style={{ gap: 10 }}>
          {pposts.map((p) => (
            <div key={p.id} className="card" style={{ padding: 16, display: "flex", gap: 14, alignItems: "flex-start" }}>
              {p.image_url && <img src={p.image_url} alt="" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 10, flex: "none" }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5 }} className="muted">{p.author.name} · {p.category}</div>
                {p.title && <div style={{ fontWeight: 700, fontSize: 14.5, marginTop: 2 }}>{p.title}</div>}
                <div style={{ fontSize: 13.5, marginTop: 3, whiteSpace: "pre-wrap" }}>{p.body}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 7, flex: "none" }}>
                <button className="btn btn-primary" style={{ padding: "7px 12px", fontSize: 12.5 }} onClick={() => approvePost(p.id)}><Check size={14} /> Aprobar</button>
                <button className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 12.5 }} onClick={() => rejectPost(p.id)}><X size={14} /> Rechazar</button>
              </div>
            </div>
          ))}
          {pposts.length === 0 && <span className="muted">No hay publicaciones pendientes. 🎉</span>}
        </div>
      </section>

      {/* ───── Comentarios pendientes (comunidad) ───── */}
      <section>
        <h2 style={{ fontSize: 16, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <Clock size={16} /> Comentarios por aprobar {pcoms.length > 0 && <span className="mod-count">{pcoms.length}</span>}
        </h2>
        <div className="grid" style={{ gap: 8 }}>
          {pcoms.map((c) => (
            <div key={c.id} className="card" style={{ padding: 14, display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14 }}>{c.body}</div>
                <div className="muted" style={{ fontSize: 12 }}>{c.author.name}{c.post_preview ? ` · en “${c.post_preview}”` : ""}</div>
              </div>
              <button className="btn btn-primary" style={{ padding: "6px 11px", fontSize: 12 }} onClick={() => approveCom(c.id)}><Check size={13} /> Aprobar</button>
              <button className="btn btn-ghost" style={{ padding: "6px 11px", fontSize: 12 }} onClick={() => rejectCom(c.id)}><X size={13} /> Rechazar</button>
            </div>
          ))}
          {pcoms.length === 0 && <span className="muted">No hay comentarios pendientes.</span>}
        </div>
      </section>

      {/* ───── Usuarios: bloquear comentarios ───── */}
      <section>
        <h2 style={{ fontSize: 16, marginBottom: 4 }}>Usuarios</h2>
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>Bloquea a un usuario para que no pueda publicar ni comentar en la comunidad.</p>
        <div className="card" style={{ padding: "8px 12px", display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Search size={15} className="muted" />
          <input placeholder="Buscar por nombre o correo…" value={uq}
            onChange={(e) => { setUq(e.target.value); loadUsers(e.target.value); }}
            style={{ flex: 1, background: "none", border: 0, outline: "none", color: "inherit", fontSize: 13.5 }} />
        </div>
        <div className="grid" style={{ gap: 7 }}>
          {users.map((u) => (
            <div key={u.id} className="card" style={{ padding: "11px 14px", display: "flex", alignItems: "center", gap: 12, opacity: u.muted ? .7 : 1 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{u.name} {u.muted && <span className="mod-blocked">Bloqueado</span>}</div>
                <div className="muted" style={{ fontSize: 12 }}>{u.email} · {u.role}</div>
              </div>
              {u.role !== "admin" && (
                u.muted
                  ? <button className="btn btn-ghost" style={{ padding: "6px 11px", fontSize: 12 }} onClick={() => toggleMute(u)}><UserCheck size={14} /> Reactivar</button>
                  : <button className="btn btn-ghost" style={{ padding: "6px 11px", fontSize: 12, color: "#fca5a5" }} onClick={() => toggleMute(u)}><UserX size={14} /> Bloquear</button>
              )}
            </div>
          ))}
          {users.length === 0 && <span className="muted">Sin usuarios.</span>}
        </div>
      </section>

      {/* ───── Comentarios de lecciones ───── */}
      <section>
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Comentarios de lecciones ({comments.length})</h2>
        <div className="grid" style={{ gap: 8 }}>
          {comments.map((c) => (
            <div key={c.id} className="card" style={{ padding: 14, display: "flex", alignItems: "center", gap: 12, opacity: c.status === "hidden" ? .5 : 1 }}>
              <div style={{ flex: 1 }}><div style={{ fontSize: 14 }}>{c.body}</div><div className="muted" style={{ fontSize: 12 }}>{c.author_name}</div></div>
              <button className="btn btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => togC(c.id, c.status === "hidden" ? "visible" : "hidden")}>{c.status === "hidden" ? "Mostrar" : "Ocultar"}</button>
              <button className="btn btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => delC(c.id)}>✕</button>
            </div>
          ))}
          {comments.length === 0 && <span className="muted">Sin comentarios.</span>}
        </div>
      </section>

      {/* ───── Feedback ───── */}
      <section>
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Feedback de la plataforma ({feedback.length})</h2>
        <div className="grid" style={{ gap: 8 }}>
          {feedback.map((f) => (
            <div key={f.id} className="card" style={{ padding: 14, display: "flex", alignItems: "center", gap: 12, opacity: f.status === "hidden" ? .5 : 1 }}>
              <div style={{ flex: 1 }}><div style={{ fontSize: 14 }}>{f.body}</div><div className="muted" style={{ fontSize: 12 }}>{f.author_name} · {"★".repeat(f.rating || 5)}</div></div>
              <button className="btn btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => togF(f.id, f.status === "hidden" ? "visible" : "hidden")}>{f.status === "hidden" ? "Mostrar" : "Ocultar"}</button>
              <button className="btn btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => delF(f.id)}>✕</button>
            </div>
          ))}
          {feedback.length === 0 && <span className="muted">Sin feedback.</span>}
        </div>
      </section>
    </div>
  );
}
