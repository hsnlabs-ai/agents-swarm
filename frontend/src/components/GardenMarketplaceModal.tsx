import React, { useCallback, useEffect, useMemo, useState } from "react";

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

const SECTOR_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  varejo: { label: "Varejo", color: "#0369a1", bg: "#e0f2fe" },
  financeiro: { label: "Financeiro", color: "#1d4ed8", bg: "#dbeafe" },
  telecom: { label: "Telecom", color: "#6d28d9", bg: "#ede9fe" },
  "cosméticos": { label: "Cosméticos", color: "#be185d", bg: "#fce7f3" },
  moda: { label: "Moda", color: "#9333ea", bg: "#f3e8ff" },
  "farmácia": { label: "Farmácia", color: "#047857", bg: "#d1fae5" },
  supermercado: { label: "Supermercado", color: "#b45309", bg: "#fef3c7" },
  "aviação": { label: "Aviação", color: "#0f766e", bg: "#ccfbf1" },
};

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
  sector,
}: {
  companyName: string;
  domain: string;
  logoUrl: string;
  sector: string;
}) {
  const [fallbackStep, setFallbackStep] = useState<0 | 1 | 2>(0);
  const sectorStyle = SECTOR_LABELS[sector.toLowerCase()] || {
    label: sector,
    color: "#1e293b",
    bg: "#f1f5f9",
  };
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
          width: 40,
          height: 40,
          borderRadius: 10,
          background: sectorStyle.bg,
          color: sectorStyle.color,
          border: "1px solid rgba(0,0,0,0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
          fontSize: 13,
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
        width: 40,
        height: 40,
        borderRadius: 10,
        background: "#ffffff",
        border: "1px solid #e4e3dc",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        flexShrink: 0,
        padding: 4,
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
        onError={() =>
          setFallbackStep((prev) => (prev === 0 ? 1 : 2))
        }
      />
    </div>
  );
}

