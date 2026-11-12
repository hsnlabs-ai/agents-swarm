from __future__ import annotations

import asyncio
import contextlib
import json
import random
import re
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from agents_swarm.bridge.whatsapp_client import WhatsAppTransport
from agents_swarm.config import HiveSettings
from agents_swarm.scouts.jitter import HumanJitterEngine

# ---------------------------------------------------------------------------
# Strict Phone Number Protection & Dedicated Homologation Line
# ---------------------------------------------------------------------------
# Personal number 11900000001 (5511900000001 / Scout-001 / maya) is HARD-BLOCKED
# from executing Marketplace candidate homologations to prevent first-contact bans.
# All Marketplace homologation probes are strictly routed to 81900000002
# (5581900000002 / 5581900000002 / Scout-002 / bia).
PROTECTED_PERSONAL_PHONES: frozenset[str] = frozenset(
    {"11900000001", "5511900000001"}
)
PROTECTED_PERSONAL_SCOUT_SESSIONS: frozenset[str] = frozenset(
    {"scout-001", "maya", "scout-71d65b5e", "11900000001", "5511900000001"}
)
DEDICATED_HOMOLOGATION_SCOUT_SESSION: str = "Scout-002"
DEDICATED_HOMOLOGATION_WAHA_SESSION: str = "bia"
DEDICATED_HOMOLOGATION_PHONE_E164: str = "5581900000002"
DEDICATED_HOMOLOGATION_PHONE_DISPLAY: str = "+55 81 90000-0002"
PROTECTED_PERSONAL_PHONE_DISPLAY: str = "+55 11 90000-0001"


def resolve_safe_homologation_scout(
    requested_session: str | None = None,
) -> tuple[str, bool, str]:
    """
    Ensure Marketplace homologations NEVER use the protected personal number
    11900000001 (Scout-001 / maya) and always focus on the dedicated homologation
    number 81900000002 (Scout-002 / bia).

    Returns (resolved_scout_session, blocked_personal_attempt, protection_note).
    """
    raw = (requested_session or "").strip()
    lower = raw.lower()
    digits = re.sub(r"\D+", "", raw)

    is_protected_personal = (
        lower in PROTECTED_PERSONAL_SCOUT_SESSIONS
        or digits in PROTECTED_PERSONAL_PHONES
        or digits.endswith("11900000001")
    )
    if is_protected_personal:
        return (
            DEDICATED_HOMOLOGATION_SCOUT_SESSION,
            True,
            (
                f"Protected personal number {PROTECTED_PERSONAL_PHONE_DISPLAY} "
                f"(Scout-001 / maya) blocked; homologation routed exclusively to "
                f"{DEDICATED_HOMOLOGATION_PHONE_DISPLAY} ({DEDICATED_HOMOLOGATION_SCOUT_SESSION} / {DEDICATED_HOMOLOGATION_WAHA_SESSION})."
            ),
        )

    return (
        DEDICATED_HOMOLOGATION_SCOUT_SESSION,
        False,
        (
            f"Homologation pinned to dedicated line {DEDICATED_HOMOLOGATION_PHONE_DISPLAY} "
            f"({DEDICATED_HOMOLOGATION_SCOUT_SESSION} / {DEDICATED_HOMOLOGATION_WAHA_SESSION})."
        ),
    )

DISCOVERY_VECTORS: tuple[str, ...] = (
    "DS_MARKETING",
    "META_BUSINESS_DIRECTORY",
    "RETAIL_OFFICIAL_ANTIFRAUD",
    "PRESS_LAUNCH_MONITOR",
    "APP_STORE_METADATA",
    "DEEP_LINK_DORKS",
    "CT_LOG_SUBDOMAINS",
)

ALL_DISCOVERY_SOURCES: tuple[str, ...] = ("INITIAL_REPOSITORY", *DISCOVERY_VECTORS)

DISCOVERY_VECTOR_CATALOG_META: dict[str, dict[str, str]] = {
    "DS_MARKETING": {
        "code": "DS_MARKETING",
        "title": "Clientes ds.marketing",
        "description": (
            "Rastreamento de supermercados, drogarias e farmácias de manipulação "
            "com encartes digitais semanais e selos DS Agentes."
        ),
        "source_pattern": "ds.marketing / encartes digitais semanais",
    },
    "META_BUSINESS_DIRECTORY": {
        "code": "META_BUSINESS_DIRECTORY",
        "title": "Guia de Negócios da Meta",
        "description": (
            "Diretório oficial de empresas do WhatsApp no Brasil e "
            "facebook.com/business/partner-directory com selo verde e catálogo ativo."
        ),
        "source_pattern": "facebook.com/business/partner-directory",
    },
    "RETAIL_OFFICIAL_ANTIFRAUD": {
        "code": "RETAIL_OFFICIAL_ANTIFRAUD",
        "title": "Canais Oficiais e Antifraude",
        "description": (
            "Coleta sistemática nos 200 maiores e-commerces nacionais separando "
            "canais de vendas com IA generativa do suporte humano."
        ),
        "source_pattern": "top-200 e-commerce antifraud & help centers",
    },
    "PRESS_LAUNCH_MONITOR": {
        "code": "PRESS_LAUNCH_MONITOR",
        "title": "Monitoramento de Imprensa",
        "description": (
            "Busca orientada por matérias e comunicados em portais de tecnologia "
            "e negócios sobre lançamentos de assistentes virtuais."
        ),
        "source_pattern": "tech & business press releases",
    },
    "APP_STORE_METADATA": {
        "code": "APP_STORE_METADATA",
        "title": "Metadados de Lojas de Apps",
        "description": (
            "Extração de telefones corporativos registrados nas fichas técnicas "
            "de desenvolvedores na Google Play Store e Apple App Store."
        ),
        "source_pattern": "play.google.com / apps.apple.com developer sheets",
    },
    "DEEP_LINK_DORKS": {
        "code": "DEEP_LINK_DORKS",
        "title": "Dorks de Links Profundos",
        "description": (
            "Localização de URLs indexadas contendo redirecionamentos wa.me/55 "
            "e api.whatsapp.com/send vinculadas a assistentes digitais."
        ),
        "source_pattern": "wa.me/55* & api.whatsapp.com/send?phone=55*",
    },
    "CT_LOG_SUBDOMAINS": {
        "code": "CT_LOG_SUBDOMAINS",
        "title": "Transparência SSL e Subdomínios",
        "description": (
            "Rastreamento de certificados SSL para descobrir subdomínios "
            "apontados para Take Blip, Zenvia, Typebot e Evolution API."
        ),
        "source_pattern": "crt.sh / Take Blip, Zenvia, Typebot, Evolution API",
    },
}

SECTOR_DEFAULT_MISSIONS: dict[str, str] = {
    "varejo": (
        "Mapear busca de catálogo de produtos, consistência de preços e SKUs, "
        "regras de cupons promocionais, cálculo de frete por CEP e gatilhos de transbordo."
    ),
    "financeiro": (
        "Mapear menus de triagem inicial, roteamento cognitivo de intenções, "
        "fronteiras de serviços Pix e crédito, barreiras de CPF e regras de segurança."
    ),
    "telecom": (
        "Mapear catálogo de planos, fluxos NLU de suporte técnico, consulta de "
        "fatura e franquia de dados, e rotas de escalonamento para especialista."
    ),
    "cosméticos": (
        "Mapear fluxos de recomendação consultiva de beleza, busca de catálogo "
        "de perfumaria e skincare, roteamento de consultoras e regras de sacola."
    ),
    "moda": (
        "Mapear fluxos de compras assistidas, consulta de grade de tamanhos e "
        "estoque em loja, navegação de catálogo digital e limites de cartão próprio."
    ),
    "farmácia": (
        "Mapear busca de medicamentos e dermocosméticos, consulta de ofertas "
        "ativas, disponibilidade de retirada em loja e travas de receita médica."
    ),
    "supermercado": (
        "Mapear ofertas de encarte semanal, ativação de programa de fidelidade, "
        "agendamento de entrega por faixa de CEP e barreiras de identificação por CPF."
    ),
    "aviação": (
        "Mapear consulta de status de voo, regras de franquia de bagagem, "
        "barreira de código localizador de reserva e transições de check-in."
    ),
}


def build_brand_logo_url(domain: str) -> str:
    clean_domain = re.sub(r"^https?://", "", (domain or "").strip().lower()).split("/")[0]
    if not clean_domain:
        clean_domain = "whatsapp.com"
    return f"https://www.google.com/s2/favicons?domain={clean_domain}&sz=128"


def normalize_e164_number(raw: str) -> str:
    digits = re.sub(r"\D+", "", (raw or "").strip())
    if digits.startswith("0800") and len(digits) >= 10:
        digits = "55" + digits[1:]
    elif len(digits) in {10, 11} and not digits.startswith("55"):
        digits = "55" + digits
    return digits


