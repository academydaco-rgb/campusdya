import uuid
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func, delete
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.deps import get_current_user, require_admin
from app.models.user import User
from app.models.community import Post, PostLike, PostComment, PostCommentLike
from app.services import gamification as gam

router = APIRouter(prefix="/api/community", tags=["community"])

CATEGORIES = ["General", "Mis ventas", "Preguntas", "Recursos", "Preséntate", "Logros"]
REACTIONS = ["like", "love", "haha", "wow", "sad", "angry"]


class PostCreate(BaseModel):
    body: str
    category: str = "General"
    title: str | None = None
    image_url: str | None = None


class CommentCreate(BaseModel):
    body: str
    parent_id: uuid.UUID | None = None


class ReactIn(BaseModel):
    reaction: str = "like"


def _author(u: User | None):
    if not u:
        return {"id": None, "name": "Usuario", "avatar_url": None, "role": "alumno"}
    return {"id": str(u.id), "name": u.name, "avatar_url": u.avatar_url, "role": u.role}


@router.get("/categories")
async def categories(user: User = Depends(get_current_user)):
    return CATEGORIES


@router.get("/posts")
async def list_posts(category: str | None = None, sort: str = "recent", limit: int = 50,
                     db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    limit = max(1, min(100, limit))
    q = select(Post).where(Post.status == "visible")
    if category and category != "Todo":
        q = q.where(Post.category == category)
    posts = (await db.execute(q)).scalars().all()
    if not posts:
        return []
    ids = [p.id for p in posts]
    umap = {u.id: u for u in (await db.execute(select(User).where(User.id.in_([p.user_id for p in posts])))).scalars().all()}
    rc_rows = (await db.execute(select(PostLike.post_id, PostLike.reaction, func.count()).where(PostLike.post_id.in_(ids)).group_by(PostLike.post_id, PostLike.reaction))).all()
    reactions: dict = {}
    for pid, rx, n in rc_rows:
        reactions.setdefault(pid, {})[(rx or "like")] = int(n)
    cc = dict((await db.execute(select(PostComment.post_id, func.count()).where(PostComment.post_id.in_(ids), PostComment.status == "visible").group_by(PostComment.post_id))).all())
    my_rx = dict((await db.execute(select(PostLike.post_id, PostLike.reaction).where(PostLike.user_id == user.id, PostLike.post_id.in_(ids)))).all())
    out = []
    for p in posts:
        rx = reactions.get(p.id, {})
        total = sum(rx.values())
        out.append({
            "id": str(p.id), "category": p.category, "title": p.title, "body": p.body,
            "image_url": p.image_url, "pinned": bool(p.pinned), "created_at": p.created_at.isoformat(),
            "author": _author(umap.get(p.user_id)),
            "likes": total, "comments": int(cc.get(p.id, 0)),
            "reactions": rx, "reactions_total": total, "my_reaction": my_rx.get(p.id),
        })
    if sort == "top":
        out.sort(key=lambda x: (x["pinned"], x["likes"], x["created_at"]), reverse=True)
    else:
        out.sort(key=lambda x: (x["pinned"], x["created_at"]), reverse=True)
    return out[:limit]


@router.post("/posts")
async def create_post(data: PostCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    body = (data.body or "").strip()
    if not body:
        raise HTTPException(status_code=400, detail="Escribe algo para publicar")
    cat = data.category if data.category in CATEGORIES else "General"
    p = Post(user_id=user.id, category=cat, title=(data.title or None), body=body, image_url=(data.image_url or None))
    db.add(p)
    if user.role not in ("admin", "instructor"):
        await gam.activity(db, user.id, gam.XP_POST, "post")
    await db.commit()
    await db.refresh(p)
    return {"id": str(p.id), "ok": True}


@router.post("/posts/{post_id}/like")
async def toggle_like(post_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    existing = (await db.execute(select(PostLike).where(PostLike.user_id == user.id, PostLike.post_id == post_id))).scalar_one_or_none()
    if existing:
        await db.execute(delete(PostLike).where(PostLike.id == existing.id))
        liked = False
    else:
        db.add(PostLike(user_id=user.id, post_id=post_id))
        liked = True
    await db.commit()
    n = (await db.execute(select(func.count()).select_from(PostLike).where(PostLike.post_id == post_id))).scalar_one()
    return {"liked": liked, "likes": int(n)}


@router.post("/posts/{post_id}/react")
async def react(post_id: uuid.UUID, data: ReactIn, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    rx = (data.reaction or "like").strip().lower()
    if rx not in REACTIONS:
        rx = "like"
    existing = (await db.execute(select(PostLike).where(PostLike.user_id == user.id, PostLike.post_id == post_id))).scalar_one_or_none()
    if existing:
        if existing.reaction == rx:
            await db.delete(existing); mine = None
        else:
            existing.reaction = rx; mine = rx
    else:
        db.add(PostLike(user_id=user.id, post_id=post_id, reaction=rx)); mine = rx
    await db.commit()
    rows = (await db.execute(select(PostLike.reaction, func.count()).where(PostLike.post_id == post_id).group_by(PostLike.reaction))).all()
    counts = {(r or "like"): int(n) for r, n in rows}
    return {"my_reaction": mine, "reactions": counts, "reactions_total": sum(counts.values())}


@router.get("/posts/{post_id}/comments")
async def list_comments(post_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (await db.execute(select(PostComment).where(PostComment.post_id == post_id, PostComment.status == "visible").order_by(PostComment.created_at))).scalars().all()
    if not rows:
        return []
    cids = [c.id for c in rows]
    umap = {u.id: u for u in (await db.execute(select(User).where(User.id.in_([c.user_id for c in rows])))).scalars().all()}
    rx_rows = (await db.execute(select(PostCommentLike.comment_id, PostCommentLike.reaction, func.count()).where(PostCommentLike.comment_id.in_(cids)).group_by(PostCommentLike.comment_id, PostCommentLike.reaction))).all()
    rxmap: dict = {}
    for cid, rx, n in rx_rows:
        rxmap.setdefault(cid, {})[(rx or "like")] = int(n)
    my_rx = dict((await db.execute(select(PostCommentLike.comment_id, PostCommentLike.reaction).where(PostCommentLike.user_id == user.id, PostCommentLike.comment_id.in_(cids)))).all())

    def ser(c):
        rx = rxmap.get(c.id, {})
        return {"id": str(c.id), "body": c.body, "created_at": c.created_at.isoformat(),
                "author": _author(umap.get(c.user_id)), "parent_id": (str(c.parent_id) if c.parent_id else None),
                "reactions": rx, "reactions_total": sum(rx.values()), "my_reaction": my_rx.get(c.id), "replies": []}

    smap = {c.id: ser(c) for c in rows}
    roots = []
    for c in rows:
        node = smap[c.id]
        if c.parent_id and c.parent_id in smap:
            smap[c.parent_id]["replies"].append(node)
        else:
            roots.append(node)
    return roots


@router.post("/posts/{post_id}/comments")
async def add_comment(post_id: uuid.UUID, data: CommentCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    body = (data.body or "").strip()
    if not body:
        raise HTTPException(status_code=400, detail="Escribe un comentario")
    post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one_or_none()
    if not post:
        raise HTTPException(status_code=404, detail="Publicación no encontrada")
    parent_id = data.parent_id
    if parent_id:
        parent = (await db.execute(select(PostComment).where(PostComment.id == parent_id, PostComment.post_id == post_id))).scalar_one_or_none()
        parent_id = (parent.parent_id or parent.id) if parent else None
    c = PostComment(post_id=post_id, user_id=user.id, body=body, parent_id=parent_id)
    db.add(c)
    if user.role not in ("admin", "instructor"):
        await gam.activity(db, user.id, gam.XP_COMMENT, "comment")
    await db.commit()
    await db.refresh(c)
    return {"id": str(c.id), "ok": True}


@router.post("/comments/{comment_id}/react")
async def comment_react(comment_id: uuid.UUID, data: ReactIn, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    rx = (data.reaction or "like").strip().lower()
    if rx not in REACTIONS:
        rx = "like"
    existing = (await db.execute(select(PostCommentLike).where(PostCommentLike.user_id == user.id, PostCommentLike.comment_id == comment_id))).scalar_one_or_none()
    if existing:
        if existing.reaction == rx:
            await db.delete(existing); mine = None
        else:
            existing.reaction = rx; mine = rx
    else:
        db.add(PostCommentLike(user_id=user.id, comment_id=comment_id, reaction=rx)); mine = rx
    await db.commit()
    rows = (await db.execute(select(PostCommentLike.reaction, func.count()).where(PostCommentLike.comment_id == comment_id).group_by(PostCommentLike.reaction))).all()
    counts = {(r or "like"): int(n) for r, n in rows}
    return {"my_reaction": mine, "reactions": counts, "reactions_total": sum(counts.values())}


@router.delete("/comments/{comment_id}")
async def delete_comment(comment_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    c = (await db.execute(select(PostComment).where(PostComment.id == comment_id))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Comentario no encontrado")
    if c.user_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="No puedes borrar este comentario")
    await db.execute(delete(PostComment).where((PostComment.id == comment_id) | (PostComment.parent_id == comment_id)))
    await db.commit()
    return {"ok": True}


@router.delete("/posts/{post_id}")
async def delete_post(post_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one_or_none()
    if not post:
        raise HTTPException(status_code=404, detail="No encontrada")
    if post.user_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="No puedes borrar esta publicación")
    await db.execute(delete(Post).where(Post.id == post_id))
    await db.commit()
    return {"ok": True}


@router.post("/posts/{post_id}/pin")
async def pin_post(post_id: uuid.UUID, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one_or_none()
    if not post:
        raise HTTPException(status_code=404, detail="No encontrada")
    post.pinned = not post.pinned
    await db.commit()
    return {"ok": True, "pinned": post.pinned}
