"""Local Model Context Protocol (MCP) server package for Agents Swarm."""

from agents_swarm.mcp.catalog import (
    BLOCKED_ROUTES,
    MCP_PROMPTS,
    MCP_RESOURCES,
    MCP_TOOLS,
    build_client_configs,
)

__all__ = [
    "BLOCKED_ROUTES",
    "MCP_PROMPTS",
    "MCP_RESOURCES",
    "MCP_TOOLS",
    "build_client_configs",
]