export const GardenMarketplaceModal: React.FC<GardenMarketplaceModalProps> = ({
  open,
  selectedE164,
  activeScoutSession = "Scout-001",
  onClose,
  onSelectCompany,
}) => {
  const [activeTab, setActiveTab] = useState<"HOMOLOGATED" | "CANDIDATE" | "DISCOVERY">(
    "HOMOLOGATED"
  );
  const [search, setSearch] = useState("");
  const [sectorFilter, setSectorFilter] = useState("ALL");
  const [archFilter, setArchFilter] = useState("ALL");
  const [barrierFilter, setBarrierFilter] = useState("ALL");
  const [vectorFilter, setVectorFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [items, setItems] = useState<MarketplaceGardenEntry[]>(FALLBACK_CATALOG);
  const [totalPages, setTotalPages] = useState(3);
  const [totalItems, setTotalItems] = useState(FALLBACK_CATALOG.length);
  const [counts, setCounts] = useState({
    total: 27,
    homologated: 20,
    candidate: 7,
    public_open: 18,
    auth_gate_immediate: 9,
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

  const fetchCatalog = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const statusParam =
        activeTab === "CANDIDATE" ? "CANDIDATE" : "HOMOLOGATED";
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
      setTotalPages(data.pagination?.total_pages || 1);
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
          activeTab !== "DISCOVERY" &&
          item.homologation_status !== activeTab
        ) {
          return false;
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
  ]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  const handleRunValidation = async (entry: MarketplaceGardenEntry) => {
    setValidatingId(entry.entry_id);
    setStatusToast(
      `Running 3-Turn WAHA qualification on ${entry.company_name}...`
    );
    try {
      const res = await fetch(`/api/marketplace/${entry.entry_id}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scout_session: activeScoutSession,
          promote_on_success: true,
        }),
      });
      if (!res.ok) throw new Error("Validation request failed");
      const data = await res.json();
      const run = data.validation_run;
      const updated = data.entry as MarketplaceGardenEntry;
      setValidationReport({
        entry: updated,
        turn1: run.turn1_account_reception,
        turn2: run.turn2_cognitive_probe,
        turn3: run.turn3_hybrid_barrier,
        inferred_architecture: run.inferred_architecture,
        inferred_access_barrier: run.inferred_access_barrier,
      });
      setStatusToast(
        `${updated.company_name} validated in 3 turns and promoted to Homologated Gardens.`
      );
      await fetchCatalog();
    } catch {
      setStatusToast("Failed to run 3-Turn WAHA validation.");
    } finally {
      setValidatingId(null);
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

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gardens Marketplace"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(17, 17, 16, 0.56)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "min(1140px, 96vw)",
          maxHeight: "90vh",
          background: "#FCFBF8",
          border: "1px solid #DFDDD4",
          borderRadius: 16,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.22)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div
          style={{
            padding: "16px 22px",
            borderBottom: "1px solid #E6E4DD",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            background: "#FFFFFF",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: "#191918",
                letterSpacing: "-0.02em",
              }}
            >
              Gardens Marketplace
            </span>
            <span
              style={{
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                padding: "3px 8px",
                borderRadius: 999,
                background: "#ECFDF5",
                color: "#047857",
                border: "1px solid #A7F3D0",
                fontWeight: 600,
              }}
            >
              {counts.homologated} Homologated
            </span>
            <span
              style={{
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                padding: "3px 8px",
                borderRadius: 999,
                background: "#FEF3C7",
                color: "#B45309",
                border: "1px solid #FDE68A",
                fontWeight: 600,
              }}
            >
              {counts.candidate} Candidates
            </span>
          </div>

          {/* Primary Mode Tabs */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              className="hf-btn"
              onClick={() => {
                setActiveTab("HOMOLOGATED");
                setPage(1);
              }}
              style={{
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                background:
                  activeTab === "HOMOLOGATED" ? "#191918" : "#F4F3EE",
                color: activeTab === "HOMOLOGATED" ? "#FFFFFF" : "#3E3D3A",
                border: "1px solid #D8D6CE",
                borderRadius: 8,
              }}
            >
              Homologated Gardens · {counts.homologated}
            </button>
            <button
              type="button"
              className="hf-btn"
              onClick={() => {
                setActiveTab("CANDIDATE");
                setPage(1);
              }}
              style={{
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                background: activeTab === "CANDIDATE" ? "#191918" : "#F4F3EE",
                color: activeTab === "CANDIDATE" ? "#FFFFFF" : "#3E3D3A",
                border: "1px solid #D8D6CE",
                borderRadius: 8,
              }}
            >
              Candidate Gardens · {counts.candidate}
            </button>
            <button
              type="button"
              className="hf-btn"
              onClick={() => setActiveTab("DISCOVERY")}
              style={{
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                background: activeTab === "DISCOVERY" ? "#047857" : "#ECFDF5",
                color: activeTab === "DISCOVERY" ? "#FFFFFF" : "#047857",
                border: "1px solid #A7F3D0",
                borderRadius: 8,
              }}
            >
              Discovery Vectors · 7
            </button>
            <button
              type="button"
              className="hf-btn"
              onClick={onClose}
              style={{
                padding: "6px 10px",
                fontSize: 12,
                background: "transparent",
                border: "1px solid #D8D6CE",
                borderRadius: 8,
                color: "#575652",
              }}
            >
              Close
            </button>
          </div>
        </div>

        {/* Status Toast / 3-Turn Validation Banner */}
        {statusToast && (
          <div
            style={{
              padding: "8px 22px",
              background: "#F0FDF4",
              borderBottom: "1px solid #BBF7D0",
              fontSize: 12,
              color: "#166534",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span>{statusToast}</span>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              style={{
                background: "none",
                border: "none",
                fontSize: 11,
                color: "#166534",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab !== "DISCOVERY" ? (
          <>
            {/* Search & Filters Bar */}
            <div
              style={{
                padding: "12px 22px",
                borderBottom: "1px solid #E6E4DD",
                background: "#F7F6F2",
                display: "grid",
                gridTemplateColumns: "1.4fr 1fr 1fr 1fr 1fr",
                gap: 10,
                alignItems: "center",
              }}
            >
              <input
                type="search"
                className="hw-input"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search company, E.164 number, domain or architecture..."
                style={{ fontSize: 12, height: 34, background: "#FFFFFF" }}
              />
              <select
                className="hw-input"
                value={sectorFilter}
                onChange={(e) => {
                  setSectorFilter(e.target.value);
                  setPage(1);
                }}
                style={{ fontSize: 12, height: 34, background: "#FFFFFF" }}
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
              <select
                className="hw-input"
                value={archFilter}
                onChange={(e) => {
                  setArchFilter(e.target.value);
                  setPage(1);
                }}
                style={{ fontSize: 12, height: 34, background: "#FFFFFF" }}
              >
                {ARCHITECTURE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                className="hw-input"
                value={barrierFilter}
                onChange={(e) => {
                  setBarrierFilter(e.target.value);
                  setPage(1);
                }}
                style={{ fontSize: 12, height: 34, background: "#FFFFFF" }}
              >
                <option value="ALL">All Access Modes</option>
                <option value="PUBLIC_OPEN">Open Flow · Public</option>
                <option value="AUTH_GATE_IMMEDIATE">
                  Immediate Auth Barrier · CPF/Locator
                </option>
              </select>
              <select
                className="hw-input"
                value={vectorFilter}
                onChange={(e) => {
                  setVectorFilter(e.target.value);
                  setPage(1);
                }}
                style={{ fontSize: 12, height: 34, background: "#FFFFFF" }}
              >
                <option value="ALL">All Discovery Vectors</option>
                <option value="INITIAL_REPOSITORY">Initial Repository</option>
                {vectorsMeta.map((v) => (
                  <option key={v.code} value={v.code}>
                    {v.title}
                  </option>
                ))}
              </select>
            </div>

            {/* 3-Turn WAHA Qualification Inspector Drawer */}
            {validationReport && (
              <div
                style={{
                  margin: "12px 22px 0",
                  padding: "12px 16px",
                  borderRadius: 10,
                  background: "#FFFFFF",
                  border: "1px solid #86EFAC",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#15803D",
                      }}
                    >
                      3-Turn WAHA Validation Complete ·{" "}
                      {validationReport.entry.company_name}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontFamily: "var(--font-mono)",
                        padding: "2px 6px",
                        borderRadius: 6,
                        background: "#F0FDF4",
                        color: "#166534",
                      }}
                    >
                      {validationReport.inferred_architecture}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontFamily: "var(--font-mono)",
                        padding: "2px 6px",
                        borderRadius: 6,
                        background:
                          validationReport.inferred_access_barrier ===
                          "PUBLIC_OPEN"
                            ? "#ECFDF5"
                            : "#FEF3C7",
                        color:
                          validationReport.inferred_access_barrier ===
                          "PUBLIC_OPEN"
                            ? "#047857"
                            : "#B45309",
                      }}
                    >
                      {validationReport.inferred_access_barrier}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setValidationReport(null)}
                    style={{
                      background: "none",
                      border: "none",
                      fontSize: 11,
                      color: "#6B7280",
                      cursor: "pointer",
                    }}
                  >
                    Hide Report
                  </button>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: 8,
                    fontSize: 11,
                  }}
                >
                  {[
                    {
                      title: "Turn 1 · Account & Reception",
                      turn: validationReport.turn1,
                    },
                    {
                      title: "Turn 2 · Cognitive Capability",
                      turn: validationReport.turn2,
                    },
                    {
                      title: "Turn 3 · Hybrid & Auth Barrier",
                      turn: validationReport.turn3,
                    },
                  ].map((step) => (
                    <div
                      key={step.title}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        background: "#F9FAFB",
                        border: "1px solid #E5E7EB",
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 700,
                          color: "#1F2937",
                          marginBottom: 4,
                        }}
                      >
                        {step.title} · {step.turn.latency_ms}ms
                      </div>
                      <div style={{ color: "#4B5563", lineHeight: 1.35 }}>
                        {String(step.turn.reply || "").slice(0, 115)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Scrollable Paginated Company Grid */}
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "16px 22px",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))",
                gap: 12,
                alignContent: "start",
              }}
            >
              {loading && items.length === 0 ? (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    padding: 40,
                    textAlign: "center",
                    color: "#6E6D68",
                    fontSize: 13,
                  }}
                >
                  Loading Marketplace catalog...
                </div>
              ) : items.length === 0 ? (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    padding: 40,
                    textAlign: "center",
                    color: "#6E6D68",
                    fontSize: 13,
                  }}
                >
                  No corporate WhatsApp targets matched your filters.
                </div>
              ) : (
                items.map((item) => {
                  const secMeta = SECTOR_LABELS[item.sector.toLowerCase()] || {
                    label: item.sector,
                    color: "#334155",
                    bg: "#F1F5F9",
                  };
                  const isOpenFlow = item.access_barrier === "PUBLIC_OPEN";
                  const isSelected =
                    selectedE164 &&
                    selectedE164.replace(/\D+/g, "") === item.whatsapp_e164;

                  return (
                    <div
                      key={item.entry_id}
                      style={{
                        background: "#FFFFFF",
                        border: isSelected
                          ? "2px solid #047857"
                          : "1px solid #E4E3DC",
                        borderRadius: 12,
                        padding: 14,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 10,
                        boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        {/* Top row: Brand Logo + Name + Sector */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <BrandLogoAvatar
                            companyName={item.company_name}
                            domain={item.domain}
                            logoUrl={item.logo_url}
                            sector={item.sector}
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: "#191918",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {item.company_name}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: "#6E6D68",
                                fontFamily: "var(--font-mono)",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {item.domain}
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: "2px 7px",
                              borderRadius: 999,
                              background: secMeta.bg,
                              color: secMeta.color,
                              textTransform: "uppercase",
                            }}
                          >
                            {secMeta.label}
                          </span>
                        </div>

                        {/* E.164 Number & Homologation Status */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 6,
                            padding: "6px 8px",
                            borderRadius: 8,
                            background: "#F7F6F2",
                            border: "1px solid #EAE8E1",
                          }}
                        >
                          <span
                            style={{
                              fontFamily: "var(--font-mono)",
                              fontSize: 11.5,
                              fontWeight: 600,
                              color: "#191918",
                            }}
                          >
                            +{item.whatsapp_e164}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: "2px 6px",
                              borderRadius: 6,
                              background: isOpenFlow ? "#DCFCE7" : "#FEF3C7",
                              color: isOpenFlow ? "#15803D" : "#B45309",
                            }}
                          >
                            {isOpenFlow ? "OPEN FLOW" : "CPF / AUTH GATE"}
                          </span>
                        </div>

                        {/* Bot Architecture Classification */}
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 10,
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                              color: "#787772",
                              fontWeight: 600,
                            }}
                          >
                            Bot Architecture
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: "#2C2B29",
                            }}
                          >
                            {item.bot_architecture}
                          </div>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          paddingTop: 8,
                          borderTop: "1px solid #F0EFEA",
                        }}
                      >
                        <button
                          type="button"
                          className="hf-btn hf-btn-primary"
                          onClick={() => {
                            onSelectCompany(item);
                            onClose();
                          }}
                          style={{
                            flex: 1,
                            padding: "7px 10px",
                            fontSize: 11.5,
                            fontWeight: 600,
                            justifyContent: "center",
                          }}
                        >
                          Select Target
                        </button>
                        <button
                          type="button"
                          className="hf-btn"
                          disabled={validatingId === item.entry_id}
                          onClick={() => void handleRunValidation(item)}
                          title="Run 3-Turn Functional Qualification via WAHA"
                          style={{
                            padding: "7px 9px",
                            fontSize: 11,
                            fontFamily: "var(--font-mono)",
                            background: "#F4F3EE",
                            border: "1px solid #D8D6CE",
                            color: "#3E3D3A",
                            borderRadius: 8,
                          }}
                        >
                          {validatingId === item.entry_id
                            ? "Probing..."
                            : item.homologation_status === "CANDIDATE"
                              ? "Validate 3-Turn"
                              : "3-Turn Probe"}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pagination Footer */}
            <div
              style={{
                padding: "12px 22px",
                borderTop: "1px solid #E6E4DD",
                background: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: 12,
                color: "#575652",
              }}
            >
              <div>
                Showing <strong>{items.length}</strong> of{" "}
                <strong>{totalItems}</strong> targets ·{" "}
                <span style={{ fontFamily: "var(--font-mono)" }}>
                  {counts.public_open} Open Flow / {counts.auth_gate_immediate}{" "}
                  Immediate Auth Barrier
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  className="hf-btn"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  style={{
                    padding: "5px 10px",
                    fontSize: 11.5,
                    border: "1px solid #D8D6CE",
                    borderRadius: 6,
                    background: page <= 1 ? "#F4F3EE" : "#FFFFFF",
                  }}
                >
                  Previous
                </button>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  className="hf-btn"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  style={{
                    padding: "5px 10px",
                    fontSize: 11.5,
                    border: "1px solid #D8D6CE",
                    borderRadius: 6,
                    background: page >= totalPages ? "#F4F3EE" : "#FFFFFF",
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          /* Tab 3: 7-Vector Hybrid Discovery & Outside-In Ingestion */
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "18px 22px",
              display: "grid",
              gridTemplateColumns: "1.45fr 1fr",
              gap: 18,
              alignItems: "start",
            }}
          >
            {/* 7 Discovery Vectors Panel */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div
                    style={{ fontSize: 14, fontWeight: 700, color: "#191918" }}
                  >
                    7 Active Collection Vectors
                  </div>
                  <div style={{ fontSize: 12, color: "#6E6D68" }}>
                    Continuous discovery of corporate WhatsApp assistants for
                    3-turn WAHA qualification.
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
                      background: "#FFFFFF",
                      border: "1px solid #E4E3DC",
                      borderRadius: 10,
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
                        <span
                          style={{
                            fontFamily: "var(--font-mono)",
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: "2px 6px",
                            borderRadius: 6,
                            background: "#F3F2EE",
                            color: "#3E3D3A",
                          }}
                        >
                          V{idx + 1} · {vec.code}
                        </span>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: "#191918",
                          }}
                        >
                          {vec.title}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: "#575652",
                          marginTop: 3,
                        }}
                      >
                        {vec.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="hf-btn"
                      disabled={discoveringVector !== null}
                      onClick={() => void handleRunDiscoveryVector(vec.code)}
                      style={{
                        padding: "6px 10px",
                        fontSize: 11,
                        fontFamily: "var(--font-mono)",
                        background: "#F7F6F2",
                        border: "1px solid #D8D6CE",
                        borderRadius: 8,
                        flexShrink: 0,
                      }}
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
                background: "#FFFFFF",
                border: "1px solid #E4E3DC",
                borderRadius: 12,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: "#191918" }}>
                External Target Ingestion
              </div>
              <div style={{ fontSize: 11.5, color: "#6E6D68" }}>
                Register a newly discovered corporate WhatsApp bot into Candidate
                Gardens for 3-turn WAHA qualification.
              </div>

              <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                Company Name
                <input
                  type="text"
                  className="hw-input"
                  value={ingestName}
                  onChange={(e) => setIngestName(e.target.value)}
                  placeholder="Ex: Raia Drogasil Digital"
                  required
                  style={{ marginTop: 4 }}
                />
              </label>

              <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                WhatsApp E.164 Number
                <input
                  type="text"
                  className="hw-input"
                  value={ingestPhone}
                  onChange={(e) => setIngestPhone(e.target.value)}
                  placeholder="5511999999999"
                  required
                  style={{ marginTop: 4, fontFamily: "var(--font-mono)" }}
                />
              </label>

              <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                Corporate Web Domain
                <input
                  type="text"
                  className="hw-input"
                  value={ingestDomain}
                  onChange={(e) => setIngestDomain(e.target.value)}
                  placeholder="drogaraia.com.br"
                  style={{ marginTop: 4, fontFamily: "var(--font-mono)" }}
                />
              </label>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 8,
                }}
              >
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  Sector
                  <select
                    className="hw-input"
                    value={ingestSector}
                    onChange={(e) => setIngestSector(e.target.value)}
                    style={{ marginTop: 4 }}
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
                </label>

                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  Access Barrier
                  <select
                    className="hw-input"
                    value={ingestBarrier}
                    onChange={(e) =>
                      setIngestBarrier(
                        e.target.value as
                          | "PUBLIC_OPEN"
                          | "AUTH_GATE_IMMEDIATE"
                      )
                    }
                    style={{ marginTop: 4 }}
                  >
                    <option value="PUBLIC_OPEN">Open Flow</option>
                    <option value="AUTH_GATE_IMMEDIATE">Auth Barrier</option>
                  </select>
                </label>
              </div>

              <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                Bot Architecture
                <input
                  type="text"
                  className="hw-input"
                  value={ingestArch}
                  onChange={(e) => setIngestArch(e.target.value)}
                  placeholder="IA generativa e catálogo"
                  style={{ marginTop: 4 }}
                />
              </label>

              <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                Discovery Vector
                <select
                  className="hw-input"
                  value={ingestVector}
                  onChange={(e) => setIngestVector(e.target.value)}
                  style={{ marginTop: 4 }}
                >
                  {vectorsMeta.map((v) => (
                    <option key={v.code} value={v.code}>
                      {v.title}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="submit"
                className="hf-btn hf-btn-primary"
                disabled={ingesting}
                style={{
                  marginTop: 6,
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