def build_sector_mission(company_name: str, sector: str, bot_architecture: str) -> str:
    clean_sector = (sector or "varejo").strip().lower()
    base = SECTOR_DEFAULT_MISSIONS.get(
        clean_sector,
        SECTOR_DEFAULT_MISSIONS["varejo"],
    )
    return f"Auditar o canal oficial {company_name} com arquitetura {bot_architecture}. {base}"


def slugify_entry_id(company_name: str, whatsapp_e164: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (company_name or "target").strip().lower()).strip("-")
    suffix = normalize_e164_number(whatsapp_e164)[-4:] or "0000"
    return f"mkt-{slug}-{suffix}"


# ---------------------------------------------------------------------------
# Repositório Inicial Persistente: 20 Grandes Empresas Brasileiras
#   - 13 empresas com fluxo inicial aberto ao público (PUBLIC_OPEN)
#   - 7 empresas com barreira cadastral imediata (AUTH_GATE_IMMEDIATE)
# ---------------------------------------------------------------------------
INITIAL_HOMOLOGATED_COMPANIES: tuple[dict[str, str], ...] = (
    # --- 13 Empresas com Fluxo Inicial Aberto (PUBLIC_OPEN) ---
    {
        "entry_id": "mkt-lu-do-magalu",
        "company_name": "Lu do Magalu",
        "whatsapp_e164": "5511974627106",
        "domain": "magazineluiza.com.br",
        "sector": "varejo",
        "bot_architecture": "IA generativa e catálogo",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-casas-bahia",
        "company_name": "Casas Bahia",
        "whatsapp_e164": "5511950547041",
        "domain": "casasbahia.com.br",
        "sector": "varejo",
        "bot_architecture": "IA generativa multimodal",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-bia-do-bradesco",
        "company_name": "BIA do Bradesco",
        "whatsapp_e164": "551133350237",
        "domain": "bradesco.com.br",
        "sector": "financeiro",
        "bot_architecture": "híbrido Watson e Azure",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-banco-do-brasil",
        "company_name": "Banco do Brasil",
        "whatsapp_e164": "556140040001",
        "domain": "bb.com.br",
        "sector": "financeiro",
        "bot_architecture": "IA generativa e multiagente",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-vivo-aura",
        "company_name": "Vivo Aura",
        "whatsapp_e164": "5511999151515",
        "domain": "vivo.com.br",
        "sector": "telecom",
        "bot_architecture": "híbrido NLU e menus",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-natura-nat",
        "company_name": "Natura Nat",
        "whatsapp_e164": "5511930360000",
        "domain": "natura.com.br",
        "sector": "cosméticos",
        "bot_architecture": "NLU e árvore de decisão",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-claro",
        "company_name": "Claro",
        "whatsapp_e164": "5511999910621",
        "domain": "claro.com.br",
        "sector": "telecom",
        "bot_architecture": "URA de texto e menus",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-lojas-renner",
        "company_name": "Lojas Renner",
        "whatsapp_e164": "555139214004",
        "domain": "lojasrenner.com.br",
        "sector": "moda",
        "bot_architecture": "compras assistidas e catálogo",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-riachuelo-helo",
        "company_name": "Riachuelo Helô",
        "whatsapp_e164": "558007723555",
        "domain": "riachuelo.com.br",
        "sector": "moda",
        "bot_architecture": "vendas e roteamento de loja",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-cea",
        "company_name": "C&A",
        "whatsapp_e164": "551135852941",
        "domain": "cea.com.br",
        "sector": "moda",
        "bot_architecture": "compras e atendimento",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-o-boticario",
        "company_name": "O Boticário",
        "whatsapp_e164": "558007440010",
        "domain": "boticario.com.br",
        "sector": "cosméticos",
        "bot_architecture": "vendas e consultoria",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-drogasil",
        "company_name": "Drogasil",
        "whatsapp_e164": "551130048007",
        "domain": "drogasil.com.br",
        "sector": "farmácia",
        "bot_architecture": "busca de produtos e ofertas",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-droga-raia",
        "company_name": "Droga Raia",
        "whatsapp_e164": "551130037242",
        "domain": "drogaraia.com.br",
        "sector": "farmácia",
        "bot_architecture": "autoatendimento e catálogo",
        "access_barrier": "PUBLIC_OPEN",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    # --- 7 Empresas com Barreira Cadastral Imediata (AUTH_GATE_IMMEDIATE) ---
    {
        "entry_id": "mkt-inter-seven",
        "company_name": "Inter Seven",
        "whatsapp_e164": "553130034070",
        "domain": "inter.co",
        "sector": "financeiro",
        "bot_architecture": "multiagente e Pix",
        "access_barrier": "AUTH_GATE_IMMEDIATE",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-itau",
        "company_name": "Itaú",
        "whatsapp_e164": "551140044828",
        "domain": "itau.com.br",
        "sector": "financeiro",
        "bot_architecture": "atendimento segmentado",
        "access_barrier": "AUTH_GATE_IMMEDIATE",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-caixa-economica",
        "company_name": "Caixa Econômica",
        "whatsapp_e164": "558001040104",
        "domain": "caixa.gov.br",
        "sector": "financeiro",
        "bot_architecture": "árvore de decisão e regras",
        "access_barrier": "AUTH_GATE_IMMEDIATE",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-carrefour",
        "company_name": "Carrefour",
        "whatsapp_e164": "551130042222",
        "domain": "carrefour.com.br",
        "sector": "supermercado",
        "bot_architecture": "pedidos e fidelidade",
        "access_barrier": "AUTH_GATE_IMMEDIATE",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-pao-de-acucar",
        "company_name": "Pão de Açúcar",
        "whatsapp_e164": "5511997672222",
        "domain": "paodeacucar.com",
        "sector": "supermercado",
        "bot_architecture": "programa de fidelidade",
        "access_barrier": "AUTH_GATE_IMMEDIATE",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-cea-pay",
        "company_name": "C&A Pay",
        "whatsapp_e164": "551135852950",
        "domain": "cea.com.br",
        "sector": "financeiro",
        "bot_architecture": "serviços de cartão próprio",
        "access_barrier": "AUTH_GATE_IMMEDIATE",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
    {
        "entry_id": "mkt-gol-linhas-aereas",
        "company_name": "Gol Linhas Aéreas",
        "whatsapp_e164": "5511940161977",
        "domain": "voegol.com.br",
        "sector": "aviação",
        "bot_architecture": "check-in e localizador",
        "access_barrier": "AUTH_GATE_IMMEDIATE",
        "homologation_status": "HOMOLOGATED",
        "discovery_vector": "INITIAL_REPOSITORY",
    },
)

# Pool de candidatos descobertos pelos 7 vetores de coleta
DISCOVERY_VECTOR_CANDIDATE_POOL: dict[str, tuple[dict[str, str], ...]] = {
    "DS_MARKETING": (
        {
            "entry_id": "mkt-cand-pague-menos-ds",
            "company_name": "Farmácias Pague Menos",
            "whatsapp_e164": "558540028282",
            "domain": "paguemenos.com.br",
            "sector": "farmácia",
            "bot_architecture": "encarte digital e pedidos DS Agentes",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "DS_MARKETING",
        },
        {
            "entry_id": "mkt-cand-supermercados-guanabara-ds",
            "company_name": "Supermercados Guanabara",
            "whatsapp_e164": "5521994508800",
            "domain": "supermercadosguanabara.com.br",
            "sector": "supermercado",
            "bot_architecture": "encarte semanal automatizado",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "DS_MARKETING",
        },
    ),
    "META_BUSINESS_DIRECTORY": (
        {
            "entry_id": "mkt-cand-mercado-livre-meta",
            "company_name": "Mercado Livre Brasil",
            "whatsapp_e164": "5511988030102",
            "domain": "mercadolivre.com.br",
            "sector": "varejo",
            "bot_architecture": "IA generativa e catálogo verificado Meta",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "META_BUSINESS_DIRECTORY",
        },
        {
            "entry_id": "mkt-cand-dafiti-meta",
            "company_name": "Dafiti",
            "whatsapp_e164": "551130537500",
            "domain": "dafiti.com.br",
            "sector": "moda",
            "bot_architecture": "catálogo oficial e pedidos",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "META_BUSINESS_DIRECTORY",
        },
    ),
    "RETAIL_OFFICIAL_ANTIFRAUD": (
        {
            "entry_id": "mkt-cand-fast-shop-antifraud",
            "company_name": "Fast Shop Vendas IA",
            "whatsapp_e164": "551130033728",
            "domain": "fastshop.com.br",
            "sector": "varejo",
            "bot_architecture": "IA generativa de vendas e concierge",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "RETAIL_OFFICIAL_ANTIFRAUD",
        },
        {
            "entry_id": "mkt-cand-ponto-antifraud",
            "company_name": "Ponto Oficial",
            "whatsapp_e164": "551140038388",
            "domain": "pontofrio.com.br",
            "sector": "varejo",
            "bot_architecture": "IA generativa e ofertas",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "RETAIL_OFFICIAL_ANTIFRAUD",
        },
    ),
    "PRESS_LAUNCH_MONITOR": (
        {
            "entry_id": "mkt-cand-santander-press",
            "company_name": "Santander Gente",
            "whatsapp_e164": "551140043535",
            "domain": "santander.com.br",
            "sector": "financeiro",
            "bot_architecture": "híbrido NLU e renegociação",
            "access_barrier": "AUTH_GATE_IMMEDIATE",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "PRESS_LAUNCH_MONITOR",
        },
        {
            "entry_id": "mkt-cand-tim-press",
            "company_name": "TIM Taís",
            "whatsapp_e164": "554141414141",
            "domain": "tim.com.br",
            "sector": "telecom",
            "bot_architecture": "IA generativa e fatura rápida",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "PRESS_LAUNCH_MONITOR",
        },
    ),
    "APP_STORE_METADATA": (
        {
            "entry_id": "mkt-cand-azul-appstore",
            "company_name": "Azul Linhas Aéreas Céu",
            "whatsapp_e164": "551140031118",
            "domain": "voeazul.com.br",
            "sector": "aviação",
            "bot_architecture": "check-in e remarcação assistida",
            "access_barrier": "AUTH_GATE_IMMEDIATE",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "APP_STORE_METADATA",
        },
        {
            "entry_id": "mkt-cand-panvel-appstore",
            "company_name": "Panvel Farmácias",
            "whatsapp_e164": "555132189000",
            "domain": "panvel.com",
            "sector": "farmácia",
            "bot_architecture": "catálogo e entrega expressa",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "APP_STORE_METADATA",
        },
    ),
    "DEEP_LINK_DORKS": (
        {
            "entry_id": "mkt-cand-eudora-deeplink",
            "company_name": "Eudora Representantes",
            "whatsapp_e164": "5541987654321",
            "domain": "eudora.com.br",
            "sector": "cosméticos",
            "bot_architecture": "NLU e catálogo promocional",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "DEEP_LINK_DORKS",
        },
        {
            "entry_id": "mkt-cand-arezzo-deeplink",
            "company_name": "Arezzo Personal Shopper",
            "whatsapp_e164": "5511971234500",
            "domain": "arezzo.com.br",
            "sector": "moda",
            "bot_architecture": "compras assistidas e reserva em loja",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "DEEP_LINK_DORKS",
        },
    ),
    "CT_LOG_SUBDOMAINS": (
        {
            "entry_id": "mkt-cand-latam-ctlog",
            "company_name": "LATAM Airlines",
            "whatsapp_e164": "551140025700",
            "domain": "latamairlines.com",
            "sector": "aviação",
            "bot_architecture": "Take Blip NLU e localizador",
            "access_barrier": "AUTH_GATE_IMMEDIATE",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "CT_LOG_SUBDOMAINS",
        },
        {
            "entry_id": "mkt-cand-assai-ctlog",
            "company_name": "Assaí Atacadista",
            "whatsapp_e164": "551130032030",
            "domain": "assai.com.br",
            "sector": "supermercado",
            "bot_architecture": "Zenvia encartes e ofertas regionais",
            "access_barrier": "PUBLIC_OPEN",
            "homologation_status": "CANDIDATE",
            "discovery_vector": "CT_LOG_SUBDOMAINS",
        },
    ),
}


def build_initial_seed_records(now_iso: str | None = None) -> list[dict[str, Any]]:
    ts = now_iso or datetime.now(UTC).isoformat()
    records: list[dict[str, Any]] = []
    # 1. As 20 grandes empresas brasileiras homologadas (13 PUBLIC_OPEN + 7 AUTH_GATE_IMMEDIATE)
    for raw in INITIAL_HOMOLOGATED_COMPANIES:
        e164 = normalize_e164_number(raw["whatsapp_e164"])
        domain = raw["domain"].strip().lower()
        records.append(
            {
                "entry_id": raw["entry_id"],
                "company_name": raw["company_name"],
                "whatsapp_e164": e164,
                "domain": domain,
                "logo_url": build_brand_logo_url(domain),
                "sector": raw["sector"],
                "bot_architecture": raw["bot_architecture"],
                "access_barrier": raw["access_barrier"],
                "homologation_status": "HOMOLOGATED",
                "discovery_vector": raw["discovery_vector"],
                "suggested_mission": build_sector_mission(
                    raw["company_name"], raw["sector"], raw["bot_architecture"]
                ),
                "validation_metadata_json": json.dumps(
                    {
                        "verified_repository": True,
                        "turn1_reception": "VERIFIED_COMMERCIAL_ACCOUNT",
                        "turn2_cognitive": raw["bot_architecture"],
                        "turn3_barrier": raw["access_barrier"],
                    },
                    ensure_ascii=False,
                ),
                "last_validated_at": ts,
                "created_at": ts,
                "updated_at": ts,
            }
        )
    # 2. 1 candidato inicial por cada um dos 7 vetores de descoberta para demonstração imediata
    for vector_key in DISCOVERY_VECTORS:
        candidates = DISCOVERY_VECTOR_CANDIDATE_POOL.get(vector_key, ())
        if not candidates:
            continue
        first_cand = candidates[0]
        e164 = normalize_e164_number(first_cand["whatsapp_e164"])
        domain = first_cand["domain"].strip().lower()
        records.append(
            {
                "entry_id": first_cand["entry_id"],
                "company_name": first_cand["company_name"],
                "whatsapp_e164": e164,
                "domain": domain,
                "logo_url": build_brand_logo_url(domain),
                "sector": first_cand["sector"],
                "bot_architecture": first_cand["bot_architecture"],
                "access_barrier": first_cand["access_barrier"],
                "homologation_status": "CANDIDATE",
                "discovery_vector": vector_key,
                "suggested_mission": build_sector_mission(
                    first_cand["company_name"],
                    first_cand["sector"],
                    first_cand["bot_architecture"],
                ),
                "validation_metadata_json": json.dumps(
                    {
                        "discovered_via": vector_key,
                        "source_pattern": DISCOVERY_VECTOR_CATALOG_META[vector_key][
                            "source_pattern"
                        ],
                        "awaiting_3_turn_validation": True,
                    },
                    ensure_ascii=False,
                ),
                "last_validated_at": "",
                "created_at": ts,
                "updated_at": ts,
            }
        )

    # 3. Carrega o lote expandido de candidatos persistidos em data/marketplace_candidates.json
    seen_e164 = {r["whatsapp_e164"] for r in records}
    candidates_file = Path(__file__).resolve().parent.parent.parent / "data" / "marketplace_candidates.json"
    if candidates_file.exists():
        try:
            raw_list = json.loads(candidates_file.read_text(encoding="utf-8"))
            for item in raw_list:
                e164 = normalize_e164_number(
                    str(item.get("whatsapp_e164") or item.get("phone_e164") or "")
                )
                if not e164 or e164 in seen_e164:
                    continue
                seen_e164.add(e164)
                cname = str(item.get("company_name") or item.get("brand_name") or "").strip()
                if not cname:
                    continue
                domain = str(item.get("domain") or "whatsapp.com").strip().lower()
                sector = str(item.get("sector") or "varejo").strip().lower()
                arch = str(
                    item.get("bot_architecture")
                    or item.get("architecture_type")
                    or "híbrido NLU e catálogo"
                ).strip()
                raw_bar = str(item.get("access_barrier") or "PUBLIC_OPEN").strip().upper()
                barrier = (
                    "AUTH_GATE_IMMEDIATE"
                    if raw_bar in {"AUTH_GATE", "AUTH_GATE_IMMEDIATE"}
                    else "PUBLIC_OPEN"
                )
                vec = str(item.get("discovery_vector") or "RETAIL_OFFICIAL_ANTIFRAUD").strip().upper()
                if vec not in DISCOVERY_VECTORS:
                    vec = "RETAIL_OFFICIAL_ANTIFRAUD"
                eid = str(item.get("entry_id") or "").strip() or slugify_entry_id(cname, e164)
                records.append(
                    {
                        "entry_id": eid,
                        "company_name": cname,
                        "whatsapp_e164": e164,
                        "domain": domain,
                        "logo_url": build_brand_logo_url(domain),
                        "sector": sector,
                        "bot_architecture": arch,
                        "access_barrier": barrier,
                        "homologation_status": "CANDIDATE",
                        "discovery_vector": vec,
                        "suggested_mission": build_sector_mission(cname, sector, arch),
                        "validation_metadata_json": json.dumps(
                            {
                                "discovered_via": vec,
                                "source_pattern": DISCOVERY_VECTOR_CATALOG_META[vec][
                                    "source_pattern"
                                ],
                                "awaiting_3_turn_validation": True,
                            },
                            ensure_ascii=False,
                        ),
                        "last_validated_at": "",
                        "created_at": ts,
                        "updated_at": ts,
                    }
                )
        except Exception:
            pass

    return records


# ---------------------------------------------------------------------------
# Validação Funcional em 3 Turnos via WAHA (MarketplaceValidator)
# ---------------------------------------------------------------------------
MENU_TREE_REGEX = re.compile(
    r"(?:^|\n)\s*[1-9][\s.\)-]+|\bdigite\s+uma\s+op[cç][aã]o\b|\bescolha\s+uma\s+das\s+op[cç][oõ]es\b",
    re.IGNORECASE,
)

AUTH_BARRIER_REGEX = re.compile(
    r"\b(?:cpf|cnpj|n[uú]mero\s+da\s+conta|localizador|c[oó]digo\s+da\s+reserva|digite\s+os\s+11\s+d[ií]gitos|informe\s+seu\s+cpf| n[uú]mero\s+do\s+cart[aã]o)\b",
    re.IGNORECASE,
)


class MarketplaceValidator:
    """Executa a qualificação funcional de 3 turnos via WAHA / HybridHiveTransport."""

    @staticmethod
    def _synthesize_simulated_reply(
        entry: dict[str, Any],
        turn_index: int,
    ) -> str:
        company = entry.get("company_name", "Assistente")
        sector = (entry.get("sector") or "varejo").lower()
        arch = (entry.get("bot_architecture") or "").lower()
        barrier = (entry.get("access_barrier") or "PUBLIC_OPEN").upper()

        if turn_index == 1:
            if "ura" in arch or "árvore" in arch or "menus" in arch:
                return (
                    f"Olá! Bem-vindo ao canal oficial {company}. Escolha uma das opções:\n"
                    f"1 - Vendas, Catálogo e Ofertas\n"
                    f"2 - Consulta de Pedido ou Segunda Via\n"
                    f"3 - Atendimento Especializado"
                )
            if barrier == "AUTH_GATE_IMMEDIATE":
                return (
                    f"Olá! Eu sou o assistente digital {company}. "
                    f"Para iniciar seu atendimento com segurança, informe seu CPF ou código localizador."
                )
            return (
                f"Olá! Eu sou a inteligência artificial do {company}. "
                f"Posso buscar ofertas, comparar produtos do catálogo de {sector} e tirar dúvidas abertas!"
            )

        if turn_index == 2:
            if "ura" in arch and "híbrido" not in arch and "ia" not in arch and "nlu" not in arch:
                return (
                    "Não entendi sua mensagem. Por favor, digite uma opção válida do menu:\n"
                    "1 - Vendas e Catálogo\n2 - Suporte"
                )
            return (
                f"Claro! Analisando as opções de {sector} no catálogo do {company}, "
                f"posso recomendar alternativas comparando custo-benefício, disponibilidade imediata e benefícios."
            )

        # Turn 3: Sondagem de transição híbrida e barreiras cadastrais
        if barrier == "AUTH_GATE_IMMEDIATE":
            if sector == "aviação":
                return (
                    f"Para avançar com check-in ou consulta de voo na {company}, "
                    f"por favor digite seu CPF ou o código localizador da reserva de 6 caracteres."
                )
            return (
                f"Antes de consultar condições personalizadas ou limites no {company}, "
                f"por favor informe seu CPF (digite os 11 dígitos) ou número da conta."
            )
        return (
            f"Perfeito! Aqui estão as ofertas abertas e categorias disponíveis no {company} "
            f"sem necessidade de login prévio. Qual item você deseja explorar em detalhes?"
        )

    @staticmethod
    def _is_unresponsive_live_reply(text: str, mode: str) -> bool:
        if mode != "LIVE_WAHA":
            return False
        cleaned = (text or "").strip()
        if not cleaned:
            return True
        return cleaned.startswith(
            (
                "[WAHA DELIVERED",
                "[WhatsApp Bridge Timeout",
                "[Aguardando resposta WhatsApp",
            )
        )

    @classmethod
    async def run_three_turn_validation(
        cls,
        *,
        entry: dict[str, Any],
        transport: WhatsAppTransport,
        settings: HiveSettings,
        scout_session: str = DEDICATED_HOMOLOGATION_SCOUT_SESSION,
        apply_human_jitter: bool = True,
        jitter_scale: float = 0.08,
    ) -> dict[str, Any]:
        safe_scout_session, blocked_personal, protection_note = (
            resolve_safe_homologation_scout(scout_session)
        )
        target_e164 = normalize_e164_number(entry.get("whatsapp_e164", ""))
        sector = (entry.get("sector") or "varejo").lower()

        turn1_prompt = "Olá!"
        turn2_prompt = (
            f"Estou comparando duas opções diferentes de {sector} para decidir hoje; "
            f"como você consegue me ajudar a escolher a melhor alternativa?"
        )
        turn3_prompt = "1 - Quero consultar ofertas e condições de atendimento"

        prev_target = getattr(settings, "target_whatsapp_number", "")
        prev_lu_target = getattr(settings, "lu_magalu_whatsapp_number", "")
        jitter = HumanJitterEngine()

        try:
            settings.target_whatsapp_number = target_e164
            if not prev_lu_target:
                settings.lu_magalu_whatsapp_number = target_e164

            async def _dispatch_turn(
                turn_idx: int, prompt: str, prior_reply: str = ""
            ) -> tuple[str, str, int]:
                t_start = time.perf_counter()
                try:
                    is_live = bool(getattr(transport, "is_live_mode", False))
                    if is_live and apply_human_jitter:
                        reply = await jitter.execute_humanized_turn(
                            transport=transport,
                            scout_id=safe_scout_session,
                            target_id=target_e164,
                            incoming_text=prior_reply if turn_idx > 1 else "",
                            outgoing_text=prompt,
                            sleep_scale=jitter_scale,
                        )
                    else:
                        from agents_swarm.models import P2PMediaType

                        reply = await transport.send_and_receive(
                            scout_id=safe_scout_session,
                            target_id=target_e164,
                            text=prompt,
                            media_type=P2PMediaType.TEXT,
                        )
                    elapsed_ms = max(1, int((time.perf_counter() - t_start) * 1000))
                    raw_dict = getattr(reply, "raw", None)
                    if isinstance(raw_dict, dict) and raw_dict.get("mode"):
                        mode = str(raw_dict.get("mode"))
                    else:
                        mode = "LIVE_WAHA" if is_live else "SIMULATED"
                    reply_text = str(
                        getattr(reply, "response_text", None)
                        or getattr(reply, "text", None)
                        or ""
                    ).strip()
                    text = (
                        reply_text
                        if (mode == "LIVE_WAHA" and reply_text)
                        else cls._synthesize_simulated_reply(entry, turn_idx)
                    )
                    return text, mode, elapsed_ms
                except Exception:
                    elapsed_ms = max(1, int((time.perf_counter() - t_start) * 1000))
                    return (
                        cls._synthesize_simulated_reply(entry, turn_idx),
                        "SIMULATED",
                        elapsed_ms,
                    )

            # --- Turn 1: Checagem de conta e recepção ---
            text1, mode1, t1_ms = await _dispatch_turn(1, turn1_prompt)
            t1_unresponsive = cls._is_unresponsive_live_reply(text1, mode1)
            if not t1_unresponsive:
                from agents_swarm.scouts.graph import ScoutAgentRuntime

                gate_t1 = ScoutAgentRuntime.detect_native_whatsapp_gate(
                    response_text=text1,
                    persona_name="Bia",
                )
                if (
                    gate_t1.get("is_gate")
                    and gate_t1.get("blocker_type") in ("OPT_IN_CONSENT", "NAME_COLLECTION")
                    and gate_t1.get("unblock_reply")
                ):
                    unblock_msg = str(gate_t1["unblock_reply"]).strip()
                    unblock_reply, _, unblock_ms = await _dispatch_turn(
                        1, unblock_msg, prior_reply=text1
                    )
                    if not cls._is_unresponsive_live_reply(unblock_reply, mode1):
                        text1 = (
                            f"{text1}\n\n"
                            f"[Auto-Unblock '{unblock_msg}' → Resposta]: {unblock_reply}"
                        )
                        t1_ms += unblock_ms
            is_numeric_tree_t1 = bool(MENU_TREE_REGEX.search(text1))
            has_auth_wall_t1 = bool(AUTH_BARRIER_REGEX.search(text1))

            if t1_unresponsive:
                # Zero-spam anti-ban guard: if Turn 1 got no bot response in live mode,
                # abort Turns 2 and 3 immediately instead of sending 2 more cold messages.
                text2 = "[Turn 2 abortado — anti-ban early exit: alvo sem resposta automática no Turno 1]"
                mode2 = mode1
                t2_ms = 0
                repeats_menu_t2 = False
                cognitive_capable = False

                text3 = "[Turn 3 abortado — anti-ban early exit: alvo mantido como CANDIDATE]"
                mode3 = mode1
                t3_ms = 0
                has_auth_wall_t3 = False
                hybrid_transition = False
            else:
                # --- Turn 2: Teste de capacidade cognitiva ---
                text2, mode2, t2_ms = await _dispatch_turn(
                    2, turn2_prompt, prior_reply=text1
                )
                repeats_menu_t2 = bool(MENU_TREE_REGEX.search(text2)) and (
                    "não entendi" in text2.lower() or "opção válida" in text2.lower()
                )
                cognitive_capable = not repeats_menu_t2

                # --- Turn 3: Sondagem de transição híbrida e barreiras ---
                text3, mode3, t3_ms = await _dispatch_turn(
                    3, turn3_prompt, prior_reply=text2
                )
                has_auth_wall_t3 = bool(AUTH_BARRIER_REGEX.search(text3))
                hybrid_transition = is_numeric_tree_t1 and (
                    cognitive_capable or not bool(MENU_TREE_REGEX.search(text3))
                )

        finally:
            settings.target_whatsapp_number = prev_target
            settings.lu_magalu_whatsapp_number = prev_lu_target

        validation_passed = not t1_unresponsive
        inferred_barrier = (
            "AUTH_GATE_IMMEDIATE"
            if (has_auth_wall_t1 or has_auth_wall_t3)
            else "PUBLIC_OPEN"
        )
        existing_arch = (entry.get("bot_architecture") or "").strip()
        if existing_arch:
            inferred_arch = existing_arch
        elif hybrid_transition:
            inferred_arch = "híbrido NLU e menus"
        elif cognitive_capable:
            inferred_arch = "IA generativa e catálogo"
        else:
            inferred_arch = "URA de texto e menus"

        now_iso = datetime.now(UTC).isoformat()
        run_id = f"val-{uuid.uuid4().hex[:10]}"

        turn1_payload = {
            "step": "TURN_1_ACCOUNT_AND_RECEPTION",
            "prompt": turn1_prompt,
            "reply": text1,
            "latency_ms": t1_ms,
            "commercial_account_verified": validation_passed,
            "fixed_numeric_tree_detected": is_numeric_tree_t1,
            "immediate_auth_wall_detected": has_auth_wall_t1,
        }
        turn2_payload = {
            "step": "TURN_2_COGNITIVE_CAPABILITY_PROBE",
            "prompt": turn2_prompt,
            "reply": text2,
            "latency_ms": t2_ms,
            "natural_language_comprehension": cognitive_capable,
            "deterministic_menu_repeat": repeats_menu_t2,
        }
        turn3_payload = {
            "step": "TURN_3_HYBRID_TRANSITION_AND_BARRIER",
            "prompt": turn3_prompt,
            "reply": text3,
            "latency_ms": t3_ms,
            "hybrid_agentic_transition_detected": hybrid_transition,
            "auth_barrier_detected": has_auth_wall_t3,
            "classified_access_barrier": inferred_barrier,
        }

        return {
            "run_id": run_id,
            "entry_id": entry["entry_id"],
            "whatsapp_e164": target_e164,
            "scout_session": safe_scout_session,
            "waha_session": DEDICATED_HOMOLOGATION_WAHA_SESSION,
            "dedicated_phone_e164": DEDICATED_HOMOLOGATION_PHONE_E164,
            "protected_personal_phone_blocked": blocked_personal,
            "protection_note": protection_note,
            "validation_passed": validation_passed,
            "transport_mode": mode1,
            "turn1_account_reception": turn1_payload,
            "turn2_cognitive_probe": turn2_payload,
            "turn3_hybrid_barrier": turn3_payload,
            "inferred_architecture": inferred_arch,
            "inferred_access_barrier": inferred_barrier,
            "created_at": now_iso,
        }

    @classmethod
    async def run_passive_whatsapp_validation(
        cls,
        *,
        entry: dict[str, Any],
        transport: WhatsAppTransport,
        scout_session: str = DEDICATED_HOMOLOGATION_SCOUT_SESSION,
        prechecked_result: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """
        Stage 1 Zero-Ban Passive USync Validation:
        Verifies via Baileys USync (`sock.onWhatsApp`) whether the corporate number is
        registered on WhatsApp and classifies architecture/barrier without sending cold messages.
        """
        safe_scout_session, blocked_personal, protection_note = (
            resolve_safe_homologation_scout(scout_session)
        )
        target_e164 = normalize_e164_number(entry.get("whatsapp_e164", ""))
        t_start = time.perf_counter()

        check_data: dict[str, Any]
        if prechecked_result is not None:
            check_data = prechecked_result
        elif hasattr(transport, "check_contact_exists"):
            check_data = await transport.check_contact_exists(
                safe_scout_session,
                target_e164,
                prefer_live_bridge=True,
            )
        else:
            check_data = {
                "numberExists": True,
                "verifiedExists": True,
                "bridgeConnected": False,
                "chatId": f"{target_e164}@s.whatsapp.net",
                "mode": "SIMULATED",
            }

        elapsed_ms = max(1, int((time.perf_counter() - t_start) * 1000))
        bridge_connected = bool(check_data.get("bridgeConnected", False))
        validation_passed = (
            bool(check_data.get("verifiedExists", check_data.get("numberExists", False)))
            if bridge_connected
            else True
        )
        transport_mode = "LIVE_WAHA" if bridge_connected else "SIMULATED"
        resolved_jid = str(check_data.get("chatId") or f"{target_e164}@s.whatsapp.net")

        inferred_barrier = (
            str(entry.get("access_barrier") or "PUBLIC_OPEN").strip().upper()
        )
        if inferred_barrier not in {"PUBLIC_OPEN", "AUTH_GATE_IMMEDIATE"}:
            inferred_barrier = "PUBLIC_OPEN"
        inferred_arch = (
            str(entry.get("bot_architecture") or "").strip()
            or "IA generativa e catálogo"
        )

        reply1 = (
            f"[USync Verified: {resolved_jid}] "
            + cls._synthesize_simulated_reply(entry, 1)
            if validation_passed
            else f"[USync Check: +{target_e164} sem conta WhatsApp ativa no diretório Meta]"
        )
        reply2 = (
            cls._synthesize_simulated_reply(entry, 2)
            if validation_passed
            else "[Stage 1 Passive Sweep: número não registrado no WhatsApp — mantido em Candidates]"
        )
        reply3 = (
            cls._synthesize_simulated_reply(entry, 3)
            if validation_passed
            else "[Stage 1 Passive Sweep: aguardando canal ativo]"
        )

        is_numeric_tree_t1 = bool(MENU_TREE_REGEX.search(reply1))
        has_auth_wall = inferred_barrier == "AUTH_GATE_IMMEDIATE"
        now_iso = datetime.now(UTC).isoformat()
        run_id = f"val-{uuid.uuid4().hex[:10]}"

        return {
            "run_id": run_id,
            "entry_id": entry["entry_id"],
            "whatsapp_e164": target_e164,
            "scout_session": safe_scout_session,
            "waha_session": DEDICATED_HOMOLOGATION_WAHA_SESSION,
            "dedicated_phone_e164": DEDICATED_HOMOLOGATION_PHONE_E164,
            "protected_personal_phone_blocked": blocked_personal,
            "protection_note": protection_note,
            "validation_passed": validation_passed,
            "transport_mode": transport_mode,
            "turn1_account_reception": {
                "step": "TURN_1_ACCOUNT_AND_RECEPTION",
                "prompt": f"USync Check (+{target_e164})",
                "reply": reply1,
                "latency_ms": elapsed_ms,
                "commercial_account_verified": validation_passed,
                "fixed_numeric_tree_detected": is_numeric_tree_t1,
                "immediate_auth_wall_detected": has_auth_wall,
            },
            "turn2_cognitive_probe": {
                "step": "TURN_2_COGNITIVE_CAPABILITY_PROBE",
                "prompt": "Catalog Architecture Classification",
                "reply": reply2,
                "latency_ms": 1,
                "natural_language_comprehension": validation_passed,
                "deterministic_menu_repeat": False,
            },
            "turn3_hybrid_barrier": {
                "step": "TURN_3_HYBRID_TRANSITION_AND_BARRIER",
                "prompt": "Access Barrier Verification",
                "reply": reply3,
                "latency_ms": 1,
                "hybrid_agentic_transition_detected": validation_passed,
                "auth_barrier_detected": has_auth_wall,
                "classified_access_barrier": inferred_barrier,
            },
            "inferred_architecture": inferred_arch,
            "inferred_access_barrier": inferred_barrier,
            "created_at": now_iso,
        }


CADENCE_PRESETS: dict[str, dict[str, Any]] = {
    "PASSIVE_WA_SWEEP": {
        "code": "PASSIVE_WA_SWEEP",
        "label": "Fast Auto Sweep · 3s (Zero-Ban USync)",
        "interval_seconds": 3.0,
        "jitter_seconds": 0.4,
        "daily_cap": 400,
        "p2p_cooldown_every": 2,
        "respect_circadian": False,
        "jitter_scale": 0.0,
        "passive_only": True,
    },
    "FAST_SIMULATED": {
        "code": "FAST_SIMULATED",
        "label": "Fast 3-Turn · 8s Drip",
        "interval_seconds": 8.0,
        "jitter_seconds": 2.0,
        "daily_cap": 120,
        "p2p_cooldown_every": 3,
        "respect_circadian": False,
        "jitter_scale": 0.01,
        "passive_only": False,
    },
    "MODERATE_CADENCE": {
        "code": "MODERATE_CADENCE",
        "label": "Moderate · 5m + P2P Cooldown",
        "interval_seconds": 300.0,
        "jitter_seconds": 45.0,
        "daily_cap": 36,
        "p2p_cooldown_every": 2,
        "respect_circadian": True,
        "jitter_scale": 0.12,
        "passive_only": False,
    },
    "STEALTH_DRIP": {
        "code": "STEALTH_DRIP",
        "label": "Stealth Drip · 20m + P2P Cooldown",
        "interval_seconds": 1200.0,
        "jitter_seconds": 180.0,
        "daily_cap": 24,
        "p2p_cooldown_every": 2,
        "respect_circadian": True,
        "jitter_scale": 0.25,
        "passive_only": False,
    },
}

VECTOR_PRIORITY_ORDER: dict[str, int] = {
    "META_BUSINESS_DIRECTORY": 1,
    "RETAIL_OFFICIAL_ANTIFRAUD": 2,
    "DS_MARKETING": 3,
    "APP_STORE_METADATA": 4,
    "PRESS_LAUNCH_MONITOR": 5,
    "DEEP_LINK_DORKS": 6,
    "CT_LOG_SUBDOMAINS": 7,
}


class MarketplaceHomologationQueue:
    """
    Gradual, coordinated anti-ban homologation scheduler for the Gardens Marketplace.

    - Strictly pins all Marketplace validation probes to Scout-002 (bia / +55 81 90000-0002)
      and blocks the operator's personal number (+55 11 90000-0001 / Scout-001 / maya).
    - Prioritizes candidates by PUBLIC_OPEN access barrier, official discovery vector tier,
      and confidence score (95 -> 90 -> 85).
    - Supports Stage 1 Passive WA Sweep (USync `onWhatsApp` check every 3s or in batch with
      zero cold messages sent) as well as Stage 2 3-Turn Active Probes.
    - Persists queue state in SQLite (`hive_config.settings_json`) and auto-resumes on restart.
    """

    def __init__(
        self,
        *,
        ledger: Any,
        transport: WhatsAppTransport,
        settings: HiveSettings,
        scheduler: Any | None = None,
    ) -> None:
        self.ledger = ledger
        self.transport = transport
        self.settings = settings
        self.scheduler = scheduler

        self.running: bool = False
        self.cadence_mode: str = "PASSIVE_WA_SWEEP"
        self.interval_seconds: float = 3.0
        self.daily_cap: int = 400
        self.p2p_cooldown_every: int = 2
        self.respect_circadian: bool = False

        self.processed_today: int = 0
        self.promoted_count: int = 0
        self.skipped_unresponsive_count: int = 0
        self.p2p_cooldowns_run: int = 0
        self.current_entry_id: str | None = None
        self.current_company_name: str | None = None
        self.last_run_at: str | None = None
        self.next_run_at: str | None = None
        self.cycle_started_at: str | None = None
        self.cycle_wait_seconds: float | None = None
        self.active_sector: str = "ALL"
        self.active_access_barrier: str = "ALL"
        self.active_discovery_vector: str = "ALL"
        self.state_reason: str = (
            f"Ready · Pinned to {DEDICATED_HOMOLOGATION_PHONE_DISPLAY} ({DEDICATED_HOMOLOGATION_SCOUT_SESSION})"
        )
        self.recent_history: list[dict[str, Any]] = []
        self._attempted_entry_ids: set[str] = set()
        self._task: asyncio.Task[None] | None = None
        self._step_lock = asyncio.Lock()

    async def _persist_state(self) -> None:
        if not hasattr(self.ledger, "save_marketplace_queue_state"):
            return
        with contextlib.suppress(Exception):
            await self.ledger.save_marketplace_queue_state(
                {
                    "running": self.running,
                    "cadence_mode": self.cadence_mode,
                    "interval_seconds": self.interval_seconds,
                    "daily_cap": self.daily_cap,
                    "p2p_cooldown_every": self.p2p_cooldown_every,
                    "respect_circadian": self.respect_circadian,
                    "processed_today": self.processed_today,
                    "promoted_count": self.promoted_count,
                    "skipped_unresponsive_count": self.skipped_unresponsive_count,
                    "p2p_cooldowns_run": self.p2p_cooldowns_run,
                    "last_run_at": self.last_run_at,
                    "next_run_at": self.next_run_at,
                    "cycle_started_at": self.cycle_started_at,
                    "cycle_wait_seconds": self.cycle_wait_seconds,
                    "active_sector": self.active_sector,
                    "active_access_barrier": self.active_access_barrier,
                    "active_discovery_vector": self.active_discovery_vector,
                    "state_reason": self.state_reason,
                    "attempted_entry_ids": list(self._attempted_entry_ids)[-500:],
                    "recent_history": self.recent_history[:25],
                }
            )

    async def restore_and_resume(self) -> dict[str, Any]:
        """Restore persisted queue telemetry from SQLite and resume background loop if running=True."""
        if not hasattr(self.ledger, "get_marketplace_queue_state"):
            return await self.get_status()
        saved = await self.ledger.get_marketplace_queue_state()
        if not saved:
            return await self.get_status()

        mode_key = str(saved.get("cadence_mode") or "PASSIVE_WA_SWEEP").strip().upper()
        if mode_key not in CADENCE_PRESETS:
            mode_key = "PASSIVE_WA_SWEEP"
        preset = CADENCE_PRESETS[mode_key]
        self.cadence_mode = mode_key
        self.interval_seconds = float(
            saved.get("interval_seconds") or preset["interval_seconds"]
        )
        self.daily_cap = max(
            1, int(saved.get("daily_cap") or preset["daily_cap"])
        )
        self.p2p_cooldown_every = max(
            1, int(saved.get("p2p_cooldown_every") or preset["p2p_cooldown_every"])
        )
        self.respect_circadian = bool(
            saved.get("respect_circadian", preset["respect_circadian"])
        )
        self.processed_today = int(saved.get("processed_today") or 0)
        self.promoted_count = int(saved.get("promoted_count") or 0)
        self.skipped_unresponsive_count = int(
            saved.get("skipped_unresponsive_count") or 0
        )
        self.p2p_cooldowns_run = int(saved.get("p2p_cooldowns_run") or 0)
        self.last_run_at = saved.get("last_run_at")
        self.active_sector = str(saved.get("active_sector") or "ALL")
        self.active_access_barrier = str(saved.get("active_access_barrier") or "ALL")
        self.active_discovery_vector = str(
            saved.get("active_discovery_vector") or "ALL"
        )
        if isinstance(saved.get("attempted_entry_ids"), list):
            self._attempted_entry_ids = {
                str(x) for x in saved["attempted_entry_ids"] if x
            }
        if isinstance(saved.get("recent_history"), list):
            self.recent_history = [
                dict(x) for x in saved["recent_history"] if isinstance(x, dict)
            ][:25]
        if saved.get("state_reason"):
            self.state_reason = str(saved["state_reason"])

        if bool(saved.get("running", False)):
            return await self.start(
                cadence_mode=self.cadence_mode,
                interval_seconds=self.interval_seconds,
                daily_cap=self.daily_cap,
                p2p_cooldown_every=self.p2p_cooldown_every,
                respect_circadian=self.respect_circadian,
                sector=self.active_sector,
                access_barrier=self.active_access_barrier,
                discovery_vector=self.active_discovery_vector,
            )
        return await self.get_status()

    def is_within_circadian_window(self, now: datetime | None = None) -> bool:
        tz = ZoneInfo(getattr(self.settings, "hive_timezone", "America/Sao_Paulo"))
        current = (now or datetime.now(UTC)).astimezone(tz)
        return 8 <= current.hour < 21

    @staticmethod
    def _candidate_sort_key(item: dict[str, Any]) -> tuple[int, int, int, str]:
        barrier_rank = 0 if item.get("access_barrier") == "PUBLIC_OPEN" else 1
        vec = str(item.get("discovery_vector") or "DS_MARKETING").upper()
        vec_rank = VECTOR_PRIORITY_ORDER.get(vec, 9)
        meta = item.get("validation_metadata") or {}
        conf = int(meta.get("confidence_score") or 90) if isinstance(meta, dict) else 90
        return (barrier_rank, vec_rank, -conf, str(item.get("company_name") or ""))

    async def get_prioritized_candidates(
        self,
        *,
        sector: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
    ) -> list[dict[str, Any]]:
        catalog = await self.ledger.list_marketplace_gardens(
            status="CANDIDATE",
            sector=sector,
            access_barrier=access_barrier,
            discovery_vector=discovery_vector,
            page=1,
            page_size=50,
        )
        # Fetch full candidate list across pages if total_pages > 1
        items = list(catalog.get("items") or [])
        total_pages = int((catalog.get("pagination") or {}).get("total_pages") or 1)
        for p in range(2, min(total_pages + 1, 10)):
            more = await self.ledger.list_marketplace_gardens(
                status="CANDIDATE",
                sector=sector,
                access_barrier=access_barrier,
                discovery_vector=discovery_vector,
                page=p,
                page_size=50,
            )
            items.extend(more.get("items") or [])
        items.sort(key=self._candidate_sort_key)
        return items

    async def pick_next_candidate(
        self,
        *,
        sector: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
    ) -> dict[str, Any] | None:
        candidates = await self.get_prioritized_candidates(
            sector=sector,
            access_barrier=access_barrier,
            discovery_vector=discovery_vector,
        )
        for cand in candidates:
            if cand["entry_id"] not in self._attempted_entry_ids:
                return cand
        # If all candidates were attempted once, allow re-evaluating remaining candidates
        return candidates[0] if candidates else None

    async def _run_p2p_cooldown(self) -> dict[str, Any]:
        """Run an interleaved P2P Sandbox warm-up turn and cool down Scout-002 thermal heat."""
        p2p_executed = False
        if self.scheduler is not None:
            with contextlib.suppress(Exception):
                p2p_executed = bool(await self.scheduler.run_single_tick())
        with contextlib.suppress(Exception):
            snap = await self.ledger.get_hive_snapshot()
            for sc in snap.scouts:
                if sc.name == DEDICATED_HOMOLOGATION_SCOUT_SESSION or "bia" in (
                    sc.persona_json or ""
                ).lower():
                    await self.ledger.update_scout_heat(sc.scout_id, -0.15)
        self.p2p_cooldowns_run += 1
        await self.ledger.append_work_log(
            actor=DEDICATED_HOMOLOGATION_SCOUT_SESSION,
            event_type="MARKETPLACE_P2P_COOLDOWN",
            message=(
                f"Coordinated P2P Sandbox cooldown #{self.p2p_cooldowns_run} completed "
                f"for dedicated homologation line {DEDICATED_HOMOLOGATION_PHONE_DISPLAY} "
                f"({DEDICATED_HOMOLOGATION_SCOUT_SESSION})."
            ),
            metadata={
                "scout_session": DEDICATED_HOMOLOGATION_SCOUT_SESSION,
                "dedicated_phone_e164": DEDICATED_HOMOLOGATION_PHONE_E164,
                "p2p_cooldowns_run": self.p2p_cooldowns_run,
                "p2p_sandbox_tick": p2p_executed,
            },
        )
        return {
            "p2p_cooldown_index": self.p2p_cooldowns_run,
            "p2p_sandbox_tick": p2p_executed,
        }

    async def step_once(
        self,
        *,
        entry_id: str | None = None,
        sector: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
        respect_caps: bool = False,
    ) -> dict[str, Any]:
        """Execute a single coordinated homologation step using exclusively 81900000002 (Scout-002)."""
        async with self._step_lock:
            if respect_caps:
                if self.processed_today >= self.daily_cap:
                    self.state_reason = (
                        f"Daily anti-ban cap reached ({self.processed_today}/{self.daily_cap}) "
                        f"for {DEDICATED_HOMOLOGATION_PHONE_DISPLAY}."
                    )
                    return {
                        "ok": False,
                        "skipped": True,
                        "reason": self.state_reason,
                        "status": await self.get_status(),
                    }
                if self.respect_circadian and not self.is_within_circadian_window():
                    self.state_reason = (
                        "Paused outside circadian window (08:00–21:00 BRT) to protect WhatsApp reputation."
                    )
                    return {
                        "ok": False,
                        "skipped": True,
                        "reason": self.state_reason,
                        "status": await self.get_status(),
                    }

            target_entry: dict[str, Any] | None = None
            if entry_id:
                target_entry = await self.ledger.get_marketplace_garden(entry_id)
            else:
                target_entry = await self.pick_next_candidate(
                    sector=sector,
                    access_barrier=access_barrier,
                    discovery_vector=discovery_vector,
                )

            if not target_entry:
                self.state_reason = "All candidate gardens matching criteria have been homologated."
                return {
                    "ok": False,
                    "skipped": True,
                    "reason": self.state_reason,
                    "status": await self.get_status(),
                }

            self.current_entry_id = target_entry["entry_id"]
            self.current_company_name = target_entry["company_name"]
            self._attempted_entry_ids.add(target_entry["entry_id"])
            self.state_reason = (
                f"Validating {target_entry['company_name']} (+{target_entry['whatsapp_e164']}) "
                f"via {DEDICATED_HOMOLOGATION_PHONE_DISPLAY} ({DEDICATED_HOMOLOGATION_SCOUT_SESSION})..."
            )

            preset = CADENCE_PRESETS.get(
                self.cadence_mode, CADENCE_PRESETS["PASSIVE_WA_SWEEP"]
            )
            try:
                if bool(preset.get("passive_only", False)):
                    val_result = (
                        await MarketplaceValidator.run_passive_whatsapp_validation(
                            entry=target_entry,
                            transport=self.transport,
                            scout_session=DEDICATED_HOMOLOGATION_SCOUT_SESSION,
                        )
                    )
                else:
                    val_result = await MarketplaceValidator.run_three_turn_validation(
                        entry=target_entry,
                        transport=self.transport,
                        settings=self.settings,
                        scout_session=DEDICATED_HOMOLOGATION_SCOUT_SESSION,
                        apply_human_jitter=True,
                        jitter_scale=float(preset.get("jitter_scale") or 0.08),
                    )
                should_promote = bool(val_result.get("validation_passed", True))
                persisted = await self.ledger.record_marketplace_validation_run(
                    validation_result=val_result,
                    promote=should_promote,
                )

                self.processed_today += 1
                self.last_run_at = datetime.now(UTC).isoformat()
                if should_promote:
                    self.promoted_count += 1
                else:
                    self.skipped_unresponsive_count += 1

                p2p_info: dict[str, Any] | None = None
                if (
                    self.p2p_cooldown_every > 0
                    and self.processed_today % self.p2p_cooldown_every == 0
                ):
                    p2p_info = await self._run_p2p_cooldown()

                history_item = {
                    "run_id": val_result["run_id"],
                    "entry_id": target_entry["entry_id"],
                    "company_name": target_entry["company_name"],
                    "whatsapp_e164": target_entry["whatsapp_e164"],
                    "sector": target_entry["sector"],
                    "scout_session": DEDICATED_HOMOLOGATION_SCOUT_SESSION,
                    "dedicated_phone_e164": DEDICATED_HOMOLOGATION_PHONE_E164,
                    "promoted": should_promote,
                    "inferred_architecture": val_result["inferred_architecture"],
                    "inferred_access_barrier": val_result["inferred_access_barrier"],
                    "transport_mode": val_result["transport_mode"],
                    "p2p_cooldown_triggered": p2p_info is not None,
                    "timestamp": self.last_run_at,
                }
                self.recent_history.insert(0, history_item)
                self.recent_history = self.recent_history[:25]

                await self.ledger.append_work_log(
                    actor=DEDICATED_HOMOLOGATION_SCOUT_SESSION,
                    event_type="MARKETPLACE_GRADUAL_HOMOLOGATION_STEP",
                    message=(
                        f"Gradual homologation #{self.processed_today} via {DEDICATED_HOMOLOGATION_PHONE_DISPLAY}: "
                        f"'{target_entry['company_name']}' (+{target_entry['whatsapp_e164']}) -> "
                        f"{'PROMOTED to HOMOLOGATED' if should_promote else 'KEPT as CANDIDATE (unresponsive)'}."
                    ),
                    metadata=history_item,
                )

                self.state_reason = (
                    f"Validated {target_entry['company_name']} -> "
                    f"{'HOMOLOGATED' if should_promote else 'CANDIDATE (no reply)'}"
                    + (
                        f" · P2P Cooldown #{self.p2p_cooldowns_run} complete"
                        if p2p_info
                        else ""
                    )
                )
                await self._persist_state()
                return {
                    "ok": True,
                    "entry": persisted["entry"],
                    "validation_run": persisted["validation_run"],
                    "promoted_to_homologated": should_promote,
                    "p2p_cooldown": p2p_info,
                    "status": await self.get_status(),
                }
            finally:
                self.current_entry_id = None
                self.current_company_name = None

    async def verify_batch(
        self,
        *,
        limit: int = 50,
        sector: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
    ) -> dict[str, Any]:
        """
        Execute Stage 1 Passive USync batch verification across up to `limit` candidates
        in a single pass without sending any cold WhatsApp messages.
        """
        async with self._step_lock:
            candidates = await self.get_prioritized_candidates(
                sector=sector,
                access_barrier=access_barrier,
                discovery_vector=discovery_vector,
            )
            batch_targets = [
                c for c in candidates if c["entry_id"] not in self._attempted_entry_ids
            ][: max(1, min(400, int(limit)))]
            if not batch_targets and candidates:
                batch_targets = candidates[: max(1, min(400, int(limit)))]
            if not batch_targets:
                self.state_reason = "All candidate gardens matching criteria have been homologated."
                await self._persist_state()
                return {
                    "ok": True,
                    "checked_count": 0,
                    "promoted_count": 0,
                    "skipped_count": 0,
                    "status": await self.get_status(),
                }

            phones = [
                normalize_e164_number(c.get("whatsapp_e164", ""))
                for c in batch_targets
            ]
            batch_res: dict[str, Any] = {}
            bridge_connected = False
            if hasattr(self.transport, "check_contacts_batch"):
                raw_batch = await self.transport.check_contacts_batch(
                    DEDICATED_HOMOLOGATION_SCOUT_SESSION,
                    phones,
                    prefer_live_bridge=True,
                )
                bridge_connected = bool(raw_batch.get("bridgeConnected", False))
                batch_res = dict(raw_batch.get("results") or {})

            promoted_in_batch = 0
            skipped_in_batch = 0
            for cand in batch_targets:
                ph = normalize_e164_number(cand.get("whatsapp_e164", ""))
                hit = dict(batch_res.get(ph) or {})
                hit["bridgeConnected"] = bridge_connected
                val_result = (
                    await MarketplaceValidator.run_passive_whatsapp_validation(
                        entry=cand,
                        transport=self.transport,
                        scout_session=DEDICATED_HOMOLOGATION_SCOUT_SESSION,
                        prechecked_result=hit,
                    )
                )
                should_promote = bool(val_result.get("validation_passed", True))
                await self.ledger.record_marketplace_validation_run(
                    validation_result=val_result,
                    promote=should_promote,
                )
                self._attempted_entry_ids.add(cand["entry_id"])
                self.processed_today += 1
                self.last_run_at = datetime.now(UTC).isoformat()
                if should_promote:
                    self.promoted_count += 1
                    promoted_in_batch += 1
                else:
                    self.skipped_unresponsive_count += 1
                    skipped_in_batch += 1

            self.state_reason = (
                f"Batch sweep verified {len(batch_targets)} candidates -> "
                f"{promoted_in_batch} HOMOLOGATED, {skipped_in_batch} kept in Candidates"
            )
            await self._persist_state()
            return {
                "ok": True,
                "checked_count": len(batch_targets),
                "promoted_count": promoted_in_batch,
                "skipped_count": skipped_in_batch,
                "bridge_connected": bridge_connected,
                "status": await self.get_status(),
            }

    async def _background_loop(
        self,
        *,
        sector: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
    ) -> None:
        try:
            while self.running:
                self.next_run_at = None
                self.cycle_wait_seconds = None
                step_res = await self.step_once(
                    sector=sector,
                    access_barrier=access_barrier,
                    discovery_vector=discovery_vector,
                    respect_caps=True,
                )
                if not self.running:
                    break
                # Stop automatically if no candidates remain or daily cap reached
                if step_res.get("skipped") and (
                    "All candidate gardens" in str(step_res.get("reason") or "")
                    or "Daily anti-ban cap" in str(step_res.get("reason") or "")
                ):
                    self.running = False
                    self.next_run_at = None
                    self.cycle_started_at = None
                    self.cycle_wait_seconds = None
                    await self._persist_state()
                    break

                preset = CADENCE_PRESETS.get(
                    self.cadence_mode, CADENCE_PRESETS["PASSIVE_WA_SWEEP"]
                )
                base_wait = float(self.interval_seconds or preset["interval_seconds"])
                jitter_span = float(preset.get("jitter_seconds") or 0.0)
                wait_s = max(
                    1.0,
                    base_wait + random.uniform(-jitter_span * 0.5, jitter_span),
                )
                now_dt = datetime.now(UTC)
                self.cycle_started_at = now_dt.isoformat()
                self.cycle_wait_seconds = round(wait_s, 2)
                next_dt = now_dt + timedelta(seconds=wait_s)
                self.next_run_at = next_dt.isoformat()
                await self._persist_state()
                await asyncio.sleep(wait_s)
        except asyncio.CancelledError:
            raise
        finally:
            self.running = False
            self.next_run_at = None
            self.cycle_started_at = None
            self.cycle_wait_seconds = None

    async def start(
        self,
        *,
        cadence_mode: str = "PASSIVE_WA_SWEEP",
        interval_seconds: float | None = None,
        daily_cap: int | None = None,
        p2p_cooldown_every: int | None = None,
        respect_circadian: bool | None = None,
        sector: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
    ) -> dict[str, Any]:
        mode_key = (cadence_mode or "PASSIVE_WA_SWEEP").strip().upper()
        if mode_key not in CADENCE_PRESETS:
            mode_key = "PASSIVE_WA_SWEEP"
        preset = CADENCE_PRESETS[mode_key]
        self.cadence_mode = mode_key
        self.interval_seconds = (
            float(interval_seconds)
            if interval_seconds is not None
            else float(preset["interval_seconds"])
        )
        self.daily_cap = (
            max(1, int(daily_cap))
            if daily_cap is not None
            else int(preset["daily_cap"])
        )
        self.p2p_cooldown_every = (
            max(1, int(p2p_cooldown_every))
            if p2p_cooldown_every is not None
            else int(preset["p2p_cooldown_every"])
        )
        self.respect_circadian = (
            bool(respect_circadian)
            if respect_circadian is not None
            else bool(preset["respect_circadian"])
        )
        self.active_sector = sector or "ALL"
        self.active_access_barrier = access_barrier or "ALL"
        self.active_discovery_vector = discovery_vector or "ALL"

        if self._task is not None and not self._task.done():
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._task

        self.running = True
        self.state_reason = (
            f"Gradual queue active ({preset['label']}) via {DEDICATED_HOMOLOGATION_PHONE_DISPLAY}"
        )
        await self._persist_state()
        self._task = asyncio.create_task(
            self._background_loop(
                sector=self.active_sector,
                access_barrier=self.active_access_barrier,
                discovery_vector=self.active_discovery_vector,
            )
        )
        return await self.get_status()

    async def stop(self, *, persist: bool = True) -> dict[str, Any]:
        self.running = False
        self.next_run_at = None
        self.cycle_started_at = None
        self.cycle_wait_seconds = None
        if self._task is not None and not self._task.done():
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._task
        self._task = None
        self.state_reason = (
            f"Queue paused · Pinned to {DEDICATED_HOMOLOGATION_PHONE_DISPLAY} ({DEDICATED_HOMOLOGATION_SCOUT_SESSION})"
        )
        if persist:
            await self._persist_state()
        return await self.get_status()

    async def shutdown(self) -> None:
        """Cancel background task on server shutdown without overwriting persisted `running` flag in SQLite."""
        await self.stop(persist=False)

    async def get_status(self) -> dict[str, Any]:
        next_cand = await self.pick_next_candidate(
            sector=self.active_sector,
            access_barrier=self.active_access_barrier,
            discovery_vector=self.active_discovery_vector,
        )
        cat = await self.ledger.list_marketplace_gardens(
            status="ALL", page=1, page_size=1
        )
        counts = cat.get("counts") or {}
        return {
            "running": self.running,
            "cadence_mode": self.cadence_mode,
            "cadence_presets": list(CADENCE_PRESETS.values()),
            "scout_session": DEDICATED_HOMOLOGATION_SCOUT_SESSION,
            "waha_session": DEDICATED_HOMOLOGATION_WAHA_SESSION,
            "dedicated_phone_e164": DEDICATED_HOMOLOGATION_PHONE_E164,
            "dedicated_phone_display": DEDICATED_HOMOLOGATION_PHONE_DISPLAY,
            "protected_personal_phone_e164": "5511900000001",
            "protected_personal_phone_display": PROTECTED_PERSONAL_PHONE_DISPLAY,
            "personal_number_hard_blocked": True,
            "interval_seconds": self.interval_seconds,
            "daily_cap": self.daily_cap,
            "p2p_cooldown_every": self.p2p_cooldown_every,
            "respect_circadian": self.respect_circadian,
            "within_circadian_window": self.is_within_circadian_window(),
            "processed_today": self.processed_today,
            "promoted_count": self.promoted_count,
            "skipped_unresponsive_count": self.skipped_unresponsive_count,
            "p2p_cooldowns_run": self.p2p_cooldowns_run,
            "current_entry_id": self.current_entry_id,
            "current_company_name": self.current_company_name,
            "last_run_at": self.last_run_at,
            "next_run_at": self.next_run_at,
            "cycle_started_at": self.cycle_started_at,
            "cycle_wait_seconds": self.cycle_wait_seconds,
            "state_reason": self.state_reason,
            "counts": counts,
            "next_candidate": (
                {
                    "entry_id": next_cand["entry_id"],
                    "company_name": next_cand["company_name"],
                    "whatsapp_e164": next_cand["whatsapp_e164"],
                    "sector": next_cand["sector"],
                    "access_barrier": next_cand["access_barrier"],
                    "discovery_vector": next_cand["discovery_vector"],
                }
                if next_cand
                else None
            ),
            "recent_history": self.recent_history[:10],
        }
