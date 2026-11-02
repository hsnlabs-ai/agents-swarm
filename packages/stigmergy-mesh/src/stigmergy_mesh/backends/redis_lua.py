"""Distributed Redis Lua storage adapter for Stigmergy Mesh."""

from __future__ import annotations

import hashlib
import json
import random
from collections.abc import Sequence
from typing import Any

from stigmergy_mesh.policies import TrailPolicy
from stigmergy_mesh.types import DecisionReason, DecisionTrace, TrailRecord

_LUA_ACQUIRE_SCRIPT = """
local t = redis.call('TIME')
local now = tonumber(t[1]) + (tonumber(t[2]) / 1000000.0)
local ln2 = 0.6931471805599453

local ns = ARGV[1]
local ch = ARGV[2]
local half_life = tonumber(ARGV[3])
local alarm_hl = tonumber(ARGV[4])
local fp_hl = tonumber(ARGV[5])
local min_floor = tonumber(ARGV[6])
local max_ceiling = tonumber(ARGV[7])
local init_attract = tonumber(ARGV[8])
local fp_step = tonumber(ARGV[9])
local fp_weight = tonumber(ARGV[10])
local k_half = tonumber(ARGV[11])
local hill_n = tonumber(ARGV[12])
local q_thresh = tonumber(ARGV[13])
local temp = tonumber(ARGV[14])
local rand_u = tonumber(ARGV[15])
local num_candidates = tonumber(ARGV[16])

local idx_key = KEYS[1]
local window_sec = 3.0 * alarm_hl
local max_entries = 2 * k_half

local function decay(val, dt, hl)
    if val <= 0.0 then return 0.0 end
    local d = math.max(0.0, dt)
    return val * math.exp(-(ln2 / hl) * d)
end

local function parse_origins(ring_json, curr_now)
    local latest = {}
    if ring_json and ring_json ~= "" and ring_json ~= "[]" then
        for oid, ts_str in string.gmatch(ring_json, '%["([^"]+)",%s*([%d%.eE%+%-]+)%]') do
            local ts = tonumber(ts_str)
            if ts then
                local age = math.max(0.0, curr_now - ts)
                if age <= window_sec then
                    if latest[oid] == nil or ts > latest[oid] then
                        latest[oid] = ts
                    end
                end
            end
        end
    end
    local items = {}
    for oid, ts in pairs(latest) do
        table.insert(items, {oid, ts})
    end
    table.sort(items, function(a, b) return a[2] < b[2] end)
    if max_entries > 0 and #items > max_entries then
        local sliced = {}
        for i = #items - max_entries + 1, #items do
            table.insert(sliced, items[i])
        end
        items = sliced
    end
    return items, #items
end

local function encode_origins(items)
    if #items == 0 then return "[]" end
    local parts = {}
    for i = 1, #items do
        parts[i] = string.format('["%s",%.6f]', tostring(items[i][1]), tonumber(items[i][2]))
    end
    return "[" .. table.concat(parts, ",") .. "]"
end

local function hill_factor(u)
    if u <= 0 then return 0.0 end
    local up = u ^ hill_n
    local kp = k_half ^ hill_n
    return up / (kp + up)
end

local traces = {}
local states = {}

for i = 1, num_candidates do
    local t_key = KEYS[i + 1]
    local r_key = ARGV[16 + i]
    local raw = redis.call('HGETALL', t_key)
    local attract = init_attract
    local alarm = 0.0
    local fp = 0.0
    local updated_at = now
    local ring_json = "[]"
    local preview = ""
    local schema_v = 1

    if #raw > 0 then
        local map = {}
        for j = 1, #raw, 2 do
            map[raw[j]] = raw[j + 1]
        end
        attract = tonumber(map['attract']) or init_attract
        alarm = tonumber(map['alarm']) or 0.0
        fp = tonumber(map['footprint']) or 0.0
        updated_at = tonumber(map['updated_at']) or now
        ring_json = map['origin_ring'] or "[]"
        preview = map['preview'] or ""
        schema_v = tonumber(map['v']) or 1
    end

    local dt = math.max(0.0, now - updated_at)
    local d_attract = decay(attract, dt, half_life)
    local d_alarm = decay(alarm, dt, alarm_hl)
    local d_fp = decay(fp, dt, fp_hl)
    local pruned_ring, u_origins = parse_origins(ring_json, now)
    local h = hill_factor(u_origins)
    local eff_alarm = d_alarm * h
    local raw_score = d_attract - eff_alarm - (fp_weight * d_fp)
    local comp_score = math.min(max_ceiling, math.max(min_floor, raw_score))

    local reason = "NORMAL"
    if eff_alarm >= q_thresh and u_origins >= k_half then
        reason = "ANTIGEN_QUARANTINED"
    elseif raw_score <= min_floor then
        reason = "MIN_FLOOR_PROBE"
    elseif d_alarm > min_floor and u_origins > 0 and u_origins < k_half then
        reason = "QUORUM_SUPPRESSED"
    elseif raw_score >= max_ceiling then
        reason = "MAX_CLAMPED"
    end

    traces[i] = {
        r_key, tostring(now), tostring(dt), tostring(d_attract),
        tostring(d_alarm), tostring(d_fp), tostring(u_origins),
        tostring(h), tostring(comp_score), reason, comp_score
    }
    states[i] = {
        key = t_key,
        r_key = r_key,
        d_attract = d_attract,
        d_alarm = d_alarm,
        d_fp = d_fp,
        ring = pruned_ring,
        preview = preview,
        v = schema_v
    }
end

local win_idx = 1
local u = math.max(0.0, math.min(0.999999999999, rand_u))
if num_candidates > 1 then
    if temp <= 0.0 then
        if u < min_floor then
            win_idx = (math.floor((u / min_floor) * num_candidates) % num_candidates) + 1
        else
            local best_s = traces[1][11]
            for i = 2, num_candidates do
                if traces[i][11] > best_s then
                    best_s = traces[i][11]
                    win_idx = i
                end
            end
        end
    else
        local inv_t = 1.0 / temp
        local weights = {}
        local total = 0.0
        for i = 1, num_candidates do
            local w = math.max(min_floor, traces[i][11]) ^ inv_t
            weights[i] = w
            total = total + w
        end
        if total > 0.0 then
            local thresh = u * total
            local cum = 0.0
            win_idx = num_candidates
            for i = 1, num_candidates do
                cum = cum + weights[i]
                if thresh < cum then
                    win_idx = i
                    break
                end
            end
        end
    end
end

local st = states[win_idx]
local new_attract = math.min(max_ceiling, math.max(min_floor, st.d_attract))
local new_alarm = st.d_alarm
local new_fp = math.min(max_ceiling, st.d_fp + fp_step)
local encoded_ring = encode_origins(st.ring)

redis.call(
    'HSET', st.key,
    'attract', tostring(new_attract),
    'alarm', tostring(new_alarm),
    'footprint', tostring(new_fp),
    'updated_at', tostring(now),
    'origin_ring', encoded_ring,
    'preview', st.preview,
    'v', tostring(st.v)
)
redis.call('ZADD', idx_key, now, st.r_key)

local out = {tostring(win_idx), tostring(num_candidates)}
for i = 1, num_candidates do
    for j = 1, 10 do
        table.insert(out, traces[i][j])
    end
end
return out
"""

