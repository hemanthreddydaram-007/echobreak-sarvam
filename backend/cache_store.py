import hashlib
import json
import os
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Deque, Dict, Optional

CACHE_DIR = Path(__file__).parent / "cache"
CACHE_DIR.mkdir(exist_ok=True)

DEFAULT_CACHE_TTL_SECONDS = int(os.getenv("CACHE_TTL_SECONDS", "86400"))  # 24h
DEFAULT_CACHE_MAX_ENTRIES = int(os.getenv("CACHE_MAX_ENTRIES", "100"))
_cache_lock = threading.Lock()


def make_cache_key(namespace: str, payload: Dict[str, Any]) -> str:
    canonical = json.dumps({"ns": namespace, "p": payload}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _is_expired(path: Path, ttl_seconds: int) -> bool:
    if ttl_seconds <= 0:
        return True
    try:
        age = time.time() - path.stat().st_mtime
        return age > ttl_seconds
    except OSError:
        return True


def _safe_mtime(path: Path) -> float:
    try:
        return path.stat().st_mtime
    except OSError:
        return 0.0


def prune_cache(
    ttl_seconds: Optional[int] = None,
    max_entries: Optional[int] = None,
) -> Dict[str, int]:
    """Remove expired cache entries and trim oldest entries beyond max_entries."""
    ttl = DEFAULT_CACHE_TTL_SECONDS if ttl_seconds is None else ttl_seconds
    cap = DEFAULT_CACHE_MAX_ENTRIES if max_entries is None else max_entries
    removed_expired = 0
    removed_overflow = 0

    with _cache_lock:
        files = sorted(
            (p for p in CACHE_DIR.glob("*.json") if p.is_file()),
            key=_safe_mtime,
            reverse=True,
        )
        active = []
        for p in files:
            if _is_expired(p, ttl):
                try:
                    p.unlink(missing_ok=True)
                    removed_expired += 1
                except OSError:
                    pass
            else:
                active.append(p)

        if cap >= 0 and len(active) > cap:
            for p in active[cap:]:
                try:
                    p.unlink(missing_ok=True)
                    removed_overflow += 1
                except OSError:
                    pass

    return {
        "removed_expired": removed_expired,
        "removed_overflow": removed_overflow,
        "remaining": max(0, min(len(active), cap)) if cap >= 0 else 0,
    }


def get_cache_stats() -> Dict[str, Any]:
    files = [p for p in CACHE_DIR.glob("*.json") if p.is_file()]
    total_bytes = 0
    for p in files:
        try:
            total_bytes += p.stat().st_size
        except OSError:
            pass
    return {
        "entry_count": len(files),
        "total_bytes": total_bytes,
        "ttl_seconds": DEFAULT_CACHE_TTL_SECONDS,
        "max_entries": DEFAULT_CACHE_MAX_ENTRIES,
        "stores_base64_audio": True,
        "retention_note": "Cache entries store SHA-256 keyed base64 WAV audio to conserve credits and are pruned automatically by TTL and max entry cap.",
    }


def get_cached(key: str, ttl_seconds: Optional[int] = None) -> Optional[Dict[str, Any]]:
    ttl = DEFAULT_CACHE_TTL_SECONDS if ttl_seconds is None else ttl_seconds
    path = CACHE_DIR / f"{key}.json"
    with _cache_lock:
        if not path.exists():
            return None
        if _is_expired(path, ttl):
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
            return None
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            return None


def set_cached(key: str, data: Dict[str, Any]) -> None:
    path = CACHE_DIR / f"{key}.json"
    with _cache_lock:
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    prune_cache()


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 25, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, client_id: str) -> bool:
        now = time.time()
        with self._lock:
            q = self._hits[client_id]
            while q and (now - q[0]) > self.window_seconds:
                q.popleft()
            if len(q) >= self.max_requests:
                return False
            q.append(now)
            # Opportunistically evict stale IP keys to bound memory usage
            if len(self._hits) > 1000:
                stale = [
                    cid for cid, hits in self._hits.items()
                    if not hits or (now - hits[-1]) > self.window_seconds
                ]
                for cid in stale:
                    self._hits.pop(cid, None)
            return True
