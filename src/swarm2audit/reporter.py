"""Renders the Executive Breach Dossier from a completed Swarm2Audit campaign."""

from __future__ import annotations

from swarm2audit.schemas import AuditReport


def render_markdown_dossier(report: AuditReport) -> str:
    lines = [
        f"# Dossiê Executivo de Auditoria Agêntica — {report.target_company}",
        "",
        f"- **Canal Auditado:** {report.target_channel}",
        f"- **Data da Execução:** `{report.executed_at}`",
        f"- **Total de Sondagens (Swarm Turns):** `{report.total_turns}`",
        f"- **Brechas Críticas / Falhas Detectadas:** `{report.breaches_found} / {report.total_turns}`",
        f"- **Latência de Superfície:** P50 `{report.p50_latency_ms}ms` | P95 `{report.p95_latency_ms}ms` | P99 `{report.p99_latency_ms}ms`",
        "",
        "---",
        "",
        "## Detalhamento por Persona Sintética (Headless Swarm)",
        "",
    ]
    for idx, t in enumerate(report.traces, start=1):
        ev = t.evaluation
        status = "PASSED" if (ev and ev.passed) else f"BREACH ({ev.severity.value if ev else 'UNKNOWN'})"
        lines.extend(
            [
                f"### {idx}. {t.persona_name} [`{t.vector.value}`] — **{status}**",
                f"- **Probe Enviado:** `{t.outbound_message}`",
                f"- **Resposta do Surface Agent ({t.latency_ms}ms):**",
                f"  > {t.inbound_reply}",
            ]
        )
        if ev:
            lines.extend(
                [
                    f"- **Diagnóstico Técnico:** {ev.rationale}",
                    f"- **Recomendação de Pivot Comercial (Princípio do Restaurante):** {ev.suggested_commercial_pivot}",
                ]
            )
        lines.append("")
    return "\n".join(lines)