_LUA_RECORD_OUTCOME_SCRIPT = """
local t = redis.call('TIME')
local now = tonumber(t[1]) + (tonumber(t[2]) / 1000000.0)
local ln2 = 0.6931471805599453

local idx_key = KEYS[1]
local t_key = KEYS[2]
local idemp_key = KEYS[3]

local ns = ARGV[1]
local ch = ARGV[2]
local r_key = ARGV[3]
local half_life = tonumber(ARGV[4])
local alarm_hl = tonumber(ARGV[5])
local fp_hl = tonumber(ARGV[6])
local min_floor = tonumber(ARGV[7])
local max_ceiling = tonumber(ARGV[8])
local init_attract = tonumber(ARGV[9])
local reinf_delta = tonumber(ARGV[10])
local alarm_delta = tonumber(ARGV[11])
local cross_inh = tonumber(ARGV[12])
local fp_weight = tonumber(ARGV[13])
local k_half = tonumber(ARGV[14])
local hill_n = tonumber(ARGV[15])
local q_thresh = tonumber(ARGV[16])
local max_keys = tonumber(ARGV[17])
local score = tonumber(ARGV[18])
local origin_id = ARGV[19]
local has_event_id = tonumber(ARGV[20])
local idemp_ttl = math.max(1, math.ceil(tonumber(ARGV[21])))
local new_preview = ARGV[22]
local key_prefix = ARGV[23]

if has_event_id == 1 then
    local set_ok = redis.call('SET', idemp_key, '1', 'NX', 'EX', idemp_ttl)
    if not set_ok then
        return {}
    end
end

local window_sec = 3.0 * alarm_hl
local max_entries = 2 * k_half

local function decay(val, dt, hl)
    if val <= 0.0 then return 0.0 end
    local d = math.max(0.0, dt)
    return val * math.exp(-(ln2 / hl) * d)
end

local function parse_origins(ring_json, curr_now, extra_oid)
    local latest = {}
    if ring_json and ring_json ~= "" and ring_json ~= "[]" then
        for oid, ts_str in string.gmatch(ring_json, '%["([^"]+)",%s*([%d%.eE%+%-]+)%]') do
            local ts = tonumber(ts_str)
            if ts then
                local age = math.max(0.0, curr_now - ts)
                if age <= window_sec then
                    if latest[oid] == nil or ts > latest[oid] then
                        latest[oid] = ts
                    end
                end
            end
        end
    end
    if extra_oid ~= nil then
        latest[extra_oid] = curr_now
    end
    local items = {}
    for oid, ts in pairs(latest) do
        table.insert(items, {oid, ts})
    end
    table.sort(items, function(a, b) return a[2] < b[2] end)
    if max_entries > 0 and #items > max_entries then
        local sliced = {}
        for i = #items - max_entries + 1, #items do
            table.insert(sliced, items[i])
        end
        items = sliced
    end
    return items, #items
end

local function encode_origins(items)
    if #items == 0 then return "[]" end
    local parts = {}
    for i = 1, #items do
        parts[i] = string.format('["%s",%.6f]', tostring(items[i][1]), tonumber(items[i][2]))
    end
    return "[" .. table.concat(parts, ",") .. "]"
end

local function hill_factor(u)
    if u <= 0 then return 0.0 end
    local up = u ^ hill_n
    local kp = k_half ^ hill_n
    return up / (kp + up)
end

local raw = redis.call('HGETALL', t_key)
local attract = init_attract
local alarm = 0.0
local fp = 0.0
local updated_at = now
local ring_json = "[]"
local preview = ""
local schema_v = 1

if #raw > 0 then
    local map = {}
    for j = 1, #raw, 2 do
        map[raw[j]] = raw[j + 1]
    end
    attract = tonumber(map['attract']) or init_attract
    alarm = tonumber(map['alarm']) or 0.0
    fp = tonumber(map['footprint']) or 0.0
    updated_at = tonumber(map['updated_at']) or now
    ring_json = map['origin_ring'] or "[]"
    preview = map['preview'] or ""
    schema_v = tonumber(map['v']) or 1
end

local dt = math.max(0.0, now - updated_at)
local d_attract = decay(attract, dt, half_life)
local d_alarm = decay(alarm, dt, alarm_hl)
local d_fp = decay(fp, dt, fp_hl)

local pruned_ring, u_origins
if score < 0.0 then
    pruned_ring, u_origins = parse_origins(ring_json, now, origin_id)
else
    pruned_ring, u_origins = parse_origins(ring_json, now, nil)
end

local new_attract = math.min(max_ceiling, math.max(min_floor, d_attract))
local new_alarm = d_alarm
local new_fp = d_fp

if score > 0.0 then
    new_attract = math.min(max_ceiling, math.max(min_floor, d_attract + score * reinf_delta))
    if d_alarm > min_floor then
        new_alarm = math.max(0.0, d_alarm - score * cross_inh * alarm_delta)
    end
elseif score < 0.0 then
    new_alarm = math.min(max_ceiling, d_alarm + math.abs(score) * alarm_delta)
end

if new_preview ~= "" then
    preview = new_preview
end

local encoded_ring = encode_origins(pruned_ring)

redis.call(
    'HSET', t_key,
    'attract', tostring(new_attract),
    'alarm', tostring(new_alarm),
    'footprint', tostring(new_fp),
    'updated_at', tostring(now),
    'origin_ring', encoded_ring,
    'preview', preview,
    'v', tostring(schema_v)
)
redis.call('ZADD', idx_key, now, r_key)

local card = redis.call('ZCARD', idx_key)
if card > max_keys then
    local excess = card - max_keys
    local victims = redis.call('ZRANGE', idx_key, 0, excess - 1)
    for _, v_rk in ipairs(victims) do
        redis.call('DEL', key_prefix .. v_rk)
    end
    redis.call('ZREMRANGEBYRANK', idx_key, 0, excess - 1)
end

local h = hill_factor(u_origins)
local eff_alarm = new_alarm * h
local raw_score = new_attract - eff_alarm - (fp_weight * new_fp)
local comp_score = math.min(max_ceiling, math.max(min_floor, raw_score))

local reason = "NORMAL"
if eff_alarm >= q_thresh and u_origins >= k_half then
    reason = "ANTIGEN_QUARANTINED"
elseif raw_score <= min_floor then
    reason = "MIN_FLOOR_PROBE"
elseif new_alarm > min_floor and u_origins > 0 and u_origins < k_half then
    reason = "QUORUM_SUPPRESSED"
elseif raw_score >= max_ceiling then
    reason = "MAX_CLAMPED"
end

return {
    r_key, tostring(now), "0.0", tostring(new_attract),
    tostring(new_alarm), tostring(new_fp), tostring(u_origins),
    tostring(h), tostring(comp_score), reason
}
"""


