"use client";
import { useEffect, useRef, useState } from "react";
import { api, uploadImageUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import SectionHero from "@/components/SectionHero";
import { MessagesSquare, MessageCircle, Image as ImageIcon, X, Pin, Trash2, Send, Clock } from "lucide-react";

type Author = { id: string | null; name: string; avatar_url?: string | null; role: string };
type Post = {
  id: string; category: string; title?: string | null; body: string; image_url?: string | null;
  pinned: boolean; created_at: string; author: Author; likes: number; comments: number;
  reactions: Record<string, number>; reactions_total: number; my_reaction: string | null;
  status?: string; pending?: boolean;
};
type Cmt = {
  id: string; body: string; created_at: string; author: Author; parent_id: string | null;
  reactions: Record<string, number>; reactions_total: number; my_reaction: string | null;
  pending?: boolean; replies: Cmt[];
};
type PubProfile = {
  id: string; name: string; avatar_url?: string | null; bio?: string | null;
  whatsapp?: string | null; profile_type?: string | null; role?: string;
  badges?: { id: string; name: string; icon?: string | null; image_url?: string | null; diploma_title?: string | null }[];
  teaches?: { id: string; title: string; image_url?: string | null }[];
};

const CATS = ["General", "Mis ventas", "Preguntas", "Recursos", "Preséntate"];
const AVS = ["#6d28d9,#00ffff", "#0891b2,#06b6d4", "#7c3aed,#d946ef", "#166534,#22e67a", "#be185d,#fb7185", "#b45309,#f6c453"];
function grad(seed: string) { let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; return `linear-gradient(135deg,${AVS[h % AVS.length]})`; }
function ago(iso: string) {
  const s = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "ahora";
  const m = s / 60; if (m < 60) return `hace ${Math.floor(m)} min`;
  const h = m / 60; if (h < 24) return `hace ${Math.floor(h)} h`;
  const d = h / 24; if (d < 7) return `hace ${Math.floor(d)} d`;
  return new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short" });
}

// ── Reacciones estilo Facebook ──
const RX: Record<string, { e: string; l: string; c: string }> = {
  like: { e: "👍", l: "Me gusta", c: "#2d88ff" },
  love: { e: "❤️", l: "Me encanta", c: "#f33e58" },
  haha: { e: "😆", l: "Me divierte", c: "#f7b125" },
  wow: { e: "😮", l: "Me asombra", c: "#f7b125" },
  sad: { e: "😢", l: "Me entristece", c: "#f7b125" },
  angry: { e: "😡", l: "Me enoja", c: "#e9710f" },
};
const RX_ORDER = ["like", "love", "haha", "wow", "sad", "angry"];
function rxPresent(reactions: Record<string, number>) {
  return RX_ORDER.filter((k) => (reactions?.[k] || 0) > 0).sort((a, b) => (reactions[b] || 0) - (reactions[a] || 0));
}
function esEquipo(role: string) { return role === "admin" || role === "instructor"; }
function rolLabel(t?: string | null) {
  if (!t) return null;
  const m: Record<string, string> = { dropshipper: "Dropshipper", proveedor: "Proveedor", bodega: "Bodega" };
  return m[t] || t;
}

const profileCache: Record<string, PubProfile> = {};

function Avatar({ a, cls }: { a: Author; cls: string }) {
  return (
    <div className={cls} style={a.avatar_url ? { backgroundImage: `url(${a.avatar_url})` } : { background: grad(a.id || a.name) }}>
      {!a.avatar_url && a.name.charAt(0).toUpperCase()}
    </div>
  );
}

// ── Popup de perfil (foto + rol + descripción + insignias) ──
function ProfilePop({ author, children, mode = "hover" }: { author: Author; children: React.ReactNode; mode?: "hover" | "click" }) {
  const [show, setShow] = useState(false);
  const [prof, setProf] = useState<PubProfile | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const uid = author.id;

  async function fetchProf() {
    if (!uid) return;
    if (profileCache[uid]) setProf(profileCache[uid]); // muestra algo al instante…
    try { const d = await api.get<PubProfile>(`/api/users/${uid}/public?t=${Date.now()}`); profileCache[uid] = d; setProf(d); } catch { /* noop */ } // …y refresca con lo actual
  }
  function enter() {
    if (mode !== "hover" || !uid) return;
    timer.current = setTimeout(() => { setShow(true); fetchProf(); }, 300);
  }
  function leave() { if (mode !== "hover") return; if (timer.current) clearTimeout(timer.current); setShow(false); }
  function onClick(e: React.MouseEvent) {
    if (mode !== "click" || !uid) return;
    e.preventDefault(); e.stopPropagation();
    setShow((v) => { const n = !v; if (n) fetchProf(); return n; });
  }
  useEffect(() => {
    if (mode !== "click" || !show) return;
    const h = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setShow(false); };
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [mode, show]);

  const badges = prof?.badges || [];
  const card = (
    <div className={`cf-pop${mode === "click" ? " modal" : ""}`}
      onMouseEnter={() => { if (mode === "hover") setShow(true); }} onMouseLeave={leave} onClick={(e) => e.stopPropagation()}>
      {mode === "click" && <button type="button" className="cf-pop-x" onClick={() => setShow(false)} aria-label="Cerrar"><X size={16} /></button>}
      <div className="cf-pop-av" style={prof?.avatar_url ? { backgroundImage: `url(${prof.avatar_url})` } : { background: grad(uid || author.name) }}>
        {!prof?.avatar_url && author.name.charAt(0).toUpperCase()}
      </div>
      <div className="cf-pop-name">
        {prof?.name || author.name}
        {esEquipo(author.role) && <span className="cf-role">Equipo</span>}
      </div>
      {rolLabel(prof?.profile_type) && <div className="cf-pop-role">{rolLabel(prof?.profile_type)}</div>}
      <div className={`cf-pop-bio${prof?.bio ? "" : " muted"}`}>{prof?.bio || "Este usuario aún no tiene descripción."}</div>
      {esEquipo(prof?.role || author.role) ? (
        (prof?.teaches && prof.teaches.length > 0) ? (
          <>
            <div className="cf-pop-sep">Diplomados que dicta</div>
            <div className="cf-pop-teaches">
              {prof.teaches.map((d) => (
                <span key={d.id} className="cf-pop-teach">
                  {d.image_url && <img src={d.image_url} alt="" />}
                  <span>{d.title}</span>
                </span>
              ))}
            </div>
          </>
        ) : null
      ) : (
        badges.length > 0 && (
          <>
            <div className="cf-pop-sep">Logros</div>
            <div className="cf-pop-badges">
              {badges.slice(0, 8).map((b) => b.image_url
                ? <img key={b.id} src={b.image_url} title={b.diploma_title || b.name} alt="" />
                : <span key={b.id} className="cf-pop-badge" title={b.name}>{b.icon || "★"}</span>)}
            </div>
          </>
        )
      )}
      {prof?.whatsapp && (
        <a className="cf-pop-wa" href={`https://wa.me/${prof.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noreferrer">
          <MessageCircle size={15} /> Escribir por WhatsApp
        </a>
      )}
    </div>
  );
  return (
    <span className="cf-pwrap" ref={wrapRef} onMouseEnter={enter} onMouseLeave={leave} onClick={onClick}>
      {children}
      {show && uid && (mode === "click" ? (
        <div className="cf-modal-back" onClick={(e) => { e.stopPropagation(); setShow(false); }}>{card}</div>
      ) : card)}
    </span>
  );
}

// ── Control de reacción: hover (desktop) + mantener presionado (celular) ──
function ReactionControl({ myReaction, onReact, compact }: { myReaction: string | null; onReact: (type: string) => void; compact?: boolean }) {
  const [show, setShow] = useState(false);
  const pressT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longRef = useRef(false);
  const cur = myReaction ? RX[myReaction] : null;

  function touchStart() {
    longRef.current = false;
    pressT.current = setTimeout(() => { longRef.current = true; setShow(true); }, 420);
  }
  function touchEnd() { if (pressT.current) clearTimeout(pressT.current); }
  function click() {
    if (longRef.current) { longRef.current = false; return; }
    onReact(myReaction || "like");
  }

  return (
    <div className={`cf-react${compact ? " sm" : ""}`} onMouseLeave={() => setShow(false)}>
      {show && (
        <>
          <div className="cf-rxback" onClick={() => setShow(false)} />
          <div className="cf-rxfly">
            {RX_ORDER.map((k) => (
              <button key={k} type="button" className="cf-rxopt" title={RX[k].l} onClick={() => { onReact(k); setShow(false); }}>{RX[k].e}</button>
            ))}
          </div>
        </>
      )}
      <button type="button" className={`cf-act${cur ? " reacted" : ""}`} style={cur ? { color: cur.c } : undefined}
        onMouseEnter={() => setShow(true)}
        onTouchStart={touchStart} onTouchEnd={touchEnd} onTouchMove={touchEnd}
        onClick={click}>
        <span className="cf-rxicon">{cur ? cur.e : "👍"}</span> {cur ? cur.l : "Me gusta"}
      </button>
    </div>
  );
}

// ── Un comentario (con reacción + responder); isReply = indentado ──
function CommentItem({ c, isReply, meId, onReact, onReply, onDelete }: {
  c: Cmt; isReply?: boolean; meId?: string | null;
  onReact: (cid: string, type: string) => void; onReply: (cid: string) => void; onDelete: (cid: string) => void;
}) {
  const sum = rxPresent(c.reactions);
  return (
    <div className={`cf-cmt${isReply ? " reply" : ""}`}>
      <ProfilePop author={c.author} mode="click"><Avatar a={c.author} cls="cf-ca" /></ProfilePop>
      <div className="cf-cb">
        <div className={`cf-bubble${c.pending ? " pend" : ""}`}>
          <div className="cf-cn">
            <span className="cf-cn-name">{c.author.name}</span>
            <ProfilePop author={c.author} mode="click"><span className="cf-verperfil">ver perfil</span></ProfilePop>
            {esEquipo(c.author.role) && <span className="cf-role">Equipo</span>}
            {c.pending && <span className="cf-pendtag"><Clock size={10} /> En revisión</span>}
          </div>
          <div className="cf-ct">{c.body}</div>
          {c.reactions_total > 0 && (
            <div className="cf-cbadge">{sum.slice(0, 2).map((k) => <span key={k}>{RX[k].e}</span>)}<b>{c.reactions_total}</b></div>
          )}
        </div>
        <div className="cf-cactions">
          <ReactionControl myReaction={c.my_reaction} onReact={(t) => onReact(c.id, t)} compact />
          <button type="button" className="cf-clink" onClick={() => onReply(c.id)}>Responder</button>
          <span className="cf-ct-time">{ago(c.created_at)}</span>
          {(meId && c.author.id === meId) && <button type="button" className="cf-clink danger" onClick={() => onDelete(c.id)}>Borrar</button>}
        </div>
      </div>
    </div>
  );
}

const PREVIEW = 3;

export default function Comunidad() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [posts, setPosts] = useState<Post[]>([]);
  const [cat, setCat] = useState("Todo");
  const [sort, setSort] = useState<"recent" | "top">("recent");
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(""); const [title, setTitle] = useState("");
  const [pcat, setPcat] = useState("General"); const [img, setImg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [cmts, setCmts] = useState<Record<string, Cmt[]>>({});
  const [cinput, setCinput] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const [replyOpen, setReplyOpen] = useState<Record<string, boolean>>({});
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  async function load() {
    const p = cat === "Todo" ? "" : `&category=${encodeURIComponent(cat)}`;
    try {
      const list = await api.get<Post[]>(`/api/community/posts?sort=${sort}${p}`);
      setPosts(list);
      // Precargar comentarios de los posts que tienen, para mostrar la vista previa de 3.
      const withC = list.filter((x) => x.comments > 0);
      const results = await Promise.all(withC.map(async (x) => {
        try { return [x.id, await api.get<Cmt[]>(`/api/community/posts/${x.id}/comments`)] as const; }
        catch { return [x.id, [] as Cmt[]] as const; }
      }));
      const map: Record<string, Cmt[]> = {};
      for (const [id, arr] of results) map[id] = arr;
      setCmts(map);
    } catch { setPosts([]); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [cat, sort]);

  // Cerrar lightbox con Escape
  useEffect(() => {
    if (!lightbox) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setLightbox(null); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [lightbox]);

  async function publish() {
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ ok: boolean; pending?: boolean }>("/api/community/posts", { body: body.trim(), category: pcat, title: title.trim() || null, image_url: img });
      setBody(""); setTitle(""); setImg(null); setPcat("General"); setOpen(false);
      if (r?.pending) setNotice("Tu publicación fue enviada y aparecerá cuando un administrador la apruebe.");
      else setNotice(null);
      await load();
    } catch { /* noop */ } finally { setBusy(false); }
  }

  async function pickImg(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    try { setImg(await uploadImageUser(f)); } catch { /* noop */ }
  }

  async function reactPost(p: Post, type: string) {
    try {
      const r = await api.post<{ my_reaction: string | null; reactions: Record<string, number>; reactions_total: number }>(`/api/community/posts/${p.id}/react`, { reaction: type });
      setPosts((ps) => ps.map((x) => x.id === p.id ? { ...x, my_reaction: r.my_reaction, reactions: r.reactions, reactions_total: r.reactions_total, likes: r.reactions_total } : x));
    } catch { /* noop */ }
  }

  function updateCmtTree(list: Cmt[], id: string, patch: Partial<Cmt>): Cmt[] {
    return list.map((c) => c.id === id ? { ...c, ...patch } : { ...c, replies: updateCmtTree(c.replies || [], id, patch) });
  }
  async function reactComment(postId: string, cid: string, type: string) {
    try {
      const res = await api.post<{ my_reaction: string | null; reactions: Record<string, number>; reactions_total: number }>(`/api/community/comments/${cid}/react`, { reaction: type });
      setCmts((s) => ({ ...s, [postId]: updateCmtTree(s[postId] || [], cid, { my_reaction: res.my_reaction, reactions: res.reactions, reactions_total: res.reactions_total }) }));
    } catch { /* noop */ }
  }

  async function reloadComments(postId: string) {
    try { const list = await api.get<Cmt[]>(`/api/community/posts/${postId}/comments`); setCmts((s) => ({ ...s, [postId]: list })); return list; } catch { return null; }
  }

  function countAll(list: Cmt[]): number { return list.reduce((n, c) => n + 1 + countAll(c.replies || []), 0); }

  async function sendComment(p: Post) {
    const txt = (cinput[p.id] || "").trim(); if (!txt) return;
    try {
      const r = await api.post<{ ok: boolean; pending?: boolean }>(`/api/community/posts/${p.id}/comments`, { body: txt });
      setCinput((s) => ({ ...s, [p.id]: "" }));
      const list = await reloadComments(p.id);
      const total = list ? countAll(list) : undefined;
      if (total !== undefined) setPosts((ps) => ps.map((x) => x.id === p.id ? { ...x, comments: total } : x));
      if (r?.pending) setNotice("Tu comentario fue enviado y aparecerá cuando un administrador lo apruebe.");
    } catch { /* noop */ }
  }

  async function sendReply(postId: string, parentId: string) {
    const txt = (replyText[parentId] || "").trim(); if (!txt) return;
    try {
      const r = await api.post<{ ok: boolean; pending?: boolean }>(`/api/community/posts/${postId}/comments`, { body: txt, parent_id: parentId });
      setReplyText((s) => ({ ...s, [parentId]: "" }));
      setReplyOpen((s) => ({ ...s, [parentId]: false }));
      const list = await reloadComments(postId);
      if (list) setPosts((ps) => ps.map((x) => x.id === postId ? { ...x, comments: countAll(list) } : x));
      if (r?.pending) setNotice("Tu comentario fue enviado y aparecerá cuando un administrador lo apruebe.");
    } catch { /* noop */ }
  }

  async function delComment(postId: string, cid: string) {
    if (!confirm("¿Borrar este comentario?")) return;
    try {
      await api.del(`/api/community/comments/${cid}`);
      const list = await reloadComments(postId);
      if (list) setPosts((ps) => ps.map((x) => x.id === postId ? { ...x, comments: countAll(list) } : x));
    } catch { /* noop */ }
  }

  async function del(p: Post) {
    if (!confirm("¿Borrar esta publicación?")) return;
    try { await api.del(`/api/community/posts/${p.id}`); setPosts((ps) => ps.filter((x) => x.id !== p.id)); } catch { /* noop */ }
  }
  async function pin(p: Post) {
    try { const r = await api.post<{ pinned: boolean }>(`/api/community/posts/${p.id}/pin`, {}); setPosts((ps) => ps.map((x) => x.id === p.id ? { ...x, pinned: r.pinned } : x)); await load(); } catch { /* noop */ }
  }

  function focusComposer(pid: string) { inputRefs.current[pid]?.focus(); }

  return (
    <div className="cf-wrap">
      <SectionHero
        icon={<MessagesSquare size={14} />}
        badge="Comunidad"
        title="Comunidad"
        subtitle="Comparte tus avances, celebra tus ventas, haz preguntas y aprende con los demás emprendedores de Academy D&A."
      />

      {notice && (
        <div className="cf-notice">
          <Clock size={15} /> <span>{notice}</span>
          <button className="cf-x" onClick={() => setNotice(null)} aria-label="Cerrar"><X size={16} /></button>
        </div>
      )}

      {/* composer */}
      {!open ? (
        <div className="cf-comp" onClick={() => setOpen(true)}>
          {user && <Avatar a={{ id: user.id, name: user.name, avatar_url: user.avatar_url, role: user.role }} cls="cf-cav" />}
          <div className="cf-ph">Comparte algo con la comunidad…</div>
          <div className="cf-go"><Send size={15} /> Publicar</div>
        </div>
      ) : (
        <div className="cf-form">
          <div className="cf-form-head">
            <b>Nueva publicación</b>
            <button className="cf-x" onClick={() => setOpen(false)} aria-label="Cerrar"><X size={18} /></button>
          </div>
          <div className="cf-cats">
            {CATS.map((c) => <button key={c} className={`cf-chip${pcat === c ? " on" : ""}`} onClick={() => setPcat(c)}>{c}</button>)}
          </div>
          <input className="cf-in" placeholder="Título (opcional)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="cf-ta" placeholder="¿Qué quieres compartir?" value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
          {img && <div className="cf-prev" style={{ backgroundImage: `url(${img})` }}><button className="cf-x cf-prev-x" onClick={() => setImg(null)}><X size={16} /></button></div>}
          <div className="cf-form-foot">
            <button className="cf-attach" onClick={() => fileRef.current?.click()}><ImageIcon size={17} /> Imagen</button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickImg} />
            <button className="cf-pub" disabled={!body.trim() || busy} onClick={publish}>{busy ? "Publicando…" : "Publicar"}</button>
          </div>
        </div>
      )}

      {/* filtros */}
      <div className="cf-filters">
        {["Todo", ...CATS].map((c) => <button key={c} className={`cf-chip${cat === c ? " on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
        <button className="cf-sort" onClick={() => setSort((s) => s === "recent" ? "top" : "recent")}>
          Ordenar: {sort === "recent" ? "Recientes" : "Populares"}
        </button>
      </div>

      {/* feed */}
      {posts.length === 0 && <div className="cf-empty">Aún no hay publicaciones. ¡Sé el primero en compartir!</div>}
      {posts.map((p) => {
        const roots = cmts[p.id] || [];
        const expanded = !!showAll[p.id];
        const shown = expanded ? roots : roots.slice(0, PREVIEW);
        const hidden = roots.length - shown.length;
        return (
        <div key={p.id} className={`cf-post${p.pinned ? " pin" : ""}${p.pending ? " pending" : ""}`}>
          {p.pinned && <div className="cf-pin"><Pin size={11} /> Fijado</div>}
          {p.pending && <div className="cf-pendbar"><Clock size={12} /> En revisión — visible solo para ti hasta que un administrador la apruebe</div>}
          <div className="cf-head">
            <ProfilePop author={p.author}><Avatar a={p.author} cls="cf-av" /></ProfilePop>
            <div className="cf-who">
              <div className="cf-whorow">
                <ProfilePop author={p.author}>
                  <span className="cf-name">{p.author.name}{esEquipo(p.author.role) && <span className="cf-role">Equipo</span>}</span>
                </ProfilePop>
                <ProfilePop author={p.author} mode="click"><span className="cf-verperfil">ver perfil</span></ProfilePop>
              </div>
              <div className="cf-meta">{ago(p.created_at)}</div>
            </div>
            <span className="cf-cat">{p.category}</span>
          </div>
          {p.image_url ? (
            <div className="cf-split">
              <div className="cf-split-txt">
                {p.title && <div className="cf-title">{p.title}</div>}
                <div className="cf-body">{p.body}</div>
              </div>
              <button type="button" className="cf-imgbtn cf-split-img" onClick={() => setLightbox(p.image_url!)} aria-label="Ampliar imagen">
                <img className="cf-img" src={p.image_url} alt="" loading="lazy" />
                <span className="cf-imgzoom">⤢</span>
              </button>
            </div>
          ) : (
            <>
              {p.title && <div className="cf-title">{p.title}</div>}
              <div className="cf-body">{p.body}</div>
            </>
          )}

          {(p.reactions_total > 0 || p.comments > 0) && (
            <div className="cf-stats">
              {p.reactions_total > 0 ? (
                <div className="cf-rxsum">
                  <span className="cf-rxbubbles">{rxPresent(p.reactions).slice(0, 3).map((k) => <span key={k} className="cf-rxb">{RX[k].e}</span>)}</span>
                  <span>{p.reactions_total}</span>
                </div>
              ) : <span />}
              {p.comments > 0 && <span className="cf-cmtcount">{p.comments} comentario{p.comments !== 1 ? "s" : ""}</span>}
            </div>
          )}

          <div className="cf-foot">
            <ReactionControl myReaction={p.my_reaction} onReact={(t) => reactPost(p, t)} />
            <button className="cf-act" onClick={() => focusComposer(p.id)}><MessageCircle size={17} /> Comentar</button>
            {isAdmin && <button className="cf-act cf-admin" onClick={() => pin(p)} title="Fijar"><Pin size={15} /></button>}
            {(isAdmin || p.author.id === user?.id) && <button className="cf-act cf-admin" onClick={() => del(p)} title="Borrar"><Trash2 size={15} /></button>}
          </div>

          <div className="cf-cmts">
            {hidden > 0 && !expanded && (
              <button className="cf-vermas" onClick={() => setShowAll((s) => ({ ...s, [p.id]: true }))}>
                Ver {hidden} comentario{hidden !== 1 ? "s" : ""} más
              </button>
            )}
            {shown.map((c) => (
              <div key={c.id} className="cf-cthread">
                <CommentItem c={c} meId={user?.id} onReact={(cid, t) => reactComment(p.id, cid, t)} onReply={(cid) => setReplyOpen((s) => ({ ...s, [cid]: !s[cid] }))} onDelete={(cid) => delComment(p.id, cid)} />
                {(c.replies || []).map((rp) => (
                  <div key={rp.id} className="cf-replywrap">
                    <CommentItem c={rp} isReply meId={user?.id} onReact={(cid, t) => reactComment(p.id, cid, t)} onReply={() => setReplyOpen((s) => ({ ...s, [c.id]: !s[c.id] }))} onDelete={(cid) => delComment(p.id, cid)} />
                  </div>
                ))}
                {replyOpen[c.id] && (
                  <div className="cf-cbox reply">
                    {user && <Avatar a={{ id: user.id, name: user.name, avatar_url: user.avatar_url, role: user.role }} cls="cf-ca" />}
                    <input autoFocus placeholder={`Responder a ${c.author.name}…`} value={replyText[c.id] || ""}
                      onChange={(e) => setReplyText((s) => ({ ...s, [c.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter") sendReply(p.id, c.id); }} />
                    <button onClick={() => sendReply(p.id, c.id)}><Send size={15} /></button>
                  </div>
                )}
              </div>
            ))}
            {expanded && roots.length > PREVIEW && (
              <button className="cf-vermas ghost" onClick={() => setShowAll((s) => ({ ...s, [p.id]: false }))}>Ver menos</button>
            )}
            <div className="cf-cbox">
              {user && <Avatar a={{ id: user.id, name: user.name, avatar_url: user.avatar_url, role: user.role }} cls="cf-ca" />}
              <input ref={(el) => { inputRefs.current[p.id] = el; }} placeholder="Escribe un comentario…" value={cinput[p.id] || ""}
                onChange={(e) => setCinput((s) => ({ ...s, [p.id]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") sendComment(p); }} />
              <button onClick={() => sendComment(p)}><Send size={15} /></button>
            </div>
          </div>
        </div>
      );})}

      {/* Lightbox de imagen */}
      {lightbox && (
        <div className="cf-lb" onClick={() => setLightbox(null)}>
          <button className="cf-lb-x" onClick={() => setLightbox(null)} aria-label="Cerrar"><X size={22} /></button>
          <img src={lightbox} alt="" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}
