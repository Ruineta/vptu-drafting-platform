import asyncio
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool

from backend.app.core.config import settings
from backend.app.models.base import Base

ROOT_DIR = Path(__file__).resolve().parent.parent.parent.parent


def _prepare_database_config(raw_url: str):
    url = raw_url
    connect_args = {}
    engine_kwargs = {}

    if url.startswith("sqlite+aiosqlite:///") and not url.startswith("sqlite+aiosqlite:////"):
        rel_part = url.replace("sqlite+aiosqlite:///", "")
        abs_path = (ROOT_DIR / rel_part).resolve().as_posix()
        url = f"sqlite+aiosqlite:///{abs_path}"
        return url, connect_args, engine_kwargs

    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+asyncpg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)

    if url.startswith("postgresql+asyncpg://"):
        parts = urlsplit(url)
        query_items = dict(parse_qsl(parts.query, keep_blank_values=True))
        sslmode = query_items.pop("sslmode", None)
        query_items.pop("channel_binding", None)
        if sslmode and sslmode != "disable":
            connect_args["ssl"] = "require"
        # Tương thích PgBouncer/Transaction Pooler (Neon/Supabase) & Serverless event loops
        connect_args["statement_cache_size"] = 0
        engine_kwargs["poolclass"] = NullPool
        url = urlunsplit(
            (parts.scheme, parts.netloc, parts.path, urlencode(query_items), parts.fragment)
        )

    return url, connect_args, engine_kwargs


DATABASE_URL, CONNECT_ARGS, ENGINE_KWARGS = _prepare_database_config(settings.DATABASE_URL)

engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    future=True,
    connect_args=CONNECT_ARGS,
    **ENGINE_KWARGS,
)

AsyncSessionLocal = sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


async def _ensure_column_migrations(conn):
    dialect = conn.dialect.name
    migrations = [
        ("users", "authz_version", "INTEGER NOT NULL DEFAULT 1"),
        ("section_permissions", "granted_by", "VARCHAR(36)"),
        ("tasks", "outline_content", "TEXT"),
        ("tasks", "feedback_deadline", "DATETIME" if dialect == "sqlite" else "TIMESTAMP"),
        ("document_sections", "yjs_state", "BLOB" if dialect == "sqlite" else "BYTEA"),
        ("section_revisions", "yjs_state", "BLOB" if dialect == "sqlite" else "BYTEA"),
    ]
    for table_name, col_name, col_def in migrations:
        if dialect == "sqlite":
            res = await conn.execute(text(f"PRAGMA table_info({table_name})"))
            cols = {row[1] for row in res.fetchall()}
            if col_name not in cols:
                await conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}"))
        else:
            await conn.execute(
                text(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS {col_name} {col_def}")
            )

    await sync_session_policy_index(conn)


async def sync_session_policy_index(conn=None) -> None:
    """Đồng bộ Partial Unique Index 1 tài khoản / 1 phiên theo cấu hình SINGLE_ACCOUNT_PER_DEVICE."""
    if conn is None:
        async with engine.begin() as owned_conn:
            await sync_session_policy_index(owned_conn)
        return

    dialect = conn.dialect.name
    if not settings.SINGLE_ACCOUNT_PER_DEVICE:
        await conn.execute(text("DROP INDEX IF EXISTS uq_one_active_session_per_user"))
        return

    # Ràng buộc cứng 1 tài khoản tối đa 1 phiên đang hoạt động (Partial Unique Index)
    if dialect == "sqlite":
        await conn.execute(
            text(
                "UPDATE user_sessions SET is_revoked = 1, revoked_reason = 'DEDUP_MIGRATION' "
                "WHERE is_revoked = 0 AND id NOT IN ("
                "  SELECT id FROM ("
                "    SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS rn "
                "    FROM user_sessions WHERE is_revoked = 0"
                "  ) WHERE rn = 1"
                ")"
            )
        )
        await conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_session_per_user "
                "ON user_sessions (user_id) WHERE is_revoked = 0"
            )
        )
    else:
        await conn.execute(
            text(
                "UPDATE user_sessions SET is_revoked = TRUE, revoked_reason = 'DEDUP_MIGRATION' "
                "WHERE is_revoked = FALSE AND id NOT IN ("
                "  SELECT id FROM ("
                "    SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS rn "
                "    FROM user_sessions WHERE is_revoked = FALSE"
                "  ) sub WHERE rn = 1"
                ")"
            )
        )
        await conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_session_per_user "
                "ON user_sessions (user_id) WHERE is_revoked = FALSE"
            )
        )


_schema_ready = False


async def init_db():
    global _schema_ready
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await _ensure_column_migrations(conn)
    _schema_ready = True


async def ensure_db_ready():
    if _schema_ready:
        return
    await init_db()


async def get_db():
    await ensure_db_ready()
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
