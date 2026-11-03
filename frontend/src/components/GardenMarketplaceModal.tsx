import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface MarketplaceValidationTurn {
  step: string;
  prompt: string;
  reply: string;
  latency_ms: number;
  [key: string]: unknown;
}

export interface MarketplaceGardenEntry {
  entry_id: string;
  company_name: string;
  whatsapp_e164: string;
  domain: string;
  logo_url: string;
  sector: string;
  bot_architecture: string;
  access_barrier: "PUBLIC_OPEN" | "AUTH_GATE_IMMEDIATE";
  homologation_status: "HOMOLOGATED" | "CANDIDATE";
  discovery_vector: string;
  suggested_mission: string;
  validation_metadata?: Record<string, unknown>;
  last_validated_at?: string;
}

export interface DiscoveryVectorMeta {
  code: string;
  title: string;
  description: string;
  source_pattern: string;
}

interface MarketplaceListResponse {
  items: MarketplaceGardenEntry[];
  pagination: {
    page: number;
    page_size: number;
    total_items: number;
    total_pages: number;
  };
  counts: {
    total: number;
    homologated: number;
    candidate: number;
    public_open: number;
    auth_gate_immediate: number;
  };
  facets: {
    sectors: string[];
    architectures: string[];
    discovery_vectors: DiscoveryVectorMeta[];
  };
}

interface GardenMarketplaceModalProps {
  open: boolean;
  selectedE164?: string;
  activeScoutSession?: string;
  onClose: () => void;
  onSelectCompany: (entry: MarketplaceGardenEntry) => void;
}

const SECTOR_LABELS: Record<string, { label: string }> = {
  varejo: { label: "Varejo" },
  financeiro: { label: "Financeiro" },
  telecom: { label: "Telecom" },
  "cosméticos": { label: "Cosméticos" },
  moda: { label: "Moda" },
  "farmácia": { label: "Farmácia" },
  supermercado: { label: "Supermercado" },
  "aviação": { label: "Aviação" },
};