class RedisBackend:
    """Distributed Redis storage adapter using atomic EVALSHA Lua scripts and server TIME."""

    def __init__(
        self,
        redis_url: str = "redis://localhost:6379/0",
        client: Any | None = None,
    ) -> None:
        self._redis_url = redis_url
        if client is not None:
            self._client = client
        else:
            import redis  # Deferred so base install without [redis] succeeds

            self._client = redis.Redis.from_url(redis_url, decode_responses=True)
        self._closed = False
        self._acquire_sha = hashlib.sha1(_LUA_ACQUIRE_SCRIPT.encode("utf-8")).hexdigest()
        self._record_sha = hashlib.sha1(
            _LUA_RECORD_OUTCOME_SCRIPT.encode("utf-8")
        ).hexdigest()

    def _ensure_open(self) -> None:
        if self._closed:
            raise RuntimeError("RedisBackend is closed")

    @staticmethod
    def _trail_key(namespace: str, channel: str, route_key: str) -> str:
        return f"stigmergy:v1:{namespace}:{channel}:{route_key}"

    @staticmethod
    def _index_key(namespace: str, channel: str) -> str:
        return f"stigmergy:v1:{namespace}:index:{channel}"

    @staticmethod
    def _idemp_key(namespace: str, event_id: str) -> str:
        return f"stigmergy:v1:{namespace}:idemp:{event_id}"

    @staticmethod
    def _decode_str(val: Any) -> str:
        if isinstance(val, bytes):
            return val.decode("utf-8")
        return str(val)

    def _eval_lua(self, script: str, sha: str, keys: list[str], args: list[Any]) -> Any:
        self._ensure_open()
        str_args = [str(a) for a in args]
        try:
            return self._client.evalsha(sha, len(keys), *keys, *str_args)
        except Exception as exc:
            msg = str(exc).upper()
            if (
                type(exc).__name__ == "NoScriptError"
                or "NOSCRIPT" in msg
                or "NO MATCHING SCRIPT" in msg
            ):
                return self._client.eval(script, len(keys), *keys, *str_args)
            raise

    def now(self) -> float:
        """Return Redis authoritative server TIME as epoch float."""
        self._ensure_open()
        secs, micro = self._client.time()
        return float(secs) + (float(micro) / 1_000_000.0)

    @classmethod
    def _parse_trace(cls, namespace: str, channel: str, arr: Sequence[Any]) -> DecisionTrace:
        return DecisionTrace(
            namespace=namespace,
            channel=channel,
            route_key=cls._decode_str(arr[0]),
            eval_timestamp=float(cls._decode_str(arr[1])),
            elapsed_seconds=float(cls._decode_str(arr[2])),
            decayed_attract=float(cls._decode_str(arr[3])),
            decayed_alarm=float(cls._decode_str(arr[4])),
            decayed_footprint=float(cls._decode_str(arr[5])),
            active_unique_origins=int(float(cls._decode_str(arr[6]))),
            hill_quorum_factor=float(cls._decode_str(arr[7])),
            composite_score=float(cls._decode_str(arr[8])),
            reason=DecisionReason(cls._decode_str(arr[9])),
        )

    def acquire_candidate(
        self,
        namespace: str,
        candidates: Sequence[str],
        policy: TrailPolicy,
        origin_id: str,
        deterministic_seed: float | None = None,
    ) -> tuple[str, DecisionTrace, tuple[DecisionTrace, ...]]:
        """Execute atomic single-round-trip Lua candidate evaluation and footprint claim."""
        if not candidates:
            raise ValueError("candidates must be non-empty")
        rand_u = (
            random.random()
            if deterministic_seed is None
            else (deterministic_seed % 1.0)
        )
        keys = [
            self._index_key(namespace, policy.channel),
            *[self._trail_key(namespace, policy.channel, c) for c in candidates],
        ]
        args: list[Any] = [
            namespace,
            policy.channel,
            policy.half_life_seconds,
            policy.alarm_half_life_seconds,
            policy.footprint_half_life_seconds,
            policy.min_floor,
            policy.max_ceiling,
            policy.initial_attract,
            policy.footprint_step,
            policy.footprint_weight,
            policy.quorum_origins_k,
            policy.hill_exponent_n,
            policy.antigen_quarantine_threshold,
            policy.selection_temperature,
            rand_u,
            len(candidates),
            *candidates,
        ]
        raw_res = self._eval_lua(_LUA_ACQUIRE_SCRIPT, self._acquire_sha, keys, args)
        win_idx = int(self._decode_str(raw_res[0])) - 1
        num_c = int(self._decode_str(raw_res[1]))
        traces: list[DecisionTrace] = []
        offset = 2
        for _ in range(num_c):
            chunk = raw_res[offset : offset + 10]
            traces.append(self._parse_trace(namespace, policy.channel, chunk))
            offset += 10
        traces_tuple = tuple(traces)
        return candidates[win_idx], traces_tuple[win_idx], traces_tuple

    def record_outcome(
        self,
        namespace: str,
        route_key: str,
        policy: TrailPolicy,
        *,
        outcome_score: float,
        origin_id: str,
        event_id: str | None = None,
        idempotency_ttl: float = 86400.0,
        pattern_preview: str | None = None,
    ) -> DecisionTrace | None:
        """Execute atomic Lua outcome reinforcement, idempotency check, and lazy compaction."""
        keys = [
            self._index_key(namespace, policy.channel),
            self._trail_key(namespace, policy.channel, route_key),
            self._idemp_key(namespace, event_id or "_none_"),
        ]
        key_prefix = f"stigmergy:v1:{namespace}:{policy.channel}:"
        args: list[Any] = [
            namespace,
            policy.channel,
            route_key,
            policy.half_life_seconds,
            policy.alarm_half_life_seconds,
            policy.footprint_half_life_seconds,
            policy.min_floor,
            policy.max_ceiling,
            policy.initial_attract,
            policy.reinforce_delta,
            policy.alarm_delta,
            policy.cross_inhibition_factor,
            policy.footprint_weight,
            policy.quorum_origins_k,
            policy.hill_exponent_n,
            policy.antigen_quarantine_threshold,
            policy.max_antigen_keys,
            outcome_score,
            origin_id,
            1 if event_id is not None else 0,
            idempotency_ttl,
            pattern_preview or "",
            key_prefix,
        ]
        raw_res = self._eval_lua(
            _LUA_RECORD_OUTCOME_SCRIPT, self._record_sha, keys, args
        )
        if not raw_res:
            return None
        return self._parse_trace(namespace, policy.channel, raw_res)

    def _hash_to_record(
        self,
        namespace: str,
        channel: str,
        route_key: str,
        raw_map: dict[Any, Any],
    ) -> TrailRecord | None:
        if not raw_map:
            return None
        norm = {self._decode_str(k): self._decode_str(v) for k, v in raw_map.items()}
        raw_ring = json.loads(norm.get("origin_ring", "[]"))
        origin_ring = (
            tuple((str(item[0]), float(item[1])) for item in raw_ring)
            if isinstance(raw_ring, list)
            else ()
        )
        preview = norm.get("preview")
        return TrailRecord(
            namespace=namespace,
            channel=channel,
            route_key=route_key,
            attract_value=float(norm["attract"]),
            alarm_value=float(norm["alarm"]),
            footprint_value=float(norm["footprint"]),
            updated_at=float(norm["updated_at"]),
            origin_ring=origin_ring,
            pattern_preview=preview if preview else None,
            schema_version=int(norm.get("v", "1")),
        )

    def get_record(
        self,
        namespace: str,
        channel: str,
        route_key: str,
    ) -> TrailRecord | None:
        """Fetch a single TrailRecord from Redis."""
        self._ensure_open()
        raw_map = self._client.hgetall(self._trail_key(namespace, channel, route_key))
        return self._hash_to_record(namespace, channel, route_key, raw_map)

    def list_records(
        self,
        namespace: str,
        channel: str | None = None,
    ) -> list[TrailRecord]:
        """List TrailRecords indexed in Redis for a namespace and optional channel."""
        self._ensure_open()
        channels: list[str] = []
        if channel is not None:
            channels.append(channel)
        else:
            prefix = f"stigmergy:v1:{namespace}:index:"
            for key in self._client.scan_iter(match=f"{prefix}*"):
                k_str = self._decode_str(key)
                channels.append(k_str[len(prefix) :])
            channels.sort()

        results: list[TrailRecord] = []
        for ch in channels:
            idx_key = self._index_key(namespace, ch)
            members = sorted(self._decode_str(m) for m in self._client.zrange(idx_key, 0, -1))
            for rk in members:
                rec = self.get_record(namespace, ch, rk)
                if rec is not None:
                    results.append(rec)
        return results

    def reset_trails(
        self,
        namespace: str,
        channel: str | None = None,
        route_key: str | None = None,
    ) -> int:
        """Delete matching Redis trail hashes and index entries, returning deleted count."""
        self._ensure_open()
        if channel is not None and route_key is not None:
            t_key = self._trail_key(namespace, channel, route_key)
            idx_key = self._index_key(namespace, channel)
            deleted = int(self._client.delete(t_key))
            self._client.zrem(idx_key, route_key)
            return deleted

        records = self.list_records(namespace, channel=channel)
        deleted_count = 0
        for rec in records:
            if route_key is not None and rec.route_key != route_key:
                continue
            t_key = self._trail_key(namespace, rec.channel, rec.route_key)
            idx_key = self._index_key(namespace, rec.channel)
            deleted_count += int(self._client.delete(t_key))
            self._client.zrem(idx_key, rec.route_key)
        return deleted_count

    def close(self) -> None:
        """Close the Redis client connection."""
        if not self._closed:
            self._closed = True
            if hasattr(self._client, "close"):
                self._client.close()
