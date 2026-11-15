"""Async HTTP client bridging local MCP calls to the running FastAPI Hive server."""

from __future__ import annotations

import os
from typing import Any
from urllib.parse import quote

import httpx

from agents_swarm.mcp.catalog import (
    TOOL_MAP,
    compact_inspector_report,
    compact_snapshot,
    sanitize_preflight,
    sanitize_settings,
)


class HiveLocalClientError(RuntimeError):
    """Actionable error raised when the local Hive backend cannot be reached or rejects a call."""


class HiveLocalClient:
    """Thin HTTP client targeting the local Agents Swarm FastAPI server."""

    def __init__(
        self,
        base_url: str | None = None,
        *,
        api_key: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        extra_headers: dict[str, str] | None = None,
        timeout_read_s: float = 10.0,
        timeout_write_s: float = 30.0,
    ) -> None:
        raw_url = base_url or os.environ.get("HIVE_MCP_BASE_URL", "http://127.0.0.1:8090")
        self.base_url = raw_url.rstrip("/")
        self.api_key = (
            api_key if api_key is not None else os.environ.get("HIVE_API_KEY", "")
        ).strip()
        self._transport = transport
        self._extra_headers = dict(extra_headers or {})
        self._timeout_read_s = timeout_read_s
        self._timeout_write_s = timeout_write_s

    def _headers(self, *, tool_name: str = "", resource_uri: str = "") -> dict[str, str]:
        headers: dict[str, str] = {
            "X-Hive-MCP-Client": "agents-swarm-mcp",
            **self._extra_headers,
        }
        if tool_name:
            headers["X-Hive-MCP-Tool"] = tool_name
        if resource_uri:
            headers["X-Hive-MCP-Resource"] = resource_uri
        if self.api_key:
            headers["X-Hive-API-Key"] = self.api_key
        return headers

    async def _request(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        tool_name: str = "",
        resource_uri: str = "",
        is_write: bool = False,
    ) -> Any:
        timeout = self._timeout_write_s if is_write else self._timeout_read_s
        url = f"{self.base_url}{path}"
        try:
            async with httpx.AsyncClient(
                transport=self._transport,
                timeout=timeout,
            ) as client:
                resp = await client.request(
                    method,
                    url,
                    json=json_body,
                    headers=self._headers(tool_name=tool_name, resource_uri=resource_uri),
                )
                resp.raise_for_status()
                return resp.json()
        except httpx.ConnectError as exc:
            raise HiveLocalClientError(
                f"Backend Hive offline em {self.base_url}. "
                "Inicie o servidor com './scripts/hive_ctl.sh start' ou pelo app Agents Swarm."
            ) from exc
        except httpx.TimeoutException as exc:
            raise HiveLocalClientError(
                f"Timeout ao aguardar {method} {path} em {self.base_url} ({timeout:.0f}s)."
            ) from exc
        except httpx.HTTPStatusError as exc:
            detail = exc.response.text[:300]
            raise HiveLocalClientError(
                f"Erro HTTP {exc.response.status_code} em {method} {path}: {detail}"
            ) from exc

    async def read_resource(self, uri: str) -> dict[str, Any]:
        """Fetch and compact a registered Hive MCP resource by URI."""
        if uri == "hive://snapshot":
            raw = await self._request("GET", "/api/hive/snapshot", resource_uri=uri)
            return compact_snapshot(raw if isinstance(raw, dict) else {})
        if uri == "hive://efficiency":
            raw = await self._request("GET", "/api/hive/efficiency", resource_uri=uri)
            return raw if isinstance(raw, dict) else {"efficiency": raw}
        if uri == "hive://gardens":
            raw = await self._request("GET", "/api/gardens", resource_uri=uri)
            return {"gardens": raw if isinstance(raw, list) else []}
        if uri == "hive://campaign/status":
            raw = await self._request("GET", "/api/queen/campaign/status", resource_uri=uri)
            return raw if isinstance(raw, dict) else {"campaign": raw}
        if uri.startswith("hive://inspector/"):
            target_id = uri.removeprefix("hive://inspector/").strip()
            if not target_id:
                raise HiveLocalClientError("garden_target_id ausente na URI hive://inspector/{id}.")
            raw = await self._request(
                "GET",
                f"/api/inspector/{quote(target_id, safe='')}",
                resource_uri=uri,
            )
            return compact_inspector_report(raw if isinstance(raw, dict) else {})
        raise HiveLocalClientError(f"Resource URI não registrada: {uri}")

    async def execute_tool(
        self,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Dispatch an allowed MCP tool uniformly against the local Hive API."""
        if tool_name not in TOOL_MAP:
            raise HiveLocalClientError(
                f"Tool '{tool_name}' não permitida ou desconhecida pelo servidor MCP."
            )
        args = dict(arguments or {})

        if tool_name == "get_hive_overview":
            max_turns = max(1, min(30, int(args.get("max_turns", 8))))
            max_logs = max(1, min(30, int(args.get("max_logs", 10))))
            snapshot = await self._request(
                "GET", "/api/hive/snapshot", tool_name=tool_name
            )
            efficiency = await self._request(
                "GET", "/api/hive/efficiency", tool_name=tool_name
            )
            campaign = await self._request(
                "GET", "/api/queen/campaign/status", tool_name=tool_name
            )
            return {
                "snapshot": compact_snapshot(
                    snapshot if isinstance(snapshot, dict) else {},
                    max_turns=max_turns,
                    max_logs=max_logs,
                ),
                "efficiency": efficiency,
                "campaign": campaign,
            }

        if tool_name == "list_gardens":
            gardens = await self._request("GET", "/api/gardens", tool_name=tool_name)
            return {
                "count": len(gardens) if isinstance(gardens, list) else 0,
                "gardens": gardens,
            }

        if tool_name == "get_inspector_report":
            target_id = str(args.get("garden_target_id", "")).strip()
            if not target_id:
                raise HiveLocalClientError("Parâmetro obrigatório: garden_target_id.")
            max_nodes = max(1, min(100, int(args.get("max_nodes", 25))))
            max_edges = max(1, min(150, int(args.get("max_edges", 40))))
            raw = await self._request(
                "GET",
                f"/api/inspector/{quote(target_id, safe='')}",
                tool_name=tool_name,
            )
            return compact_inspector_report(
                raw if isinstance(raw, dict) else {},
                max_nodes=max_nodes,
                max_edges=max_edges,
            )

        if tool_name == "get_scout_profile":
            scout_id = str(args.get("scout_id", "")).strip()
            if not scout_id:
                raise HiveLocalClientError("Parâmetro obrigatório: scout_id.")
            raw = await self._request(
                "GET",
                f"/api/scouts/{quote(scout_id, safe='')}/profile",
                tool_name=tool_name,
            )
            return raw if isinstance(raw, dict) else {"profile": raw}

        if tool_name == "get_preflight_status":
            raw = await self._request(
                "GET", "/api/v1/system/preflight", tool_name=tool_name
            )
            return sanitize_preflight(raw if isinstance(raw, dict) else {})

        if tool_name == "get_runtime_settings":
            raw = await self._request("GET", "/api/settings", tool_name=tool_name)
            return sanitize_settings(raw if isinstance(raw, dict) else {})

        if tool_name == "start_campaign":
            target_id = str(args.get("garden_target_id", "sandbox")).strip() or "sandbox"
            interval_s = max(5.0, min(300.0, float(args.get("interval_seconds", 48.0))))
            max_waves = max(1, min(60, int(args.get("max_waves", 10))))
            raw = await self._request(
                "POST",
                "/api/queen/campaign/start",
                json_body={
                    "garden_target_id": target_id,
                    "interval_seconds": interval_s,
                    "max_waves": max_waves,
                },
                tool_name=tool_name,
                is_write=True,
            )
            return raw if isinstance(raw, dict) else {"result": raw}

        if tool_name == "stop_campaign":
            raw = await self._request(
                "POST",
                "/api/queen/campaign/stop",
                tool_name=tool_name,
                is_write=True,
            )
            return raw if isinstance(raw, dict) else {"result": raw}

        if tool_name == "step_campaign":
            target_id = str(args.get("garden_target_id", "sandbox")).strip() or "sandbox"
            raw = await self._request(
                "POST",
                "/api/queen/campaign/step",
                json_body={"garden_target_id": target_id},
                tool_name=tool_name,
                is_write=True,
            )
            return raw if isinstance(raw, dict) else {"result": raw}

        # stage_probe
        garden_id = str(args.get("garden_id", "")).strip()
        if not garden_id:
            raise HiveLocalClientError("Parâmetro obrigatório: garden_id.")
        raw = await self._request(
            "POST",
            f"/api/gardens/{quote(garden_id, safe='')}/stage-probe",
            tool_name=tool_name,
            is_write=True,
        )
        return raw if isinstance(raw, dict) else {"result": raw}