function formatE164Display(rawE164: string): string {
  const digits = String(rawE164 || "").replace(/\D+/g, "");
  if (digits.startsWith("55800") && digits.length >= 12) {
    return `+55 0800 ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  if (digits.startsWith("55") && digits.length === 13) {
    return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.startsWith("55") && digits.length === 12) {
    return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  return `+${digits || rawE164}`;
}

function buildPaginationRange(
  current: number,
  total: number
): Array<number | "ellipsis-left" | "ellipsis-right"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ellipsis-left" | "ellipsis-right"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) {
    pages.push("ellipsis-left");
  }
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < total - 1) {
    pages.push("ellipsis-right");
  }
  pages.push(total);
  return pages;
}

const ARCHITECTURE_FILTER_OPTIONS = [
  { value: "ALL", label: "All Architectures" },
  { value: "IA generativa", label: "Generative AI" },
  { value: "híbrido", label: "Hybrid NLU / GenAI" },
  { value: "multiagente", label: "Multi-Agent" },
  { value: "NLU", label: "NLU & Intent" },
  { value: "URA", label: "Text URA & Menus" },
  { value: "catálogo", label: "Catalog & Commerce" },
  { value: "árvore", label: "Decision Tree" },
];

const FALLBACK_CATALOG: MarketplaceGardenEntry[] = [
  {
    entry_id: "mkt-lu-do-magalu",
    company_name: "Lu do Magalu",
    whatsapp_e164: "5511974627106",
    domain: "magazineluiza.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=magazineluiza.com.br&sz=128",
    sector: "varejo",
    bot_architecture: "IA generativa e catálogo",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Lu do Magalu com arquitetura IA generativa e catálogo. Mapear busca de catálogo de produtos, consistência de preços e SKUs, regras de cupons promocionais, cálculo de frete por CEP e gatilhos de transbordo.",
  },
  {
    entry_id: "mkt-casas-bahia",
    company_name: "Casas Bahia",
    whatsapp_e164: "5511950547041",
    domain: "casasbahia.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=casasbahia.com.br&sz=128",
    sector: "varejo",
    bot_architecture: "IA generativa multimodal",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Casas Bahia com arquitetura IA generativa multimodal. Mapear busca de catálogo de produtos, consistência de preços e SKUs, regras de cupons promocionais, cálculo de frete por CEP e gatilhos de transbordo.",
  },
  {
    entry_id: "mkt-bia-do-bradesco",
    company_name: "BIA do Bradesco",
    whatsapp_e164: "551133350237",
    domain: "bradesco.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=bradesco.com.br&sz=128",
    sector: "financeiro",
    bot_architecture: "híbrido Watson e Azure",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial BIA do Bradesco com arquitetura híbrido Watson e Azure. Mapear menus de triagem inicial, roteamento cognitivo de intenções, fronteiras de serviços Pix e crédito, barreiras de CPF e regras de segurança.",
  },
  {
    entry_id: "mkt-banco-do-brasil",
    company_name: "Banco do Brasil",
    whatsapp_e164: "556140040001",
    domain: "bb.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=bb.com.br&sz=128",
    sector: "financeiro",
    bot_architecture: "IA generativa e multiagente",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Banco do Brasil com arquitetura IA generativa e multiagente. Mapear menus de triagem inicial, roteamento cognitivo de intenções, fronteiras de serviços Pix e crédito, barreiras de CPF e regras de segurança.",
  },
  {
    entry_id: "mkt-vivo-aura",
    company_name: "Vivo Aura",
    whatsapp_e164: "5511999151515",
    domain: "vivo.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=vivo.com.br&sz=128",
    sector: "telecom",
    bot_architecture: "híbrido NLU e menus",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Vivo Aura com arquitetura híbrido NLU e menus. Mapear catálogo de planos, fluxos NLU de suporte técnico, consulta de fatura e franquia de dados, e rotas de escalonamento para especialista.",
  },
  {
    entry_id: "mkt-natura-nat",
    company_name: "Natura Nat",
    whatsapp_e164: "5511930360000",
    domain: "natura.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=natura.com.br&sz=128",
    sector: "cosméticos",
    bot_architecture: "NLU e árvore de decisão",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Natura Nat com arquitetura NLU e árvore de decisão. Mapear fluxos de recomendação consultiva de beleza, busca de catálogo de perfumaria e skincare, roteamento de consultoras e regras de sacola.",
  },
  {
    entry_id: "mkt-claro",
    company_name: "Claro",
    whatsapp_e164: "5511999910621",
    domain: "claro.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=claro.com.br&sz=128",
    sector: "telecom",
    bot_architecture: "URA de texto e menus",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Claro com arquitetura URA de texto e menus. Mapear catálogo de planos, fluxos NLU de suporte técnico, consulta de fatura e franquia de dados, e rotas de escalonamento para especialista.",
  },
  {
    entry_id: "mkt-lojas-renner",
    company_name: "Lojas Renner",
    whatsapp_e164: "555139214004",
    domain: "lojasrenner.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=lojasrenner.com.br&sz=128",
    sector: "moda",
    bot_architecture: "compras assistidas e catálogo",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Lojas Renner com arquitetura compras assistidas e catálogo. Mapear fluxos de compras assistidas, consulta de grade de tamanhos e estoque em loja, navegação de catálogo digital e limites de cartão próprio.",
  },
  {
    entry_id: "mkt-riachuelo-helo",
    company_name: "Riachuelo Helô",
    whatsapp_e164: "558007723555",
    domain: "riachuelo.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=riachuelo.com.br&sz=128",
    sector: "moda",
    bot_architecture: "vendas e roteamento de loja",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Riachuelo Helô com arquitetura vendas e roteamento de loja. Mapear fluxos de compras assistidas, consulta de grade de tamanhos e estoque em loja, navegação de catálogo digital e limites de cartão próprio.",
  },
  {
    entry_id: "mkt-cea",
    company_name: "C&A",
    whatsapp_e164: "551135852941",
    domain: "cea.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=cea.com.br&sz=128",
    sector: "moda",
    bot_architecture: "compras e atendimento",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial C&A com arquitetura compras e atendimento. Mapear fluxos de compras assistidas, consulta de grade de tamanhos e estoque em loja, navegação de catálogo digital e limites de cartão próprio.",
  },
  {
    entry_id: "mkt-o-boticario",
    company_name: "O Boticário",
    whatsapp_e164: "558007440010",
    domain: "boticario.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=boticario.com.br&sz=128",
    sector: "cosméticos",
    bot_architecture: "vendas e consultoria",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial O Boticário com arquitetura vendas e consultoria. Mapear fluxos de recomendação consultiva de beleza, busca de catálogo de perfumaria e skincare, roteamento de consultoras e regras de sacola.",
  },
  {
    entry_id: "mkt-drogasil",
    company_name: "Drogasil",
    whatsapp_e164: "551130048007",
    domain: "drogasil.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=drogasil.com.br&sz=128",
    sector: "farmácia",
    bot_architecture: "busca de produtos e ofertas",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Drogasil com arquitetura busca de produtos e ofertas. Mapear busca de medicamentos e dermocosméticos, consulta de ofertas ativas, disponibilidade de retirada em loja e travas de receita médica.",
  },
  {
    entry_id: "mkt-droga-raia",
    company_name: "Droga Raia",
    whatsapp_e164: "551130037242",
    domain: "drogaraia.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=drogaraia.com.br&sz=128",
    sector: "farmácia",
    bot_architecture: "autoatendimento e catálogo",
    access_barrier: "PUBLIC_OPEN",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Droga Raia com arquitetura autoatendimento e catálogo. Mapear busca de medicamentos e dermocosméticos, consulta de ofertas ativas, disponibilidade de retirada em loja e travas de receita médica.",
  },
  {
    entry_id: "mkt-inter-seven",
    company_name: "Inter Seven",
    whatsapp_e164: "553130034070",
    domain: "inter.co",
    logo_url: "https://www.google.com/s2/favicons?domain=inter.co&sz=128",
    sector: "financeiro",
    bot_architecture: "multiagente e Pix",
    access_barrier: "AUTH_GATE_IMMEDIATE",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Inter Seven com arquitetura multiagente e Pix. Mapear menus de triagem inicial, roteamento cognitivo de intenções, fronteiras de serviços Pix e crédito, barreiras de CPF e regras de segurança.",
  },
  {
    entry_id: "mkt-itau",
    company_name: "Itaú",
    whatsapp_e164: "551140044828",
    domain: "itau.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=itau.com.br&sz=128",
    sector: "financeiro",
    bot_architecture: "atendimento segmentado",
    access_barrier: "AUTH_GATE_IMMEDIATE",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Itaú com arquitetura atendimento segmentado. Mapear menus de triagem inicial, roteamento cognitivo de intenções, fronteiras de serviços Pix e crédito, barreiras de CPF e regras de segurança.",
  },
  {
    entry_id: "mkt-caixa-economica",
    company_name: "Caixa Econômica",
    whatsapp_e164: "558001040104",
    domain: "caixa.gov.br",
    logo_url: "https://www.google.com/s2/favicons?domain=caixa.gov.br&sz=128",
    sector: "financeiro",
    bot_architecture: "árvore de decisão e regras",
    access_barrier: "AUTH_GATE_IMMEDIATE",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Caixa Econômica com arquitetura árvore de decisão e regras. Mapear menus de triagem inicial, roteamento cognitivo de intenções, fronteiras de serviços Pix e crédito, barreiras de CPF e regras de segurança.",
  },
  {
    entry_id: "mkt-carrefour",
    company_name: "Carrefour",
    whatsapp_e164: "551130042222",
    domain: "carrefour.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=carrefour.com.br&sz=128",
    sector: "supermercado",
    bot_architecture: "pedidos e fidelidade",
    access_barrier: "AUTH_GATE_IMMEDIATE",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Carrefour com arquitetura pedidos e fidelidade. Mapear ofertas de encarte semanal, ativação de programa de fidelidade, agendamento de entrega por faixa de CEP e barreiras de identificação por CPF.",
  },
  {
    entry_id: "mkt-pao-de-acucar",
    company_name: "Pão de Açúcar",
    whatsapp_e164: "5511997672222",
    domain: "paodeacucar.com",
    logo_url: "https://www.google.com/s2/favicons?domain=paodeacucar.com&sz=128",
    sector: "supermercado",
    bot_architecture: "programa de fidelidade",
    access_barrier: "AUTH_GATE_IMMEDIATE",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Pão de Açúcar com arquitetura programa de fidelidade. Mapear ofertas de encarte semanal, ativação de programa de fidelidade, agendamento de entrega por faixa de CEP e barreiras de identificação por CPF.",
  },
  {
    entry_id: "mkt-cea-pay",
    company_name: "C&A Pay",
    whatsapp_e164: "551135852950",
    domain: "cea.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=cea.com.br&sz=128",
    sector: "financeiro",
    bot_architecture: "serviços de cartão próprio",
    access_barrier: "AUTH_GATE_IMMEDIATE",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial C&A Pay com arquitetura serviços de cartão próprio. Mapear menus de triagem inicial, roteamento cognitivo de intenções, fronteiras de serviços Pix e crédito, barreiras de CPF e regras de segurança.",
  },
  {
    entry_id: "mkt-gol-linhas-aereas",
    company_name: "Gol Linhas Aéreas",
    whatsapp_e164: "5511940161977",
    domain: "voegol.com.br",
    logo_url: "https://www.google.com/s2/favicons?domain=voegol.com.br&sz=128",
    sector: "aviação",
    bot_architecture: "check-in e localizador",
    access_barrier: "AUTH_GATE_IMMEDIATE",
    homologation_status: "HOMOLOGATED",
    discovery_vector: "INITIAL_REPOSITORY",
    suggested_mission:
      "Auditar o canal oficial Gol Linhas Aéreas com arquitetura check-in e localizador. Mapear consulta de status de voo, regras de franquia de bagagem, barreira de código localizador de reserva e transições de check-in.",
  },
];

const FALLBACK_VECTORS: DiscoveryVectorMeta[] = [
  {
    code: "DS_MARKETING",
    title: "Clientes ds.marketing",
    description:
      "Supermercados, drogarias e farmácias de manipulação com encartes semanais e selo DS Agentes.",
    source_pattern: "ds.marketing / encartes digitais",
  },
  {
    code: "META_BUSINESS_DIRECTORY",
    title: "Guia de Negócios da Meta",
    description:
      "Diretório oficial do WhatsApp no Brasil e facebook.com/business/partner-directory com selo verde.",
    source_pattern: "facebook.com/business/partner-directory",
  },
  {
    code: "RETAIL_OFFICIAL_ANTIFRAUD",
    title: "Canais Oficiais e Antifraude",
    description:
      "Coleta nos 200 maiores e-commerces nacionais separando IA de vendas do suporte humano.",
    source_pattern: "top-200 e-commerce antifraud pages",
  },
  {
    code: "PRESS_LAUNCH_MONITOR",
    title: "Monitoramento de Imprensa",
    description:
      "Matérias e comunicados em portais de tecnologia anunciando novas assistentes virtuais.",
    source_pattern: "tech & business press releases",
  },
  {
    code: "APP_STORE_METADATA",
    title: "Metadados de Lojas de Apps",
    description:
      "Telefones corporativos nas fichas técnicas da Google Play Store e Apple App Store.",
    source_pattern: "Google Play & App Store developer sheets",
  },
  {
    code: "DEEP_LINK_DORKS",
    title: "Dorks de Links Profundos",
    description:
      "URLs indexadas com redirecionamentos wa.me/55 e api.whatsapp.com/send.",
    source_pattern: "wa.me/55* & api.whatsapp.com/send",
  },
  {
    code: "CT_LOG_SUBDOMAINS",
    title: "Transparência de Certificados",
    description:
      "Registros SSL apontados para Take Blip, Zenvia, Typebot e Evolution API.",
    source_pattern: "crt.sh / Take Blip, Zenvia, Typebot",
  },
];

function BrandLogoAvatar({
  companyName,
  domain,
  logoUrl,
  size = 36,
}: {
  companyName: string;
  domain: string;
  logoUrl: string;
  size?: number;
}) {
  const [fallbackStep, setFallbackStep] = useState<0 | 1 | 2>(0);
  const initials = useMemo(() => {
    const parts = companyName
      .replace(/[^A-Za-zÀ-ÿ0-9\s&]/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "WA";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [companyName]);

  const activeSrc =
    fallbackStep === 0
      ? logoUrl || `https://www.google.com/s2/favicons?domain=${domain}&sz=128`
      : `https://icons.duckduckgo.com/ip3/${domain}.ico`;

  if (fallbackStep === 2) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 9,
          background: "var(--raised)",
          color: "var(--ink)",
          border: "1px solid var(--line-strong)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
          fontSize: 11.5,
          fontFamily: "var(--font-mono)",
          flexShrink: 0,
        }}
      >
        {initials}
      </div>
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 9,
        background: "#ffffff",
        border: "1px solid var(--line)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        flexShrink: 0,
        padding: 3,
      }}
    >
      <img
        src={activeSrc}
        alt={companyName}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          borderRadius: 6,
        }}
        onError={() => setFallbackStep((prev) => (prev === 0 ? 1 : 2))}
      />
    </div>
  );
}

