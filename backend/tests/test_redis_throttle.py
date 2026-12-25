"""Unit tests cho LoginThrottle hỗ trợ Redis sliding-window và fallback RAM."""
from __future__ import annotations

from app.auth import security


class FakeRedis:
    """Giả lập tối thiểu các lệnh ZSET/DELETE mà LoginThrottle sử dụng."""

    def __init__(self):
        self.sets: dict[str, dict[str, float]] = {}
        self.ttls: dict[str, int] = {}

    def zadd(self, key: str, mapping: dict[str, float]) -> None:
        bucket = self.sets.setdefault(key, {})
        bucket.update(mapping)

    def zremrangebyscore(self, key: str, min_score, max_score: float) -> None:
        bucket = self.sets.get(key)
        if not bucket:
            return
        for member in [m for m, s in bucket.items() if s <= max_score]:
            del bucket[member]

    def zcard(self, key: str) -> int:
        return len(self.sets.get(key, {}))

    def zrange(self, key: str, start: int, end: int, withscores: bool = False):
        items = sorted(self.sets.get(key, {}).items(), key=lambda x: x[1])
        sliced = items[start : None if end == -1 else end + 1]
        return sliced if withscores else [m for m, _ in sliced]

    def expire(self, key: str, seconds: int) -> None:
        self.ttls[key] = seconds

    def delete(self, key: str) -> None:
        self.sets.pop(key, None)


def test_throttle_uses_redis_shared_across_instances(monkeypatch):
    fake = FakeRedis()
    monkeypatch.setattr(security, "_get_redis", lambda: fake)

    # Hai instance đại diện cho 2 worker/replica FastAPI khác nhau
    worker_a = security.LoginThrottle(max_failures=3, window_seconds=60, prefix="login")
    worker_b = security.LoginThrottle(max_failures=3, window_seconds=60, prefix="login")

    worker_a.record_failure("user@test.com")
    worker_b.record_failure("user@test.com")
    assert worker_a.retry_after("user@test.com") == 0

    worker_a.record_failure("user@test.com")
    assert worker_b.retry_after("user@test.com") > 0

    worker_b.reset("user@test.com")
    assert worker_a.retry_after("user@test.com") == 0


def test_throttle_falls_back_to_memory_when_redis_errors(monkeypatch):
    class BrokenRedis:
        def zremrangebyscore(self, *args, **kwargs):
            raise RuntimeError("redis down")

        def zadd(self, *args, **kwargs):
            raise RuntimeError("redis down")

        def delete(self, *args, **kwargs):
            raise RuntimeError("redis down")

    monkeypatch.setattr(security, "_get_redis", lambda: BrokenRedis())
    t = security.LoginThrottle(max_failures=2, window_seconds=60, prefix="test")

    t.record_failure("a@test.com")
    assert t.retry_after("a@test.com") == 0
    t.record_failure("a@test.com")
    assert t.retry_after("a@test.com") > 0
    t.reset("a@test.com")
    assert t.retry_after("a@test.com") == 0


def test_get_redis_returns_none_without_env(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    security.reset_redis_client()
    assert security._get_redis() is None
