import uuid
from datetime import datetime
from sqlalchemy import String, Text, DateTime, Boolean
from sqlalchemy.orm import Mapped, mapped_column, validates
from app.core.database import Base
from app.models.base_mixin import TimestampMixin, uuid_pk


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)

    @validates("name")
    def _normalizar_nombre(self, _key, value):
        from app.services.text import nombre_propio
        return nombre_propio(value)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    role: Mapped[str] = mapped_column(String(20), default="alumno", nullable=False)   # admin|instructor|alumno
    status: Mapped[str] = mapped_column(String(20), default="invited", nullable=False) # active|invited|disabled
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    whatsapp: Mapped[str | None] = mapped_column(String(40), nullable=True)
    profile_type: Mapped[str | None] = mapped_column(String(20), nullable=True)  # dropshipper|proveedor|bodega
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    muted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)  # bloqueado para comentar/publicar en comunidad