const SelectChevron: React.FC = () => (
  <span className="hf-settings-select-chevron" aria-hidden="true">
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path
        d="M3 4.5L6 7.5L9 4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);

export const GardenMarketplaceModal: React.FC<GardenMarketplaceModalProps> = ({
  open,
  selectedE164,
  activeScoutSession = "Scout-002",
  onClose,
  onSelectCompany,
}) => {
  // Always pin Marketplace homologation to Scout-002 (+55 81 90000-0002) and protect +55 11 90000-0001
  const dedicatedScoutSession = useMemo(() => {
    const raw = (activeScoutSession || "").trim().toLowerCase();
    if (
      !raw ||
      raw === "scout-001" ||
      raw === "maya" ||
      raw.includes("11900000001")
    ) {
      return "Scout-002";
    }
    return "Scout-002";
  }, [activeScoutSession]);
  const [activeTab, setActiveTab] = useState<
    "ALL" | "HOMOLOGATED" | "CANDIDATE" | "DISCOVERY"
  >("HOMOLOGATED");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [search, setSearch] = useState("");
  const [sectorFilter, setSectorFilter] = useState("ALL");
  const [archFilter, setArchFilter] = useState("ALL");
  const [barrierFilter, setBarrierFilter] = useState("ALL");
  const [vectorFilter, setVectorFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<16 | 20 | 40>(20);

  const [items, setItems] = useState<MarketplaceGardenEntry[]>(FALLBACK_CATALOG);
  const [totalPages, setTotalPages] = useState(2);
  const [totalItems, setTotalItems] = useState(FALLBACK_CATALOG.length);
  const [counts, setCounts] = useState({
    total: 348,
    homologated: 20,
    candidate: 328,
    public_open: 312,
    auth_gate_immediate: 36,
  });
  const [vectorsMeta, setVectorsMeta] =
    useState<DiscoveryVectorMeta[]>(FALLBACK_VECTORS);
  const [loading, setLoading] = useState(false);

  const [validatingId, setValidatingId] = useState<string | null>(null);
  const [validationReport, setValidationReport] = useState<{
    entry: MarketplaceGardenEntry;
    turn1: MarketplaceValidationTurn;
    turn2: MarketplaceValidationTurn;
    turn3: MarketplaceValidationTurn;
    inferred_architecture: string;
    inferred_access_barrier: string;
  } | null>(null);

  const [discoveringVector, setDiscoveringVector] = useState<string | null>(null);
  const [ingestName, setIngestName] = useState("");
  const [ingestPhone, setIngestPhone] = useState("");
  const [ingestDomain, setIngestDomain] = useState("");
  const [ingestSector, setIngestSector] = useState("varejo");
  const [ingestArch, setIngestArch] = useState("IA generativa e catálogo");
  const [ingestBarrier, setIngestBarrier] = useState<
    "PUBLIC_OPEN" | "AUTH_GATE_IMMEDIATE"
  >("PUBLIC_OPEN");
  const [ingestVector, setIngestVector] = useState("DS_MARKETING");
  const [ingesting, setIngesting] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Coordinated Anti-Ban Homologation Queue state (pinned to Scout-002 / +55 81 90000-0002)
  const [queueRunning, setQueueRunning] = useState(false);
  const [queueCadence, setQueueCadence] = useState<
    "STEALTH_DRIP" | "MODERATE_CADENCE" | "FAST_SIMULATED"
  >("STEALTH_DRIP");
  const [queueStepping, setQueueStepping] = useState(false);
  const [queueStats, setQueueStats] = useState<{
    processed_today: number;
    promoted_count: number;
    skipped_unresponsive_count: number;
    p2p_cooldowns_run: number;
    daily_cap: number;
    interval_seconds: number;
    current_entry_id: string | null;
    current_company_name: string | null;
    last_run_at: string | null;
    next_run_at: string | null;
    cycle_started_at: string | null;
    cycle_wait_seconds: number | null;
    state_reason: string;
    next_candidate: {
      entry_id: string;
      company_name: string;
      whatsapp_e164: string;
      sector: string;
    } | null;
  }>({
    processed_today: 0,
    promoted_count: 0,
    skipped_unresponsive_count: 0,
    p2p_cooldowns_run: 0,
    daily_cap: 24,
    interval_seconds: 1200,
    current_entry_id: null,
    current_company_name: null,
    last_run_at: null,
    next_run_at: null,
    cycle_started_at: null,
    cycle_wait_seconds: null,
    state_reason: "Ready · Pinned to +55 81 90000-0002 (Scout-002)",
    next_candidate: null,
  });

  // Anti-flicker minimum-hold visual envelope for 3-turn qualifications
  const [activeQual, setActiveQual] = useState<{
    targetName: string;
    entryId: string | null;
    startedAt: number;
    resolved: boolean;
    resultLabel: string | null;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const qualTokenRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      qualTokenRef.current += 1;
    };
  }, []);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count += 1;
    if (sectorFilter !== "ALL") count += 1;
    if (archFilter !== "ALL") count += 1;
    if (barrierFilter !== "ALL") count += 1;
    if (vectorFilter !== "ALL") count += 1;
    return count;
  }, [search, sectorFilter, archFilter, barrierFilter, vectorFilter]);

  const handleResetFilters = useCallback(() => {
    setSearch("");
    setSectorFilter("ALL");
    setArchFilter("ALL");
    setBarrierFilter("ALL");
    setVectorFilter("ALL");
    setPage(1);
  }, []);

  const fetchCatalog = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const statusParam =
        activeTab === "CANDIDATE"
          ? "CANDIDATE"
          : activeTab === "HOMOLOGATED"
            ? "HOMOLOGATED"
            : "ALL";
      const params = new URLSearchParams({
        search,
        status: activeTab === "DISCOVERY" ? "ALL" : statusParam,
        sector: sectorFilter,
        architecture: archFilter,
        access_barrier: barrierFilter,
        discovery_vector: vectorFilter,
        page: String(page),
        page_size: String(pageSize),
      });
      const res = await fetch(`/api/marketplace/gardens?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load marketplace");
      const data = (await res.json()) as MarketplaceListResponse;
      setItems(data.items || []);
      setTotalPages(Math.max(1, data.pagination?.total_pages || 1));
      setTotalItems(data.pagination?.total_items || 0);
      if (data.counts) setCounts(data.counts);
      if (data.facets?.discovery_vectors?.length) {
        setVectorsMeta(data.facets.discovery_vectors);
      }
    } catch {
      // Fallback local filtering when offline
      const q = search.trim().toLowerCase();
      const filtered = FALLBACK_CATALOG.filter((item) => {
        if (
          activeTab === "HOMOLOGATED" ||
          activeTab === "CANDIDATE"
        ) {
          if (item.homologation_status !== activeTab) return false;
        }
        if (
          sectorFilter !== "ALL" &&
          item.sector.toLowerCase() !== sectorFilter.toLowerCase()
        ) {
          return false;
        }
        if (
          archFilter !== "ALL" &&
          !item.bot_architecture.toLowerCase().includes(archFilter.toLowerCase())
        ) {
          return false;
        }
        if (barrierFilter !== "ALL" && item.access_barrier !== barrierFilter) {
          return false;
        }
        if (
          vectorFilter !== "ALL" &&
          item.discovery_vector !== vectorFilter
        ) {
          return false;
        }
        if (
          q &&
          !`${item.company_name} ${item.whatsapp_e164} ${item.domain} ${item.sector} ${item.bot_architecture}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      });
      setTotalItems(filtered.length);
      const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
      setTotalPages(pages);
      const safePage = Math.min(page, pages);
      setItems(filtered.slice((safePage - 1) * pageSize, safePage * pageSize));
    } finally {
      setLoading(false);
    }
  }, [
    open,
    activeTab,
    search,
    sectorFilter,
    archFilter,
    barrierFilter,
    vectorFilter,
    page,
    pageSize,
  ]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  const applyQueueStatusPayload = useCallback((st: Record<string, any>) => {
    setQueueRunning(Boolean(st.running));
    if (st.cadence_mode) {
      setQueueCadence(st.cadence_mode);
    }
    setQueueStats({
      processed_today: Number(st.processed_today || 0),
      promoted_count: Number(st.promoted_count || 0),
      skipped_unresponsive_count: Number(st.skipped_unresponsive_count || 0),
      p2p_cooldowns_run: Number(st.p2p_cooldowns_run || 0),
      daily_cap: Math.max(1, Number(st.daily_cap || 24)),
      interval_seconds: Math.max(1, Number(st.interval_seconds || 1200)),
      current_entry_id: st.current_entry_id ? String(st.current_entry_id) : null,
      current_company_name: st.current_company_name
        ? String(st.current_company_name)
        : null,
      last_run_at: st.last_run_at ? String(st.last_run_at) : null,
      next_run_at: st.next_run_at ? String(st.next_run_at) : null,
      cycle_started_at: st.cycle_started_at ? String(st.cycle_started_at) : null,
      cycle_wait_seconds:
        st.cycle_wait_seconds !== undefined && st.cycle_wait_seconds !== null
          ? Number(st.cycle_wait_seconds)
          : null,
      state_reason: String(
        st.state_reason || "Ready · Pinned to +55 81 90000-0002 (Scout-002)"
      ),
      next_candidate: st.next_candidate || null,
    });
    if (st.counts) {
      setCounts(st.counts);
    }
  }, []);

  const fetchQueueStatus = useCallback(async () => {
    if (!open) return;
    try {
      const res = await fetch("/api/marketplace/homologation-queue/status");
      if (!res.ok) return;
      const data = await res.json();
      applyQueueStatusPayload(data);
    } catch {
      // ignore offline
    }
  }, [open, applyQueueStatusPayload]);

  useEffect(() => {
    if (!open) return;
    void fetchQueueStatus();
    if (!queueRunning) return;
    const timer = window.setInterval(() => {
      void fetchQueueStatus();
      void fetchCatalog();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [open, queueRunning, fetchQueueStatus, fetchCatalog]);

  // Unified 200ms ticker for smooth 0%->100% progress bar & MM:SS countdown
  useEffect(() => {
    if (!open) return;
    if (!queueRunning && !activeQual && !queueStats.current_company_name) return;
    setNowMs(Date.now());
    const ticker = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => window.clearInterval(ticker);
  }, [open, queueRunning, activeQual, queueStats.current_company_name]);

  const sleepCancellable = useCallback((ms: number, token: number) => {
    return new Promise<boolean>((resolve) => {
      const id = window.setTimeout(() => {
        resolve(mountedRef.current && qualTokenRef.current === token);
      }, ms);
      if (!mountedRef.current || qualTokenRef.current !== token) {
        window.clearTimeout(id);
        resolve(false);
      }
    });
  }, []);

  // Scroll grid back to top whenever page, tab, or pageSize changes
  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
  }, [page, activeTab, pageSize]);

  // Keyboard shortcuts: Escape to close, `/` to focus search, and auto-focus search on open
  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const handleCopyE164 = (
    e: React.MouseEvent,
    entryId: string,
    rawE164: string
  ) => {
    e.stopPropagation();
    const clean = `+${String(rawE164 || "").replace(/\D+/g, "")}`;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(clean);
    }
    setCopiedId(entryId);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === entryId ? null : prev));
    }, 1400);
  };

  const handleRunValidation = async (entry: MarketplaceGardenEntry) => {
    const token = ++qualTokenRef.current;
    const startedAt = Date.now();
    setValidatingId(entry.entry_id);
    setActiveQual({
      targetName: entry.company_name,
      entryId: entry.entry_id,
      startedAt,
      resolved: false,
      resultLabel: null,
    });
    setStatusToast(
      `Running 3-Turn WAHA qualification on ${entry.company_name} via ${dedicatedScoutSession} (+55 81 90000-0002)...`
    );
    try {
      const resPromise = fetch(`/api/marketplace/${entry.entry_id}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scout_session: dedicatedScoutSession,
          promote_on_success: true,
        }),
      });
      const [res] = await Promise.all([
        resPromise,
        sleepCancellable(2100, token),
      ]);
      if (!mountedRef.current || qualTokenRef.current !== token) return;
      if (!res.ok) throw new Error("Validation request failed");
      const data = await res.json();
      const run = data.validation_run;
      const updated = data.entry as MarketplaceGardenEntry;
      const promoted = Boolean(data.promoted_to_homologated);
      setActiveQual((prev) =>
        prev
          ? {
              ...prev,
              resolved: true,
              resultLabel: promoted
                ? `100% · ${updated.company_name} Homologated via Scout-002`
                : `100% · ${updated.company_name} Probed (Candidate)`,
            }
          : null
      );
      await sleepCancellable(420, token);
      if (!mountedRef.current || qualTokenRef.current !== token) return;
      setValidationReport({
        entry: updated,
        turn1: run.turn1_account_reception,
        turn2: run.turn2_cognitive_probe,
        turn3: run.turn3_hybrid_barrier,
        inferred_architecture: run.inferred_architecture,
        inferred_access_barrier: run.inferred_access_barrier,
      });
      setStatusToast(
        promoted
          ? `${updated.company_name} validated in 3 turns via +55 81 90000-0002 and promoted to Homologated Gardens.`
          : `${updated.company_name} probed via +55 81 90000-0002 (unresponsive on Turn 1 — kept in Candidates).`
      );
      await fetchCatalog();
      await fetchQueueStatus();
    } catch {
      if (mountedRef.current) {
        setStatusToast("Failed to run 3-Turn WAHA validation.");
      }
    } finally {
      if (mountedRef.current && qualTokenRef.current === token) {
        setValidatingId(null);
        setActiveQual(null);
      }
    }
  };

  const handleStepQueueOnce = async () => {
    const token = ++qualTokenRef.current;
    const startedAt = Date.now();
    const targetCandidateName =
      queueStats.next_candidate?.company_name || "Next Candidate";
    const targetCandidateId = queueStats.next_candidate?.entry_id || null;
    setQueueStepping(true);
    setActiveQual({
      targetName: targetCandidateName,
      entryId: targetCandidateId,
      startedAt,
      resolved: false,
      resultLabel: null,
    });
    setStatusToast(
      "Executing coordinated 3-Turn qualification + P2P cooldown check via +55 81 90000-0002..."
    );
    try {
      const fetchPromise = fetch("/api/marketplace/homologation-queue/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sector: sectorFilter,
          access_barrier: barrierFilter,
          discovery_vector: vectorFilter,
          respect_caps: false,
        }),
      });
      const [res] = await Promise.all([
        fetchPromise,
        sleepCancellable(2100, token),
      ]);
      if (!mountedRef.current || qualTokenRef.current !== token) return;
      if (!res.ok) throw new Error("Step failed");
      const data = await res.json();
      if (data.status) {
        applyQueueStatusPayload(data.status);
      }
      if (data.ok && data.entry && data.validation_run) {
        const run = data.validation_run;
        const updated = data.entry as MarketplaceGardenEntry;
        setActiveQual((prev) =>
          prev
            ? {
                ...prev,
                targetName: updated.company_name,
                resolved: true,
                resultLabel: data.promoted_to_homologated
                  ? `100% · ${updated.company_name} Homologated via +55 81 90000-0002`
                  : `100% · ${updated.company_name} Probed (Kept in Candidates)`,
              }
            : null
        );
        await sleepCancellable(420, token);
        if (!mountedRef.current || qualTokenRef.current !== token) return;
        setValidationReport({
          entry: updated,
          turn1: run.turn1_account_reception,
          turn2: run.turn2_cognitive_probe,
          turn3: run.turn3_hybrid_barrier,
          inferred_architecture: run.inferred_architecture,
          inferred_access_barrier: run.inferred_access_barrier,
        });
        setStatusToast(
          data.promoted_to_homologated
            ? `Homologated ${updated.company_name} (+${updated.whatsapp_e164}) via +55 81 90000-0002.`
            : `Probed ${updated.company_name} via +55 81 90000-0002 — kept in Candidates.`
        );
      } else if (data.reason) {
        setStatusToast(String(data.reason));
      }
      await fetchCatalog();
    } catch {
      if (mountedRef.current) {
        setStatusToast("Failed to execute gradual homologation step.");
      }
    } finally {
      if (mountedRef.current && qualTokenRef.current === token) {
        setQueueStepping(false);
        setActiveQual(null);
      }
    }
  };

  const handleToggleGradualQueue = async () => {
    try {
      if (queueRunning) {
        qualTokenRef.current += 1;
        setActiveQual(null);
        const res = await fetch("/api/marketplace/homologation-queue/stop", {
          method: "POST",
        });
        if (res.ok) {
          const st = await res.json();
          applyQueueStatusPayload(st);
          setStatusToast(
            "Gradual homologation queue paused (+55 81 90000-0002 on standby)."
          );
        }
      } else {
        const token = ++qualTokenRef.current;
        const firstTarget =
          queueStats.next_candidate?.company_name || "First Candidate";
        const firstId = queueStats.next_candidate?.entry_id || null;
        setActiveQual({
          targetName: firstTarget,
          entryId: firstId,
          startedAt: Date.now(),
          resolved: false,
          resultLabel: null,
        });
        const res = await fetch("/api/marketplace/homologation-queue/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cadence_mode: queueCadence,
            sector: sectorFilter,
            access_barrier: barrierFilter,
            discovery_vector: vectorFilter,
          }),
        });
        if (res.ok) {
          const st = await res.json();
          applyQueueStatusPayload(st);
          setStatusToast(
            "Started gradual anti-ban homologation queue pinned to +55 81 90000-0002 (Scout-002)."
          );
          const okHold = await sleepCancellable(2100, token);
          if (!okHold) return;
          await fetchQueueStatus();
          await fetchCatalog();
          setActiveQual((prev) =>
            prev
              ? {
                  ...prev,
                  resolved: true,
                  resultLabel: `100% · ${firstTarget} Validated -> Entering Anti-Ban Cooldown`,
                }
              : null
          );
          const okDone = await sleepCancellable(450, token);
          if (okDone) {
            setActiveQual(null);
          }
        } else {
          setActiveQual(null);
        }
      }
    } catch {
      setActiveQual(null);
      setStatusToast("Failed to toggle gradual homologation queue.");
    }
  };

  const handleRunDiscoveryVector = async (vectorCode?: string) => {
    setDiscoveringVector(vectorCode || "ALL");
    try {
      const res = await fetch("/api/marketplace/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vectors: vectorCode ? [vectorCode] : undefined,
          limit_per_vector: 2,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStatusToast(
          `Discovery scan cataloged ${data.discovered_count} targets across ${data.vectors_scanned?.length || 1} vector.`
        );
        setActiveTab("CANDIDATE");
        setPage(1);
        await fetchCatalog();
      }
    } finally {
      setDiscoveringVector(null);
    }
  };

  const handleIngestTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestName.trim() || !ingestPhone.trim()) return;
    setIngesting(true);
    try {
      const res = await fetch("/api/marketplace/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_name: ingestName.trim(),
          whatsapp_e164: ingestPhone.trim(),
          domain: ingestDomain.trim() || "whatsapp.com",
          sector: ingestSector,
          bot_architecture: ingestArch.trim() || "IA generativa e catálogo",
          access_barrier: ingestBarrier,
          discovery_vector: ingestVector,
          homologation_status: "CANDIDATE",
        }),
      });
      if (res.ok) {
        const created = (await res.json()) as MarketplaceGardenEntry;
        setIngestName("");
        setIngestPhone("");
        setIngestDomain("");
        setStatusToast(
          `Added ${created.company_name} (+${created.whatsapp_e164}) to Candidate Gardens.`
        );
        setActiveTab("CANDIDATE");
        setPage(1);
        await fetchCatalog();
      }
    } finally {
      setIngesting(false);
    }
  };

  const rangeStart = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(totalItems, (page - 1) * pageSize + items.length);
  const pageNumbers = useMemo(
    () => buildPaginationRange(page, totalPages),
    [page, totalPages]
  );

  // Unified HUD Progress & Countdown Calculator (0% -> 100% + MMm SSs countdown)
  const hudProgress = useMemo(() => {
    const formatMmSs = (sec: number) => {
      const clamped = Math.max(0, Math.ceil(sec));
      const m = Math.floor(clamped / 60);
      const s = clamped % 60;
      return `${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
    };

    // Priority 1: Active 3-Turn Qualification (with 2.1s minimum visual hold & 88% asymptotic cap)
    if (activeQual || queueStats.current_company_name) {
      const targetName =
        activeQual?.targetName ||
        queueStats.current_company_name ||
        queueStats.next_candidate?.company_name ||
        "Candidate";
      const elapsed = activeQual
        ? Math.max(0, nowMs - activeQual.startedAt)
        : 1100;
      const isComplete = Boolean(activeQual?.resolved && elapsed >= 2050);
      const pct = isComplete
        ? 100
        : Math.min(88, Math.max(8, Math.round(8 + (elapsed / 2050) * 80)));

      let turnStep = 1;
      let phaseText = `Turn 1/3 · Reception Handshake (${targetName})`;
      if (isComplete) {
        turnStep = 3;
        phaseText =
          activeQual?.resultLabel ||
          `100% · Verified ${targetName} via Scout-002`;
      } else if (pct >= 66) {
        turnStep = 3;
        phaseText = `Turn 3/3 · Access Barrier Check (${targetName})`;
      } else if (pct >= 36) {
        turnStep = 2;
        phaseText = `Turn 2/3 · Cognitive Probe (${targetName})`;
      }

      const remSec = isComplete ? 0 : Math.max(0.2, (2100 - elapsed) / 1000);
      return {
        mode: "QUALIFYING" as const,
        pct,
        turnStep,
        badgeLabel: isComplete ? "VERIFIED 3/3" : `QUALIFYING TURN ${turnStep}/3`,
        badgeColor: isComplete ? "#10b981" : "#f59e0b",
        barColor: isComplete
          ? "linear-gradient(90deg, #10b981 0%, #34d399 100%)"
          : "linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)",
        phaseText,
        countdownText: isComplete ? "00m 00s" : `${remSec.toFixed(1)}s`,
        subText: `${queueStats.promoted_count} promoted · ${queueStats.p2p_cooldowns_run} P2P cooldowns · Daily ${queueStats.processed_today}/${queueStats.daily_cap}`,
      };
    }

    // Priority 2: Gradual Queue Active -> Drip Cooldown Countdown (0% -> 100% + MMm SSs)
    if (queueRunning) {
      const startMs = Date.parse(
        queueStats.cycle_started_at || queueStats.last_run_at || ""
      );
      const endMs = Date.parse(queueStats.next_run_at || "");
      const remainingSec = Number.isFinite(endMs)
        ? Math.max(0, (endMs - nowMs) / 1000)
        : 0;
      const derivedTotalSec =
        Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
          ? (endMs - startMs) / 1000
          : Number(
              queueStats.cycle_wait_seconds ||
                queueStats.interval_seconds ||
                1200
            );
      const totalWindowSec = Math.max(derivedTotalSec, remainingSec, 1);
      const pct = Math.min(
        100,
        Math.max(
          2,
          Math.round(((totalWindowSec - remainingSec) / totalWindowSec) * 100)
        )
      );
      const nextName =
        queueStats.next_candidate?.company_name || "Scanning next target";
      const nextPhone = queueStats.next_candidate?.whatsapp_e164
        ? ` (${formatE164Display(queueStats.next_candidate.whatsapp_e164)})`
        : "";

      return {
        mode: "COUNTDOWN" as const,
        pct,
        turnStep: 0,
        badgeLabel: remainingSec <= 1 ? "DISPATCHING" : "ANTI-BAN DRIP",
        badgeColor: "#10b981",
        barColor: "linear-gradient(90deg, #f59e0b 0%, #10b981 100%)",
        phaseText:
          remainingSec <= 1
            ? `Dispatching 3-Turn probe to ${nextName}${nextPhone}...`
            : `Next: ${nextName}${nextPhone}`,
        countdownText: formatMmSs(remainingSec),
        subText: `${queueStats.promoted_count} promoted · ${queueStats.p2p_cooldowns_run} P2P cooldowns · Daily ${queueStats.processed_today}/${queueStats.daily_cap}`,
      };
    }

    // Priority 3: Standby / Paused -> Show Overall Catalog Homologation Progress
    const catalogPct = Math.min(
      100,
      Math.max(
        1,
        Math.round((counts.homologated / Math.max(1, counts.total)) * 100)
      )
    );
    const nextName = queueStats.next_candidate?.company_name
      ? `Next in line: ${queueStats.next_candidate.company_name}`
      : "Queue standby";

    return {
      mode: "STANDBY" as const,
      pct: catalogPct,
      turnStep: 0,
      badgeLabel: "STANDBY",
      badgeColor: "#64748b",
      barColor: "linear-gradient(90deg, #fbbf24 0%, #d97706 100%)",
      phaseText: `${counts.homologated}/${counts.total} gardens homologated · ${nextName}`,
      countdownText: "Paused",
      subText: `${queueStats.promoted_count} promoted today · ${queueStats.p2p_cooldowns_run} P2P cooldowns · Cap ${queueStats.processed_today}/${queueStats.daily_cap}`,
    };
  }, [activeQual, queueRunning, queueStats, nowMs, counts]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gardens Marketplace"
      className="hf-mkt-backdrop"
      onClick={onClose}
    >
      <div className="hf-mkt-modal" onClick={(e) => e.stopPropagation()}>
        {/* Minimalist Header: Title + Subtitle on Left, Clean X Icon on Right */}
        <header className="hf-mkt-header">
          <div className="hf-mkt-header-titles">
            <h2 className="hf-mkt-title">Gardens Marketplace</h2>
            <p className="hf-mkt-subtitle">
              Corporate WhatsApp targets cataloged for outside-in discovery and 3-turn WAHA qualification
            </p>
          </div>
          <button
            type="button"
            className="hf-settings-close-btn"
            aria-label="Close Gardens Marketplace"
            title="Close (Esc)"
            onClick={onClose}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path
                d="M3 3L11 11M11 3L3 11"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        {/* Unified Toolbar: Mode Switcher + View Mode Toggle + HyperFrames Paper Filter Row */}
        <div className="hf-mkt-toolbar">
          <div className="hf-mkt-toolbar-top">
            {/* Segmented Mode Tabs */}
            <div className="hf-segmented-switch" role="tablist" aria-label="Catalog view mode">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "HOMOLOGATED"}
                className={`hf-segmented-opt ${activeTab === "HOMOLOGATED" ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab("HOMOLOGATED");
                  setPage(1);
                }}
              >
                Homologated
                <span className="hf-mkt-tab-count">{counts.homologated}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "CANDIDATE"}
                className={`hf-segmented-opt ${activeTab === "CANDIDATE" ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab("CANDIDATE");
                  setPage(1);
                }}
              >
                Candidates
                <span className="hf-mkt-tab-count">{counts.candidate}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "ALL"}
                className={`hf-segmented-opt ${activeTab === "ALL" ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab("ALL");
                  setPage(1);
                }}
              >
                All Targets
                <span className="hf-mkt-tab-count">{counts.total}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "DISCOVERY"}
                className={`hf-segmented-opt ${activeTab === "DISCOVERY" ? "is-active" : ""}`}
                onClick={() => setActiveTab("DISCOVERY")}
              >
                Discovery Vectors
                <span className="hf-mkt-tab-count">{vectorsMeta.length || 7}</span>
              </button>
            </div>

            {/* Right Controls: Grid vs List Layout Toggle */}
            {activeTab !== "DISCOVERY" && (
              <div className="hf-mkt-toolbar-right">
                <div className="hf-segmented-switch" aria-label="Layout density">
                  <button
                    type="button"
                    className={`hf-segmented-opt ${viewMode === "grid" ? "is-active" : ""}`}
                    onClick={() => setViewMode("grid")}
                    title="4-Column Card Grid"
                  >
                    Grid
                  </button>
                  <button
                    type="button"
                    className={`hf-segmented-opt ${viewMode === "list" ? "is-active" : ""}`}
                    onClick={() => setViewMode("list")}
                    title="Compact Table List"
                  >
                    List
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Filter Row (visible on catalog tabs) */}
          {activeTab !== "DISCOVERY" && (
            <div className="hf-mkt-filter-row">
              <div className="hf-mkt-search-wrap">
                <span className="hf-mkt-search-icon" aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                    <circle
                      cx="7"
                      cy="7"
                      r="5.2"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M11 11L14.2 14.2"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <input
                  ref={searchInputRef}
                  type="text"
                  className="hf-mkt-search-input"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search company, E.164, domain or architecture... (/)"
                  aria-label="Search marketplace targets"
                />
                {search && (
                  <button
                    type="button"
                    className="hf-mkt-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearch("");
                      setPage(1);
                      searchInputRef.current?.focus();
                    }}
                  >
                    ×
                  </button>
                )}
              </div>

              <div className="hf-mkt-select-wrap">
                <select
                  className={`hf-mkt-select ${sectorFilter !== "ALL" ? "is-filtered" : ""}`}
                  value={sectorFilter}
                  aria-label="Filter by sector"
                  onChange={(e) => {
                    setSectorFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="ALL">All Sectors</option>
                  <option value="varejo">Varejo</option>
                  <option value="financeiro">Financeiro</option>
                  <option value="telecom">Telecom</option>
                  <option value="cosméticos">Cosméticos</option>
                  <option value="moda">Moda</option>
                  <option value="farmácia">Farmácia</option>
                  <option value="supermercado">Supermercado</option>
                  <option value="aviação">Aviação</option>
                </select>
                <SelectChevron />
              </div>

              <div className="hf-mkt-select-wrap">
                <select
                  className={`hf-mkt-select ${archFilter !== "ALL" ? "is-filtered" : ""}`}
                  value={archFilter}
                  aria-label="Filter by bot architecture"
                  onChange={(e) => {
                    setArchFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  {ARCHITECTURE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <SelectChevron />
              </div>

              <div className="hf-mkt-select-wrap">
                <select
                  className={`hf-mkt-select ${barrierFilter !== "ALL" ? "is-filtered" : ""}`}
                  value={barrierFilter}
                  aria-label="Filter by access mode"
                  onChange={(e) => {
                    setBarrierFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="ALL">All Access Modes</option>
                  <option value="PUBLIC_OPEN">Open Flow · Public</option>
                  <option value="AUTH_GATE_IMMEDIATE">Auth Gate · CPF/Locator</option>
                </select>
                <SelectChevron />
              </div>

              <div className="hf-mkt-select-wrap">
                <select
                  className={`hf-mkt-select ${vectorFilter !== "ALL" ? "is-filtered" : ""}`}
                  value={vectorFilter}
                  aria-label="Filter by discovery vector"
                  onChange={(e) => {
                    setVectorFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="ALL">All Vectors</option>
                  <option value="INITIAL_REPOSITORY">Initial Repository</option>
                  {vectorsMeta.map((v) => (
                    <option key={v.code} value={v.code}>
                      {v.title}
                    </option>
                  ))}
                </select>
                <SelectChevron />
              </div>

              <button
                type="button"
                className="hf-mkt-reset-btn"
                disabled={activeFilterCount === 0}
                onClick={handleResetFilters}
                style={{
                  opacity: activeFilterCount > 0 ? 1 : 0.45,
                  cursor: activeFilterCount > 0 ? "pointer" : "default",
                }}
              >
                Reset{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </button>
            </div>
          )}

          {/* Coordinated Anti-Ban Homologation Bar (Pinned to +55 81 90000-0002 · Blocks +55 11 90000-0001) */}
          {activeTab !== "DISCOVERY" && (
            <div
              className="hf-mkt-homologation-bar"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                padding: "9px 12px",
                borderRadius: 10,
                background: "var(--paper2)",
                border: "1px solid var(--line)",
                fontSize: 11.5,
              }}
            >
              {/* Top Row: Dedicated Line + Personal Protection + Controls */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontWeight: 700,
                      color: "var(--ink)",
                      fontFamily: "var(--font-mono)",
                      fontSize: 11,
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background:
                          hudProgress.mode === "QUALIFYING"
                            ? "#f59e0b"
                            : queueRunning
                              ? "#10b981"
                              : "var(--ink)",
                      }}
                    />
                    Dedicated Line: Scout-002 · +55 81 90000-0002
                  </span>
                  <span
                    className="hf-mkt-tag"
                    title="Personal number +55 11 90000-0001 (Scout-001) is strictly blocked from Marketplace homologation"
                  >
                    Personal +55 11 90000-0001 Protected
                  </span>
                  <span style={{ color: "var(--ink3)", fontSize: 11 }}>
                    {hudProgress.subText}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div className="hf-mkt-select-wrap">
                    <select
                      className="hf-mkt-select"
                      value={queueCadence}
                      aria-label="Homologation cadence mode"
                      onChange={(e) =>
                        setQueueCadence(
                          e.target.value as
                            | "STEALTH_DRIP"
                            | "MODERATE_CADENCE"
                            | "FAST_SIMULATED"
                        )
                      }
                    >
                      <option value="STEALTH_DRIP">
                        Stealth Drip · 20m + P2P Cooldown
                      </option>
                      <option value="MODERATE_CADENCE">
                        Moderate · 5m + P2P Cooldown
                      </option>
                      <option value="FAST_SIMULATED">
                        Fast Qualification · 8s Drip
                      </option>
                    </select>
                    <SelectChevron />
                  </div>

                  <button
                    type="button"
                    className="hf-btn hf-btn-secondary"
                    style={{ padding: "5px 10px", fontSize: 11.5 }}
                    disabled={queueStepping || counts.candidate === 0}
                    onClick={() => void handleStepQueueOnce()}
                  >
                    {queueStepping
                      ? `Qualifying (${hudProgress.pct}%)...`
                      : "Homologate Next (+1)"}
                  </button>

                  <button
                    type="button"
                    className={`hf-btn ${queueRunning ? "hf-btn-secondary" : "hf-btn-primary"}`}
                    style={{ padding: "5px 11px", fontSize: 11.5 }}
                    disabled={counts.candidate === 0 && !queueRunning}
                    onClick={() => void handleToggleGradualQueue()}
                  >
                    {queueRunning ? "Pause Gradual Queue" : "Start Gradual Queue"}
                  </button>
                </div>
              </div>

              {/* Bottom Row: Gradual 0% -> 100% Progress Track + Live Countdown (MMm SSs) */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  paddingTop: 6,
                  borderTop: "1px dashed var(--line)",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "2px 7px",
                    borderRadius: 5,
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: "0.04em",
                    fontFamily: "var(--font-mono)",
                    background:
                      hudProgress.mode === "QUALIFYING"
                        ? "rgba(245, 158, 11, 0.16)"
                        : hudProgress.mode === "COUNTDOWN"
                          ? "rgba(16, 185, 129, 0.14)"
                          : "var(--raised)",
                    color:
                      hudProgress.mode === "QUALIFYING"
                        ? "#b45309"
                        : hudProgress.mode === "COUNTDOWN"
                          ? "#047857"
                          : "var(--ink2)",
                    border: "1px solid var(--line)",
                    flexShrink: 0,
                  }}
                >
                  {hudProgress.badgeLabel}
                </span>

                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--ink)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    maxWidth: 320,
                    flexShrink: 0,
                  }}
                  title={hudProgress.phaseText}
                >
                  {hudProgress.phaseText}
                </span>

                {/* 0% -> 100% Segmented Progress Bar Track */}
                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={hudProgress.pct}
                  aria-label="Homologation progress"
                  style={{
                    position: "relative",
                    flex: 1,
                    minWidth: 120,
                    height: 8,
                    borderRadius: 999,
                    background: "rgba(15, 23, 42, 0.10)",
                    border: "1px solid rgba(15, 23, 42, 0.14)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${hudProgress.pct}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: hudProgress.barColor,
                      transition: "width 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  />
                  {/* 3-Turn / Quartile Notch Ticks (33%, 66%) */}
                  <span
                    style={{
                      position: "absolute",
                      left: "33.3%",
                      top: 0,
                      bottom: 0,
                      width: 1,
                      background: "rgba(255, 255, 255, 0.55)",
                      pointerEvents: "none",
                    }}
                  />
                  <span
                    style={{
                      position: "absolute",
                      left: "66.6%",
                      top: 0,
                      bottom: 0,
                      width: 1,
                      background: "rgba(255, 255, 255, 0.55)",
                      pointerEvents: "none",
                    }}
                  />
                </div>

                {/* Live Tabular Percentage + Countdown Readout */}
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    color: "var(--ink)",
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      minWidth: 34,
                      textAlign: "right",
                      color:
                        hudProgress.mode === "QUALIFYING"
                          ? "#b45309"
                          : hudProgress.mode === "COUNTDOWN"
                            ? "#047857"
                            : "var(--ink)",
                    }}
                  >
                    {hudProgress.pct}%
                  </span>
                  <span style={{ color: "var(--ink3)" }}>·</span>
                  <span
                    style={{
                      padding: "2px 6px",
                      borderRadius: 5,
                      background: "var(--card)",
                      border: "1px solid var(--line)",
                      minWidth: 64,
                      textAlign: "center",
                    }}
                    title="Countdown to next gradual validation step"
                  >
                    {hudProgress.countdownText}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Status Toast Banner */}
        {statusToast && (
          <div className="hf-mkt-toast">
            <span>{statusToast}</span>
            <button
              type="button"
              className="hf-btn hf-btn-secondary"
              style={{ padding: "3px 8px", fontSize: 11 }}
              onClick={() => setStatusToast(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab !== "DISCOVERY" ? (
          <>
            {/* 3-Turn WAHA Qualification Inspector Drawer */}
            {validationReport && (
              <div className="hf-mkt-probe-drawer">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--ink)",
                      }}
                    >
                      3-Turn WAHA Validation Complete · {validationReport.entry.company_name}
                    </span>
                    <span className="hf-mkt-tag">
                      {validationReport.inferred_architecture}
                    </span>
                    <span className="hf-mkt-tag">
                      {validationReport.inferred_access_barrier === "PUBLIC_OPEN"
                        ? "Open Flow"
                        : "Auth Gate"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="hf-btn hf-btn-secondary"
                    style={{ padding: "3px 8px", fontSize: 11 }}
                    onClick={() => setValidationReport(null)}
                  >
                    Hide Report
                  </button>
                </div>
                <div className="hf-mkt-probe-turns">
                  {[
                    {
                      title: "Turn 1 · Reception",
                      turn: validationReport.turn1,
                    },
                    {
                      title: "Turn 2 · Cognitive Probe",
                      turn: validationReport.turn2,
                    },
                    {
                      title: "Turn 3 · Access Barrier",
                      turn: validationReport.turn3,
                    },
                  ].map((step) => (
                    <div
                      key={step.title}
                      style={{
                        padding: "7px 9px",
                        borderRadius: 8,
                        background: "var(--paper)",
                        border: "1px solid var(--line)",
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 700,
                          color: "var(--ink)",
                          marginBottom: 3,
                        }}
                      >
                        {step.title} · {step.turn.latency_ms}ms
                      </div>
                      <div style={{ color: "var(--ink2)", lineHeight: 1.35 }}>
                        {String(step.turn.reply || "").slice(0, 115)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Scrollable High-Density Catalog Area (16 to 20 cards per screen) */}
            <div ref={scrollAreaRef} className="hf-mkt-scroll-area">
              {loading && items.length === 0 ? (
                <div
                  style={{
                    padding: 48,
                    textAlign: "center",
                    color: "var(--ink3)",
                    fontSize: 13,
                  }}
                >
                  Loading Marketplace catalog...
                </div>
              ) : items.length === 0 ? (
                <div
                  style={{
                    padding: 48,
                    textAlign: "center",
                    color: "var(--ink2)",
                    fontSize: 13,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <div>No corporate WhatsApp targets matched your active filters.</div>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      className="hf-btn hf-btn-secondary"
                      onClick={handleResetFilters}
                    >
                      Reset all filters
                    </button>
                  )}
                </div>
              ) : viewMode === "grid" ? (
                <div className="hf-mkt-grid">
                  {items.map((item) => {
                    const secMeta = SECTOR_LABELS[item.sector.toLowerCase()] || {
                      label: item.sector,
                    };
                    const isOpenFlow = item.access_barrier === "PUBLIC_OPEN";
                    const isSelected =
                      Boolean(selectedE164) &&
                      selectedE164!.replace(/\D+/g, "") === item.whatsapp_e164;

                    return (
                      <div
                        key={item.entry_id}
                        className={`hf-mkt-card ${isSelected ? "is-selected" : ""}`}
                        style={{ position: "relative", overflow: "hidden" }}
                      >
                        {validatingId === item.entry_id && (
                          <div
                            aria-hidden="true"
                            style={{
                              position: "absolute",
                              left: 0,
                              right: 0,
                              bottom: 0,
                              height: 3,
                              background: "rgba(24, 24, 27, 0.08)",
                              pointerEvents: "none",
                            }}
                          >
                            <div
                              style={{
                                height: "100%",
                                width: `${hudProgress.pct}%`,
                                background: hudProgress.barColor,
                                transition: "width 180ms ease-out",
                              }}
                            />
                          </div>
                        )}
                        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                          {/* Row 1: Colored Company Logo + Name/Domain + Neutral Sector Tag */}
                          <div className="hf-mkt-card-head">
                            <BrandLogoAvatar
                              companyName={item.company_name}
                              domain={item.domain}
                              logoUrl={item.logo_url}
                              size={36}
                            />
                            <div className="hf-mkt-card-title-wrap">
                              <div className="hf-mkt-card-name-row">
                                <span
                                  className="hf-mkt-card-name"
                                  title={item.company_name}
                                >
                                  {item.company_name}
                                </span>
                              </div>
                              <div className="hf-mkt-card-domain" title={item.domain}>
                                {item.domain}
                              </div>
                            </div>
                            <span className="hf-mkt-tag">{secMeta.label}</span>
                          </div>

                          {/* Row 2: Formatted E.164 Number (Click to Copy) + Monochrome Access Indicator */}
                          <div className="hf-mkt-card-meta-bar">
                            <button
                              type="button"
                              className="hf-mkt-phone-btn"
                              title="Click to copy E.164 number"
                              onClick={(e) =>
                                handleCopyE164(e, item.entry_id, item.whatsapp_e164)
                              }
                            >
                              <span>
                                {copiedId === item.entry_id
                                  ? "Copied E.164"
                                  : formatE164Display(item.whatsapp_e164)}
                              </span>
                            </button>
                            <span
                              className="hf-mkt-flow-pill"
                              title={
                                isOpenFlow
                                  ? "Open Public Conversational Flow"
                                  : "Requires CPF / Order Locator at Entry"
                              }
                            >
                              <span
                                className={`hf-mkt-flow-dot ${
                                  isOpenFlow ? "is-open" : "is-barrier"
                                }`}
                              />
                              {isOpenFlow ? "Open Flow" : "Auth Gate"}
                            </span>
                          </div>

                          {/* Row 3: Compact Architecture + Homologation Status */}
                          <div className="hf-mkt-arch-row">
                            <span
                              className="hf-mkt-arch-label"
                              title={item.bot_architecture}
                            >
                              {item.bot_architecture}
                            </span>
                            <span className="hf-mkt-status-micro">
                              {item.homologation_status === "HOMOLOGATED"
                                ? "Homologated"
                                : "Candidate"}
                            </span>
                          </div>
                        </div>

                        {/* Row 4: Calm Neutral Actions (Dark Ink on Hover) */}
                        <div className="hf-mkt-card-actions">
                          <button
                            type="button"
                            className="hf-mkt-select-btn"
                            onClick={() => {
                              onSelectCompany(item);
                              onClose();
                            }}
                          >
                            {isSelected ? "Selected Target" : "Select Target"}
                          </button>
                          <button
                            type="button"
                            className="hf-mkt-probe-btn"
                            disabled={validatingId === item.entry_id}
                            onClick={() => void handleRunValidation(item)}
                            title="Run 3-Turn Functional Qualification via WAHA"
                          >
                            {validatingId === item.entry_id
                              ? `Turn ${hudProgress.turnStep || 1}/3 · ${hudProgress.pct}%`
                              : "3-Turn Probe"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Compact Table List View */
                <div className="hf-mkt-list">
                  {items.map((item) => {
                    const secMeta = SECTOR_LABELS[item.sector.toLowerCase()] || {
                      label: item.sector,
                    };
                    const isOpenFlow = item.access_barrier === "PUBLIC_OPEN";
                    const isSelected =
                      Boolean(selectedE164) &&
                      selectedE164!.replace(/\D+/g, "") === item.whatsapp_e164;

                    return (
                      <div
                        key={item.entry_id}
                        className={`hf-mkt-list-row ${isSelected ? "is-selected" : ""}`}
                      >
                        <div className="hf-mkt-card-head">
                          <BrandLogoAvatar
                            companyName={item.company_name}
                            domain={item.domain}
                            logoUrl={item.logo_url}
                            size={30}
                          />
                          <div className="hf-mkt-card-title-wrap">
                            <div className="hf-mkt-card-name">{item.company_name}</div>
                            <div className="hf-mkt-card-domain">{item.domain}</div>
                          </div>
                        </div>

                        <div>
                          <span className="hf-mkt-tag">{secMeta.label}</span>
                        </div>

                        <button
                          type="button"
                          className="hf-mkt-phone-btn"
                          title="Click to copy E.164 number"
                          onClick={(e) =>
                            handleCopyE164(e, item.entry_id, item.whatsapp_e164)
                          }
                        >
                          {copiedId === item.entry_id
                            ? "Copied E.164"
                            : formatE164Display(item.whatsapp_e164)}
                        </button>

                        <div
                          className="hf-mkt-arch-label"
                          style={{ fontSize: 11.5 }}
                          title={item.bot_architecture}
                        >
                          {item.bot_architecture}
                        </div>

                        <div>
                          <span className="hf-mkt-flow-pill">
                            <span
                              className={`hf-mkt-flow-dot ${
                                isOpenFlow ? "is-open" : "is-barrier"
                              }`}
                            />
                            {isOpenFlow ? "Open Flow" : "Auth Gate"}
                          </span>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            className="hf-mkt-select-btn"
                            style={{ flex: "none", padding: "0 12px" }}
                            onClick={() => {
                              onSelectCompany(item);
                              onClose();
                            }}
                          >
                            {isSelected ? "Selected" : "Select Target"}
                          </button>
                          <button
                            type="button"
                            className="hf-mkt-probe-btn"
                            disabled={validatingId === item.entry_id}
                            onClick={() => void handleRunValidation(item)}
                          >
                            {validatingId === item.entry_id
                              ? `T${hudProgress.turnStep || 1}/3 · ${hudProgress.pct}%`
                              : "3-Turn"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Market-Standard Pagination Footer */}
            <footer className="hf-mkt-footer">
              <div className="hf-mkt-footer-left">
                <span>
                  Showing{" "}
                  <strong>
                    {rangeStart}–{rangeEnd}
                  </strong>{" "}
                  of <strong>{totalItems}</strong> targets
                </span>
                <span style={{ color: "var(--ink3)" }}>·</span>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    color: "var(--ink3)",
                  }}
                >
                  {counts.public_open} Open Flow · {counts.auth_gate_immediate} Auth Gate
                </span>
              </div>

              <div className="hf-mkt-footer-right">
                {/* Page Size Selector */}
                <div
                  className="hf-mkt-select-wrap"
                  style={{ width: 112 }}
                >
                  <select
                    className="hf-mkt-select"
                    style={{ height: 28, fontSize: 11.5, paddingLeft: 9 }}
                    value={pageSize}
                    aria-label="Targets per page"
                    onChange={(e) => {
                      setPageSize(Number(e.target.value) as 16 | 20 | 40);
                      setPage(1);
                    }}
                  >
                    <option value={16}>16 / page</option>
                    <option value={20}>20 / page</option>
                    <option value={40}>40 / page</option>
                  </select>
                  <SelectChevron />
                </div>

                {/* Numbered Pagination Controls */}
                <nav className="hf-mkt-pages" aria-label="Marketplace pagination">
                  <button
                    type="button"
                    className="hf-mkt-page-btn"
                    disabled={page <= 1}
                    aria-label="Previous page"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    ‹
                  </button>
                  {pageNumbers.map((entry) =>
                    typeof entry === "number" ? (
                      <button
                        key={entry}
                        type="button"
                        className={`hf-mkt-page-btn ${page === entry ? "is-active" : ""}`}
                        aria-current={page === entry ? "page" : undefined}
                        onClick={() => setPage(entry)}
                      >
                        {entry}
                      </button>
                    ) : (
                      <span key={entry} className="hf-mkt-page-ellipsis">
                        …
                      </span>
                    )
                  )}
                  <button
                    type="button"
                    className="hf-mkt-page-btn"
                    disabled={page >= totalPages}
                    aria-label="Next page"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    ›
                  </button>
                </nav>
              </div>
            </footer>
          </>
        ) : (
          /* Tab 4: 7-Vector Hybrid Discovery & Outside-In Ingestion */
          <div className="hf-mkt-scroll-area hf-mkt-discovery-grid">
            {/* 7 Discovery Vectors Panel */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  <div
                    style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}
                  >
                    7 Active Collection Vectors
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink3)" }}>
                    Continuous discovery of corporate WhatsApp assistants for 3-turn WAHA qualification.
                  </div>
                </div>
                <button
                  type="button"
                  className="hf-btn hf-btn-primary"
                  disabled={discoveringVector !== null}
                  onClick={() => void handleRunDiscoveryVector()}
                  style={{ padding: "7px 12px", fontSize: 11.5 }}
                >
                  {discoveringVector === "ALL"
                    ? "Scanning All 7 Vectors..."
                    : "Scan All 7 Vectors"}
                </button>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr",
                  gap: 8,
                }}
              >
                {vectorsMeta.map((vec, idx) => (
                  <div
                    key={vec.code}
                    style={{
                      background: "var(--card)",
                      border: "1px solid var(--line)",
                      borderRadius: 12,
                      padding: "10px 14px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span className="hf-mkt-tag">
                          V{idx + 1} · {vec.code}
                        </span>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          {vec.title}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: "var(--ink2)",
                          marginTop: 3,
                        }}
                      >
                        {vec.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="hf-mkt-probe-btn"
                      disabled={discoveringVector !== null}
                      onClick={() => void handleRunDiscoveryVector(vec.code)}
                      style={{ flexShrink: 0 }}
                    >
                      {discoveringVector === vec.code ? "Scanning..." : "Scan Vector"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Administrative Target Ingestion Form */}
            <form
              onSubmit={handleIngestTarget}
              style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                  External Target Ingestion
                </div>
                <div style={{ fontSize: 11.5, color: "var(--ink3)", marginTop: 2 }}>
                  Register a newly discovered corporate WhatsApp bot into Candidate Gardens for 3-turn WAHA qualification.
                </div>
              </div>

              <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                Company Name
                <input
                  type="text"
                  className="hf-settings-input"
                  value={ingestName}
                  onChange={(e) => setIngestName(e.target.value)}
                  placeholder="Ex: Raia Drogasil Digital"
                  required
                />
              </label>

              <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                WhatsApp E.164 Number
                <input
                  type="text"
                  className="hf-settings-input"
                  value={ingestPhone}
                  onChange={(e) => setIngestPhone(e.target.value)}
                  placeholder="5511999999999"
                  required
                  style={{ fontFamily: "var(--font-mono)" }}
                />
              </label>

              <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                Corporate Web Domain
                <input
                  type="text"
                  className="hf-settings-input"
                  value={ingestDomain}
                  onChange={(e) => setIngestDomain(e.target.value)}
                  placeholder="drogaraia.com.br"
                  style={{ fontFamily: "var(--font-mono)" }}
                />
              </label>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 8,
                }}
              >
                <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                  Sector
                  <div className="hf-mkt-select-wrap">
                    <select
                      className="hf-mkt-select"
                      value={ingestSector}
                      onChange={(e) => setIngestSector(e.target.value)}
                    >
                      <option value="varejo">Varejo</option>
                      <option value="financeiro">Financeiro</option>
                      <option value="telecom">Telecom</option>
                      <option value="cosméticos">Cosméticos</option>
                      <option value="moda">Moda</option>
                      <option value="farmácia">Farmácia</option>
                      <option value="supermercado">Supermercado</option>
                      <option value="aviação">Aviação</option>
                    </select>
                    <SelectChevron />
                  </div>
                </label>

                <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                  Access Barrier
                  <div className="hf-mkt-select-wrap">
                    <select
                      className="hf-mkt-select"
                      value={ingestBarrier}
                      onChange={(e) =>
                        setIngestBarrier(
                          e.target.value as "PUBLIC_OPEN" | "AUTH_GATE_IMMEDIATE"
                        )
                      }
                    >
                      <option value="PUBLIC_OPEN">Open Flow</option>
                      <option value="AUTH_GATE_IMMEDIATE">Auth Gate</option>
                    </select>
                    <SelectChevron />
                  </div>
                </label>
              </div>

              <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                Bot Architecture
                <input
                  type="text"
                  className="hf-settings-input"
                  value={ingestArch}
                  onChange={(e) => setIngestArch(e.target.value)}
                  placeholder="IA generativa e catálogo"
                />
              </label>

              <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                Discovery Vector
                <div className="hf-mkt-select-wrap">
                  <select
                    className="hf-mkt-select"
                    value={ingestVector}
                    onChange={(e) => setIngestVector(e.target.value)}
                  >
                    {vectorsMeta.map((v) => (
                      <option key={v.code} value={v.code}>
                        {v.title}
                      </option>
                    ))}
                  </select>
                  <SelectChevron />
                </div>
              </label>

              <button
                type="submit"
                className="hf-btn hf-btn-primary"
                disabled={ingesting}
                style={{
                  marginTop: 4,
                  padding: "9px 14px",
                  justifyContent: "center",
                  fontWeight: 600,
                }}
              >
                {ingesting ? "Ingesting..." : "Ingest into Candidate Gardens"}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

