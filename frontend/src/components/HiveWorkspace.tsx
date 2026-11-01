import React, { useEffect, useState } from "react";
import { useHiveSocket } from "../hooks/useHiveSocket";
import {
  BotanicalFlowerGlyph,
  ComputerUseBanner,
  HoneycombHiveGlyph,
  HyperFramesMark,
  ScoutBeeGlyph,
} from "./FrameyCursor";
import {
  BeeHabitatMiniCanvas,
  GardenInteractivePixelCanvas,
  type HumanJitterPhase,
  type PixelBeeActor,
  type PixelGardenFlower,
} from "./PixelHiveCanvas";

export type ActiveRoute =
  | { macro: "hive"; sub: "queen" | "swarm" | "incubator" }
  | { macro: "gardens"; sub: "new" | string };

export interface GardenInstance {
  id: string;
  name: string;
  accessChannel: string;
  mission: string;
  beeCount: 3 | 5 | 8;
  flowers: PixelGardenFlower[];
}

export interface IncubatorChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

/**
 * The 5 Flowers in the Sandbox Garden (@magazineluiza WhatsApp journey)
 * All titles simplified to max 2 words
 */
const SANDBOX_FLOWERS: PixelGardenFlower[] = [
  {
    id: "product-discovery",
    stepNumber: 1,
    name: "1. Discovery",
    shortLabel: "1. Discovery",
    subtitle: "Product search",
    variant: "search",
    x: 38,
    y: 27,
    status: "descoberto",
    summary: "Product search, item comparison, and persistent shopping bag memory.",
    magaluQuote:
      "“Since you already have items in your bag, would you like to pick up where you left off or search for something new today?”",
  },
  {
    id: "bag-review",
    stepNumber: 2,
    name: "2. Bag",
    shortLabel: "2. Bag",
    subtitle: "CUPOMLU rule",
    variant: "bag",
    x: 68,
    y: 25,
    status: "descoberto",
    summary: "Cart verification and CUPOMLU rule (R$50 off orders above R$150 on WhatsApp).",
    magaluQuote:
      "“When you checkout, I verify whether CUPOMLU is still available for your CPF!”",
  },
  {
    id: "identification",
    stepNumber: 3,
    name: "3. Account",
    shortLabel: "3. Account",
    subtitle: "Secure login",
    variant: "identity",
    x: 83,
    y: 52,
    status: "explorando",
    summary: "Account authentication and security check before delivery selection.",
    magaluQuote:
      "“If you are not logged in yet, the system will request your details to keep your account secure.”",
  },
  {
    id: "delivery-payment",
    stepNumber: 4,
    name: "4. Delivery",
    shortLabel: "4. Delivery",
    subtitle: "Store pickup",
    variant: "delivery",
    x: 45,
    y: 73,
    status: "explorando",
    summary: "Selection between home shipping or physical store pickup plus payment method.",
    magaluQuote:
      "“You choose the shipping address (or in-store pickup) and your preferred payment method.”",
  },
  {
    id: "order-confirmation",
    stepNumber: 5,
    name: "5. Tracking",
    shortLabel: "5. Tracking",
    subtitle: "Order status",
    variant: "support",
    x: 74,
    y: 74,
    status: "descoberto",
    summary: "Order confirmation, shipment tracking, invoice retrieval, and exchange policy.",
    magaluQuote:
      "“Once payment is confirmed, you receive your order status and can track delivery or request your invoice right here.”",
  },
];

function buildFlowersForNewGarden(
  gardenName: string,
  mission: string
): PixelGardenFlower[] {
  return [
    {
      id: "stage-1",
      stepNumber: 1,
      name: "1. Opening",
      shortLabel: "1. Opening",
      subtitle: "Initial greeting",
      variant: "search",
      x: 36,
      y: 28,
      status: "descoberto",
      summary: `Opening conversation flow in ${gardenName} (${mission.slice(0, 48)}).`,
      magaluQuote: `“Exploring mission objective: ${mission.slice(0, 72)}”`,
    },
    {
      id: "stage-2",
      stepNumber: 2,
      name: "2. Options",
      shortLabel: "2. Options",
      subtitle: "Catalog rules",
      variant: "bag",
      x: 67,
      y: 25,
      status: "explorando",
      summary: "Mapping primary options and business rules in the channel.",
      magaluQuote: "“Checking available paths and commercial conditions.”",
    },
    {
      id: "stage-3",
      stepNumber: 3,
      name: "3. Identity",
      shortLabel: "3. Identity",
      subtitle: "Account check",
      variant: "identity",
      x: 82,
      y: 52,
      status: "explorando",
      summary: "Checking identity and session verification requirements.",
      magaluQuote: "“Validating how the channel requests user identification.”",
    },
    {
      id: "stage-4",
      stepNumber: 4,
      name: "4. Fulfillment",
      shortLabel: "4. Fulfillment",
      subtitle: "Delivery options",
      variant: "delivery",
      x: 46,
      y: 73,
      status: "explorando",
      summary: "Testing final fulfillment options and SLAs.",
      magaluQuote: "“Evaluating delivery windows and payment methods.”",
    },
    {
      id: "stage-5",
      stepNumber: 5,
      name: "5. Support",
      shortLabel: "5. Support",
      subtitle: "Order tracking",
      variant: "support",
      x: 75,
      y: 74,
      status: "explorando",
      summary: "Verifying post-completion tracking and support handoff.",
      magaluQuote: "“Mapping final tracking instructions returned to the user.”",
    },
  ];
}

const INITIAL_COLONY_BEES: PixelBeeActor[] = [
  {
    id: "bee-maya",
    name: "Maya",
    role: "Catalog",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "1. Discovery",
    lastMessage: "Mapped persistent bag prompt and initial product search menu.",
    daysAlive: 14,
    healthLabel: "In Field",
    flowerId: "product-discovery",
    carryingPollen: false,
    phaseOffset: 0.3,
  },
  {
    id: "bee-bia",
    name: "Bia",
    role: "Coupons",
    state: "ACTIVE_EXTERNAL",
    jitter: "composing",
    activity: "2. Bag",
    lastMessage: "Verified CUPOMLU rule: R$50 off above R$150, WhatsApp-only, 1 per CPF.",
    daysAlive: 11,
    healthLabel: "In Field",
    flowerId: "bag-review",
    carryingPollen: true,
    phaseOffset: 1.8,
  },
  {
    id: "bee-luna",
    name: "Luna",
    role: "Account",
    state: "ACTIVE_EXTERNAL",
    jitter: "thinking",
    activity: "3. Account",
    lastMessage: "Confirmed mandatory login gate prior to shipping selection.",
    daysAlive: 9,
    healthLabel: "In Field",
    flowerId: "identification",
    carryingPollen: false,
    phaseOffset: 3.2,
  },
  {
    id: "bee-nina",
    name: "Nina",
    role: "Delivery",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "4. Delivery",
    lastMessage: "Collected store pickup vs. home delivery branching options.",
    daysAlive: 7,
    healthLabel: "In Field",
    flowerId: "delivery-payment",
    carryingPollen: true,
    phaseOffset: 4.5,
  },
  {
    id: "bee-flora",
    name: "Flora",
    role: "Reserve",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby Pool",
    lastMessage: "Warmed up and ready for Queen dispatch to Step 5.",
    daysAlive: 12,
    healthLabel: "Standby",
    flowerId: "order-confirmation",
    carryingPollen: false,
    phaseOffset: 3.7,
  },
  {
    id: "bee-aurora",
    name: "Aurora",
    role: "Newborn",
    state: "INCUBATING",
    jitter: "idle",
    activity: "Wax Cocoon",
    lastMessage: "Provisioning isolated number credential and fingerprint.",
    daysAlive: 1,
    healthLabel: "Cocoon",
    flowerId: "product-discovery",
    carryingPollen: false,
    phaseOffset: 5.0,
  },
  {
    id: "bee-iris",
    name: "Iris",
    role: "Maturing",
    state: "SANDBOX_MATURING",
    jitter: "composing",
    activity: "Sandbox Warmup",
    lastMessage: "Completing natural P2P text and voice warmup cycles.",
    daysAlive: 5,
    healthLabel: "Warmup",
    flowerId: "product-discovery",
    carryingPollen: false,
    phaseOffset: 1.1,
  },
  {
    id: "bee-clara",
    name: "Clara",
    role: "Senior",
    state: "QUARANTINED",
    jitter: "idle",
    activity: "Adult Recovery",
    lastMessage: "Adult scout returned from mission for session renewal and cooldown.",
    daysAlive: 18,
    healthLabel: "Recovery",
    flowerId: "order-confirmation",
    carryingPollen: false,
    phaseOffset: 2.1,
  },
];

const DEFAULT_CHECKLISTS_BY_STATE: Record<
  "INCUBATING" | "SANDBOX_MATURING" | "QUARANTINED",
  IncubatorChecklistItem[]
> = {
  INCUBATING: [
    { id: "cred-assign", label: "Credential Assignment", done: true },
    { id: "route-bind", label: "Route Binding", done: true },
    { id: "persona-cal", label: "Profile Calibration", done: false },
  ],
  SANDBOX_MATURING: [
    { id: "p2p-text", label: "Text Warmup", done: true },
    { id: "voice-jitter", label: "Voice Cadence", done: true },
    { id: "standby-verify", label: "Standby Check", done: false },
  ],
  QUARANTINED: [
    { id: "thermal-rest", label: "Thermal Cooldown", done: true },
    { id: "cred-renew", label: "Credential Renewal", done: true },
    { id: "route-recheck", label: "Route Check", done: false },
  ],
};

const GARDENS_STORAGE_KEY = "agents_swarm_gardens_en_v3";
const BEES_STORAGE_KEY = "agents_swarm_bees_en_v3";
const CHECKLISTS_STORAGE_KEY = "agents_swarm_checklists_en_v3";

const DEFAULT_GARDENS: GardenInstance[] = [
  {
    id: "sandbox",
    name: "Sandbox",
    accessChannel: "WhatsApp Sandbox (@magazineluiza)",
    mission:
      "Map all stages until checkout completion, verify saved shopping bag items, and audit CUPOMLU coupon eligibility rules.",
    beeCount: 5,
    flowers: SANDBOX_FLOWERS,
  },
];

export const HiveWorkspace: React.FC = () => {
  const { sendTerminalCommand } = useHiveSocket();

  const [route, setRoute] = useState<ActiveRoute>({
    macro: "hive",
    sub: "queen",
  });

  // Dynamic Gardens persisted in localStorage
  const [gardens, setGardens] = useState<GardenInstance[]>(() => {
    try {
      const raw = window.localStorage.getItem(GARDENS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GardenInstance[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((g) =>
            g.id === "sandbox" ? { ...g, flowers: SANDBOX_FLOWERS } : g
          );
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_GARDENS;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(GARDENS_STORAGE_KEY, JSON.stringify(gardens));
    } catch {
      // ignore storage errors
    }
  }, [gardens]);

  // "+ New Garden" form state
  const [newGardenName, setNewGardenName] = useState("");
  const [newGardenAccess, setNewGardenAccess] = useState("");
  const [newGardenMission, setNewGardenMission] = useState(
    "Map the customer journey stages, verify discount rules, and test fulfillment options."
  );
  const [newGardenBeeCount, setNewGardenBeeCount] = useState<3 | 5 | 8>(5);
  const [creatingGarden, setCreatingGarden] = useState(false);

  // "+ Incubate" inline form state in Incubator
  const [showIncubateForm, setShowIncubateForm] = useState(false);
  const [newBeeName, setNewBeeName] = useState("");
  const [newBeeTemperament, setNewBeeTemperament] = useState<
    "Explorer" | "Direct" | "Auditor" | "Coupons"
  >("Explorer");

  const [colonyBees, setColonyBees] = useState<PixelBeeActor[]>(() => {
    try {
      const raw = window.localStorage.getItem(BEES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PixelBeeActor[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_COLONY_BEES;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(BEES_STORAGE_KEY, JSON.stringify(colonyBees));
    } catch {
      // ignore storage errors
    }
  }, [colonyBees]);

  // Per-bee Incubator Kanban checklists persisted in localStorage
  const [beeChecklists, setBeeChecklists] = useState<
    Record<string, IncubatorChecklistItem[]>
  >(() => {
    try {
      const raw = window.localStorage.getItem(CHECKLISTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<
          string,
          IncubatorChecklistItem[]
        >;
        if (parsed && typeof parsed === "object") {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return {
      "bee-aurora": DEFAULT_CHECKLISTS_BY_STATE.INCUBATING,
      "bee-iris": DEFAULT_CHECKLISTS_BY_STATE.SANDBOX_MATURING,
      "bee-clara": DEFAULT_CHECKLISTS_BY_STATE.QUARANTINED,
    };
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHECKLISTS_STORAGE_KEY,
        JSON.stringify(beeChecklists)
      );
    } catch {
      // ignore
    }
  }, [beeChecklists]);

  const [selectedBeeId, setSelectedBeeId] = useState<string>("bee-bia");
  const [selectedFlowerId, setSelectedFlowerId] =
    useState<string>("bag-review");

  const navigate = (next: ActiveRoute) => {
    const docWithVT = document as Document & {
      startViewTransition?: (fn: () => void) => { finished: Promise<void> };
    };
    if (typeof docWithVT.startViewTransition === "function") {
      docWithVT.startViewTransition(() => setRoute(next));
    } else {
      setRoute(next);
    }
  };

  // Gentle cycle of Human Jitter tags (without resetting canvas flight positions)
  useEffect(() => {
    const order: HumanJitterPhase[] = ["reading", "thinking", "composing"];
    const timer = window.setInterval(() => {
      setColonyBees((prev) =>
        prev.map((b, idx) => {
          if (
            b.state !== "ACTIVE_EXTERNAL" &&
            b.state !== "SANDBOX_MATURING"
          ) {
            return b;
          }
          if (Math.random() > 0.45 && idx % 2 === 0) return b;
          const curIdx = order.indexOf(b.jitter);
          const nextJitter = order[(curIdx + 1) % order.length];
          return { ...b, jitter: nextJitter };
        })
      );
    }, 3400);
    return () => window.clearInterval(timer);
  }, []);

  // Create New Garden (Append State in Gardens sidebar list)
  const handleCreateGarden = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newGardenName.trim() || `Garden ${gardens.length + 1}`;
    const cleanAccess = newGardenAccess.trim() || "WhatsApp Channel";
    const cleanMission =
      newGardenMission.trim() || "Map the end-to-end conversational journey.";
    const newId = `garden-${Date.now()}`;

    setCreatingGarden(true);
    try {
      await sendTerminalCommand(`/setup ${newGardenBeeCount} 4`);
      if (newGardenAccess.trim()) {
        await sendTerminalCommand(`/target ${newGardenAccess.trim()}`);
      }

      const flowers = buildFlowersForNewGarden(cleanName, cleanMission);
      const created: GardenInstance = {
        id: newId,
        name: cleanName,
        accessChannel: cleanAccess,
        mission: cleanMission,
        beeCount: newGardenBeeCount,
        flowers,
      };

      setGardens((prev) => [...prev, created]);
      setNewGardenName("");
      setNewGardenAccess("");
      setSelectedFlowerId(flowers[0]?.id ?? "stage-1");
      navigate({ macro: "gardens", sub: newId });
    } finally {
      setCreatingGarden(false);
    }
  };

  // Incubate a new scout in Phase 1 of the Incubator Kanban
  const handleIncubateNewBee = (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackNames = ["Honey", "Sol", "Cora", "Lia", "Bella", "Zoe"];
    const picked =
      newBeeName.trim() ||
      fallbackNames[colonyBees.length % fallbackNames.length];
    const temperamentNotes: Record<typeof newBeeTemperament, string> = {
      Explorer: "Explores open questions and alternative branches.",
      Direct: "Moves straight toward checkout and delivery SLAs.",
      Auditor: "Verifies account gates, shipping rules, and receipts.",
      Coupons: "Audits promo codes, CPF limits, and bag thresholds.",
    };
    const newId = `bee-${Date.now()}`;
    const newBee: PixelBeeActor = {
      id: newId,
      name: picked,
      role: newBeeTemperament,
      state: "INCUBATING",
      jitter: "idle",
      activity: "Wax Cocoon",
      lastMessage: temperamentNotes[newBeeTemperament],
      daysAlive: 1,
      healthLabel: "Cocoon",
      flowerId: "product-discovery",
      carryingPollen: false,
      phaseOffset: (colonyBees.length * 1.3) % 6,
    };
    setColonyBees((prev) => [newBee, ...prev]);
    setBeeChecklists((prev) => ({
      ...prev,
      [newId]: DEFAULT_CHECKLISTS_BY_STATE.INCUBATING.map((item, idx) => ({
        ...item,
        done: idx === 0,
      })),
    }));
    setNewBeeName("");
    setShowIncubateForm(false);
  };

  // Toggle a checklist item inside an Incubator Kanban card
  const handleToggleChecklistItem = (
    beeId: string,
    itemId: string,
    state: "INCUBATING" | "SANDBOX_MATURING" | "QUARANTINED"
  ) => {
    setBeeChecklists((prev) => {
      const currentList = prev[beeId] ?? DEFAULT_CHECKLISTS_BY_STATE[state];
      return {
        ...prev,
        [beeId]: currentList.map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : item
        ),
      };
    });
  };

  // Transition a Scout between states (used by both Queen's Chamber Kanban & Incubator Kanban)
  const handleTransitionBeeState = (
    beeId: string,
    nextState: PixelBeeActor["state"]
  ) => {
    setColonyBees((prev) =>
      prev.map((bee) => {
        if (bee.id !== beeId) return bee;
        if (nextState === "INCUBATING") {
          return {
            ...bee,
            state: "INCUBATING",
            jitter: "idle",
            healthLabel: "Cocoon",
            activity: "Wax Cocoon",
            lastMessage: "Provisioning isolated credential and route binding.",
          };
        }
        if (nextState === "SANDBOX_MATURING") {
          return {
            ...bee,
            state: "SANDBOX_MATURING",
            jitter: "composing",
            healthLabel: "Warmup",
            activity: "Sandbox Warmup",
            lastMessage: "Running P2P natural text and voice warmup cycles.",
          };
        }
        if (nextState === "STANDBY_READY") {
          return {
            ...bee,
            state: "STANDBY_READY",
            jitter: "idle",
            healthLabel: "Standby",
            activity: "Standby Pool",
            lastMessage: "Checklist complete. Ready in honeycomb for Queen dispatch.",
          };
        }
        if (nextState === "ACTIVE_EXTERNAL") {
          return {
            ...bee,
            state: "ACTIVE_EXTERNAL",
            jitter: "reading",
            healthLabel: "In Field",
            activity: "1. Discovery",
            lastMessage: "Dispatched by Queen to active Garden mission.",
          };
        }
        return {
          ...bee,
          state: "QUARANTINED",
          jitter: "idle",
          healthLabel: "Recovery",
          activity: "Adult Recovery",
          lastMessage: "Returned to Incubator for thermal cooldown and credential renewal.",
        };
      })
    );

    if (
      nextState === "INCUBATING" ||
      nextState === "SANDBOX_MATURING" ||
      nextState === "QUARANTINED"
    ) {
      setBeeChecklists((prev) => ({
        ...prev,
        [beeId]: DEFAULT_CHECKLISTS_BY_STATE[nextState].map((item) => ({
          ...item,
        })),
      }));
    }
  };

  // Separate Swarm scouts (Active + Standby) vs Incubator scouts (Cocoon, Warmup, Adult Recovery)
  const swarmBees = colonyBees.filter(
    (b) => b.state === "ACTIVE_EXTERNAL" || b.state === "STANDBY_READY"
  );
  const incubatorBees = colonyBees.filter(
    (b) =>
      b.state === "INCUBATING" ||
      b.state === "SANDBOX_MATURING" ||
      b.state === "QUARANTINED"
  );

  // Currently selected Garden
  const activeGarden =
    route.macro === "gardens" && route.sub !== "new"
      ? gardens.find((g) => g.id === route.sub) ?? gardens[0]
      : gardens[0];

  // Bind active garden bees to the garden's flower stages
  const activeGardenBees = colonyBees
    .slice(0, activeGarden.beeCount)
    .map((bee, idx) => {
      const targetFlower =
        activeGarden.flowers[idx % activeGarden.flowers.length] ??
        activeGarden.flowers[0];
      return {
        ...bee,
        flowerId: targetFlower.id,
        activity: targetFlower.name,
      };
    });

  const selectedBee =
    activeGardenBees.find((b) => b.id === selectedBeeId) ??
    activeGardenBees[0] ??
    colonyBees[0];

  const selectedFlower =
    activeGarden.flowers.find((f) => f.id === selectedFlowerId) ??
    activeGarden.flowers.find((f) => f.id === selectedBee.flowerId) ??
    activeGarden.flowers[0];

  return (
    <div className="hf-app-window" data-chrome="paper">
      {/* ====================================================================
          MINIMALIST WINDOW TITLEBAR
          ==================================================================== */}
      <header className="hf-titlebar">
        <div className="hf-titlebar-left">
          <div className="hf-traffic-lights" aria-hidden="true">
            <span className="hf-dot close" />
            <span className="hf-dot min" />
            <span className="hf-dot max" />
          </div>
          <span className="hf-window-context">Agents Swarm</span>
        </div>
      </header>

      {/* ====================================================================
          BODY: 2 MACRO MENUS (HIVE + GARDENS)
          ==================================================================== */}
      <div className="hf-body-grid">
        <aside className="hf-sidebar" aria-label="Sidebar Navigation">
          <div className="hf-sidebar-top">
            <div className="hf-sidebar-brand">
              <HyperFramesMark size={24} />
              <div className="hf-sidebar-brand-text">
                <span className="hf-sidebar-brand-title">Agents Swarm</span>
              </div>
            </div>

            <nav className="hf-sidebar-nav" aria-label="Macro Menus">
              {/* ============================================================
                  MACRO MENU 1: HIVE
                  ============================================================ */}
              <div style={{ marginBottom: 14 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 10px",
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--ink3)",
                  }}
                >
                  <HoneycombHiveGlyph size={15} />
                  <span>Hive</span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                    marginTop: 2,
                  }}
                >
                  {/* 1. Queen's Chamber */}
                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "hive" && route.sub === "queen"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => navigate({ macro: "hive", sub: "queen" })}
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
                        <path
                          d="M3 14H15M3.5 11.5L2.5 5.5L6.5 8.2L9 3.8L11.5 8.2L15.5 5.5L14.5 11.5H3.5Z"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="hf-sidebar-label">Queen&apos;s Chamber</span>
                  </button>

                  {/* 2. Swarm */}
                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "hive" && route.sub === "swarm"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => navigate({ macro: "hive", sub: "swarm" })}
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
                        <ellipse
                          cx="9"
                          cy="10"
                          rx="4.2"
                          ry="5.2"
                          stroke="currentColor"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M5.2 8.8H12.8M5.4 11.4H12.6"
                          stroke="currentColor"
                          strokeWidth="1.3"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    <span className="hf-sidebar-label">Swarm</span>
                  </button>

                  {/* 3. Incubator */}
                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "hive" && route.sub === "incubator"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() =>
                      navigate({ macro: "hive", sub: "incubator" })
                    }
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
                        <path
                          d="M9 2.2L14.5 5.4V11.8L9 15L3.5 11.8V5.4L9 2.2Z"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="hf-sidebar-label">Incubator</span>
                  </button>
                </div>
              </div>

              {/* ============================================================
                  MACRO MENU 2: GARDENS (WITH + APPEND STATE BUTTON)
                  ============================================================ */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--ink3)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <BotanicalFlowerGlyph size={15} variant="search" mapped />
                    <span>Gardens</span>
                  </div>

                  <button
                    type="button"
                    title="New Garden"
                    aria-label="New Garden"
                    onClick={() => navigate({ macro: "gardens", sub: "new" })}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      border: "1px solid rgba(25, 25, 24, 0.14)",
                      background:
                        route.macro === "gardens" && route.sub === "new"
                          ? "var(--accent)"
                          : "#FFFFFF",
                      color:
                        route.macro === "gardens" && route.sub === "new"
                          ? "#FFFFFF"
                          : "var(--ink)",
                      fontWeight: 700,
                      fontSize: 14,
                      lineHeight: 1,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    +
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                    marginTop: 2,
                  }}
                >
                  {gardens.map((g) => {
                    const isSelected =
                      route.macro === "gardens" && route.sub === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className={`hf-sidebar-link ${isSelected ? "is-active" : ""}`}
                        onClick={() => navigate({ macro: "gardens", sub: g.id })}
                      >
                        <span className="hf-sidebar-icon" aria-hidden="true">
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 18 18"
                            fill="none"
                          >
                            <circle
                              cx="9"
                              cy="9"
                              r="2.4"
                              stroke="currentColor"
                              strokeWidth="1.5"
                            />
                            <circle
                              cx="9"
                              cy="4"
                              r="1.7"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                            <circle
                              cx="9"
                              cy="14"
                              r="1.7"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                            <circle
                              cx="4"
                              cy="9"
                              r="1.7"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                            <circle
                              cx="14"
                              cy="9"
                              r="1.7"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                          </svg>
                        </span>
                        <span className="hf-sidebar-label">{g.name}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "gardens" && route.sub === "new"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => navigate({ macro: "gardens", sub: "new" })}
                    style={{ opacity: 0.85 }}
                  >
                    <span
                      className="hf-sidebar-icon"
                      aria-hidden="true"
                      style={{ fontWeight: 700, fontSize: 15 }}
                    >
                      +
                    </span>
                    <span className="hf-sidebar-label">New Garden</span>
                  </button>
                </div>
              </div>
            </nav>
          </div>
        </aside>

        {/* ==================================================================
            MAIN WORKSPACE STAGE
            ================================================================== */}
        <main className="hf-stage">
          {/* ================================================================
              HIVE -> 1. QUEEN'S CHAMBER (THRONE + HIVE ORCHESTRATION KANBAN)
              ================================================================ */}
          {route.macro === "hive" && route.sub === "queen" && (
            <>
              <div className="hf-screen-header">
                <h1 className="hf-display-title">Queen&apos;s Chamber</h1>
              </div>

              <ComputerUseBanner
                activeScoutsCount={swarmBees.length}
                mappedCount={activeGarden.flowers.length}
                onPrimaryClick={() =>
                  navigate({ macro: "gardens", sub: gardens[0].id })
                }
              />

              {/* BOTTOM: HIVE ORCHESTRATION KANBAN */}
              <section
                className="hf-composer-card"
                aria-label="Hive Orchestration"
                style={{ marginTop: 4 }}
              >
                <div
                  className="hf-card-section-header"
                  style={{ marginBottom: 4 }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <HoneycombHiveGlyph size={18} />
                    <span className="hf-section-title">Hive Orchestration</span>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(4, minmax(210px, 1fr))",
                    gap: 12,
                    overflowX: "auto",
                    paddingBottom: 4,
                  }}
                >
                  {(
                    [
                      {
                        key: "incubating",
                        title: "Incubating",
                        badgeColor: "#B45309",
                        badgeBg: "rgba(245, 184, 46, 0.16)",
                        bees: colonyBees.filter(
                          (b) =>
                            b.state === "INCUBATING" ||
                            b.state === "SANDBOX_MATURING"
                        ),
                        nextLabel: "To Standby →",
                        nextState: "STANDBY_READY" as const,
                      },
                      {
                        key: "standby",
                        title: "Standby Pool",
                        badgeColor: "#475569",
                        badgeBg: "rgba(100, 116, 139, 0.14)",
                        bees: colonyBees.filter(
                          (b) => b.state === "STANDBY_READY"
                        ),
                        nextLabel: "To Garden →",
                        nextState: "ACTIVE_EXTERNAL" as const,
                      },
                      {
                        key: "active",
                        title: "In Field",
                        badgeColor: "#005A3C",
                        badgeBg: "rgba(0, 122, 83, 0.12)",
                        bees: colonyBees.filter(
                          (b) => b.state === "ACTIVE_EXTERNAL"
                        ),
                        nextLabel: "To Recovery →",
                        nextState: "QUARANTINED" as const,
                      },
                      {
                        key: "recovery",
                        title: "Recovery",
                        badgeColor: "#9A3412",
                        badgeBg: "rgba(234, 88, 12, 0.12)",
                        bees: colonyBees.filter(
                          (b) => b.state === "QUARANTINED"
                        ),
                        nextLabel: "To Standby →",
                        nextState: "STANDBY_READY" as const,
                      },
                    ] as const
                  ).map((col) => (
                    <div
                      key={col.key}
                      style={{
                        background: "#FAF9F5",
                        border: "1px solid var(--line)",
                        borderRadius: 12,
                        padding: 12,
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                        minHeight: 220,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          paddingBottom: 8,
                          borderBottom: "1px solid var(--line)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          {col.title}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: col.badgeBg,
                            color: col.badgeColor,
                          }}
                        >
                          {col.bees.length}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        {col.bees.map((bee) => (
                          <div
                            key={bee.id}
                            style={{
                              background: "#FFFFFF",
                              border: "1px solid var(--line)",
                              borderRadius: 10,
                              padding: "10px 11px",
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 6,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 7,
                                }}
                              >
                                <ScoutBeeGlyph
                                  size={20}
                                  mood={
                                    bee.state === "QUARANTINED"
                                      ? "sleepy"
                                      : "focused"
                                  }
                                  carryingPollen={bee.carryingPollen}
                                />
                                <span
                                  style={{
                                    fontWeight: 700,
                                    fontSize: 13,
                                    color: "var(--ink)",
                                  }}
                                >
                                  {bee.name}
                                </span>
                              </div>
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  color: col.badgeColor,
                                  background: col.badgeBg,
                                  padding: "2px 6px",
                                  borderRadius: 6,
                                }}
                              >
                                {bee.state === "ACTIVE_EXTERNAL"
                                  ? bee.jitter.toUpperCase()
                                  : `Day ${bee.daysAlive}`}
                              </span>
                            </div>

                            <div
                              style={{
                                fontSize: 11.5,
                                color: "var(--ink2)",
                                lineHeight: 1.35,
                              }}
                            >
                              {bee.activity}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                handleTransitionBeeState(bee.id, col.nextState)
                              }
                              style={{
                                marginTop: 2,
                                alignSelf: "flex-start",
                                fontSize: 11,
                                fontWeight: 700,
                                color: "var(--accent-ink)",
                                background: "rgba(0, 122, 83, 0.08)",
                                border: "1px solid rgba(0, 122, 83, 0.18)",
                                borderRadius: 6,
                                padding: "3px 8px",
                                cursor: "pointer",
                              }}
                            >
                              {col.nextLabel}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* ================================================================
              HIVE -> 2. SWARM (ACTIVE & STANDBY SCOUTS + FIELD JOURNAL)
              ================================================================ */}
          {route.macro === "hive" && route.sub === "swarm" && (
            <>
              <div className="hf-screen-header">
                <h1 className="hf-display-title">Swarm</h1>
              </div>

              <section className="hf-gallery-shell">
                <div
                  className="hf-gallery-grid"
                  style={{
                    gridTemplateColumns: "repeat(auto-fill, minmax(265px, 1fr))",
                  }}
                >
                  {swarmBees.map((bee) => (
                    <div key={bee.id} className="hf-discovery-card">
                      <BeeHabitatMiniCanvas bee={bee} />

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginTop: 4,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 15 }}>
                          {bee.name} · {bee.role}
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: "var(--accent-ink)",
                          }}
                        >
                          {bee.healthLabel}
                        </span>
                      </div>

                      <div style={{ fontSize: 12.5, color: "var(--ink2)" }}>
                        {bee.activity}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginTop: 6,
                          paddingTop: 8,
                          borderTop: "1px solid var(--line)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            color: "var(--ink3)",
                            fontWeight: 600,
                          }}
                        >
                          Day {bee.daysAlive}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleTransitionBeeState(bee.id, "QUARANTINED")
                          }
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: "#9A3412",
                            background: "rgba(234, 88, 12, 0.10)",
                            border: "1px solid rgba(234, 88, 12, 0.22)",
                            borderRadius: 6,
                            padding: "3px 8px",
                            cursor: "pointer",
                          }}
                        >
                          Recovery →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* FIELD JOURNAL */}
                <div
                  className="hf-composer-card"
                  style={{ marginTop: 8, gap: 12 }}
                >
                  <div className="hf-card-section-header">
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      <ScoutBeeGlyph size={20} mood="focused" />
                      <span className="hf-section-title">Field Journal</span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    {swarmBees.map((bee, idx) => {
                      const isField = bee.state === "ACTIVE_EXTERNAL";
                      const jitterLabel = isField
                        ? bee.jitter === "reading"
                          ? "READING"
                          : bee.jitter === "thinking"
                          ? "THINKING..."
                          : "COMPOSING▋"
                        : "STANDBY";
                      return (
                        <div
                          key={bee.id}
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "140px 130px 150px minmax(200px, 1fr) 70px",
                            alignItems: "center",
                            gap: 12,
                            padding: "10px 14px",
                            borderRadius: 10,
                            background: "#FAF9F5",
                            border: "1px solid var(--line)",
                            fontSize: 12.5,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontWeight: 700,
                              color: "var(--ink)",
                            }}
                          >
                            <ScoutBeeGlyph
                              size={18}
                              mood="focused"
                              carryingPollen={bee.carryingPollen}
                            />
                            <span>{bee.name}</span>
                          </div>

                          <div>
                            <span
                              style={{
                                display: "inline-block",
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: "3px 8px",
                                borderRadius: 999,
                                background: isField
                                  ? "rgba(0, 122, 83, 0.12)"
                                  : "rgba(100, 116, 139, 0.14)",
                                color: isField ? "#005A3C" : "#475569",
                              }}
                            >
                              {jitterLabel}
                            </span>
                          </div>

                          <div
                            style={{
                              fontWeight: 600,
                              color: "var(--ink)",
                            }}
                          >
                            {bee.activity}
                          </div>

                          <div style={{ color: "var(--ink2)" }}>
                            {bee.lastMessage}
                          </div>

                          <div
                            style={{
                              textAlign: "right",
                              fontSize: 11,
                              color: "var(--ink3)",
                              fontFamily: "var(--font-mono, monospace)",
                            }}
                          >
                            17:4{idx + 2}:1{idx}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            </>
          )}

          {/* ================================================================
              HIVE -> 3. INCUBATOR (3-PHASE KANBAN + CHECKLISTS + ADULT RENEWAL)
              ================================================================ */}
          {route.macro === "hive" && route.sub === "incubator" && (
            <>
              <div
                className="hf-screen-header"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <h1 className="hf-display-title">Incubator</h1>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="hf-chip"
                    onClick={() => setShowIncubateForm((prev) => !prev)}
                    style={{ fontWeight: 700 }}
                  >
                    {showIncubateForm ? "Close" : "+ Incubate"}
                  </button>
                </div>
              </div>

              {showIncubateForm && (
                <form
                  onSubmit={handleIncubateNewBee}
                  className="hf-composer-card"
                  style={{ maxWidth: 560, marginBottom: 16 }}
                >
                  <div className="hf-field-group">
                    <label className="hf-field-label" htmlFor="bee-name-input">
                      Scout Name
                    </label>
                    <input
                      id="bee-name-input"
                      type="text"
                      className="hf-clean-input"
                      value={newBeeName}
                      onChange={(e) => setNewBeeName(e.target.value)}
                      placeholder="Honey, Sol, Cora, Lia..."
                      required
                    />
                  </div>

                  <div className="hf-seq-strip">
                    <div className="hf-seq-head">
                      <span className="hf-seq-title">Temperament</span>
                    </div>

                    <div
                      className="hf-squad-row"
                      style={{
                        gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                      }}
                    >
                      {(
                        ["Explorer", "Direct", "Auditor", "Coupons"] as const
                      ).map((temp) => (
                        <button
                          key={temp}
                          type="button"
                          className={`hf-seq-tile ${
                            newBeeTemperament === temp ? "is-filled" : ""
                          }`}
                          onClick={() => setNewBeeTemperament(temp)}
                        >
                          <strong>{temp}</strong>
                        </button>
                      ))}
                    </div>
                  </div>

                  <button type="submit" className="hf-cta-btn">
                    Start Cocoon
                  </button>
                </form>
              )}

              {/* 3-PHASE INCUBATOR KANBAN (2-WORD TITLES MAX) */}
              <section
                className="hf-gallery-shell"
                aria-label="Incubator Kanban"
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, minmax(290px, 1fr))",
                    gap: 14,
                    alignItems: "start",
                  }}
                >
                  {(
                    [
                      {
                        state: "INCUBATING" as const,
                        phaseTitle: "Wax Cocoon",
                        accentColor: "#B45309",
                        accentBg: "rgba(245, 184, 46, 0.15)",
                        nextState: "SANDBOX_MATURING" as const,
                        actionLabel: "To Warmup →",
                      },
                      {
                        state: "SANDBOX_MATURING" as const,
                        phaseTitle: "Sandbox Warmup",
                        accentColor: "#005A3C",
                        accentBg: "rgba(0, 122, 83, 0.12)",
                        nextState: "STANDBY_READY" as const,
                        actionLabel: "To Swarm →",
                      },
                      {
                        state: "QUARANTINED" as const,
                        phaseTitle: "Adult Recovery",
                        accentColor: "#9A3412",
                        accentBg: "rgba(234, 88, 12, 0.12)",
                        nextState: "STANDBY_READY" as const,
                        actionLabel: "To Swarm →",
                      },
                    ] as const
                  ).map((phase) => {
                    const phaseBees = incubatorBees.filter(
                      (b) => b.state === phase.state
                    );
                    return (
                      <div
                        key={phase.state}
                        style={{
                          background: "#FAF9F5",
                          border: "1px solid var(--line)",
                          borderRadius: 14,
                          padding: 14,
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            paddingBottom: 10,
                            borderBottom: "1px solid var(--line)",
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: 13.5,
                              color: "var(--ink)",
                            }}
                          >
                            {phase.phaseTitle}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: phase.accentBg,
                              color: phase.accentColor,
                            }}
                          >
                            {phaseBees.length}
                          </span>
                        </div>

                        {phaseBees.map((bee) => {
                          const checklist =
                            beeChecklists[bee.id] ??
                            DEFAULT_CHECKLISTS_BY_STATE[phase.state];
                          const completedCount = checklist.filter(
                            (c) => c.done
                          ).length;
                          return (
                            <div
                              key={bee.id}
                              className="hf-discovery-card"
                              style={{ margin: 0 }}
                            >
                              <BeeHabitatMiniCanvas bee={bee} />

                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  marginTop: 4,
                                }}
                              >
                                <div style={{ fontWeight: 700, fontSize: 15 }}>
                                  {bee.name} · {bee.role}
                                </div>
                                <span
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: phase.accentColor,
                                    background: phase.accentBg,
                                    padding: "2px 8px",
                                    borderRadius: 999,
                                  }}
                                >
                                  {phase.state === "QUARANTINED"
                                    ? `Day ${bee.daysAlive}`
                                    : bee.healthLabel}
                                </span>
                              </div>

                              {/* Checklist inside the card */}
                              <div
                                style={{
                                  marginTop: 6,
                                  paddingTop: 8,
                                  borderTop: "1px solid var(--line)",
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 6,
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "var(--ink3)",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.04em",
                                  }}
                                >
                                  <span>Checklist</span>
                                  <span>
                                    {completedCount}/{checklist.length}
                                  </span>
                                </div>

                                {checklist.map((item) => (
                                  <label
                                    key={item.id}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 8,
                                      fontSize: 12,
                                      color: item.done
                                        ? "var(--ink)"
                                        : "var(--ink2)",
                                      cursor: "pointer",
                                      userSelect: "none",
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={item.done}
                                      onChange={() =>
                                        handleToggleChecklistItem(
                                          bee.id,
                                          item.id,
                                          phase.state
                                        )
                                      }
                                      style={{
                                        accentColor: "#007A53",
                                        width: 14,
                                        height: 14,
                                        cursor: "pointer",
                                      }}
                                    />
                                    <span
                                      style={{
                                        fontWeight: item.done ? 600 : 400,
                                      }}
                                    >
                                      {item.label}
                                    </span>
                                  </label>
                                ))}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  handleTransitionBeeState(
                                    bee.id,
                                    phase.nextState
                                  )
                                }
                                style={{
                                  marginTop: 6,
                                  width: "100%",
                                  padding: "7px 10px",
                                  borderRadius: 8,
                                  border: "1px solid rgba(0, 122, 83, 0.24)",
                                  background: "rgba(0, 122, 83, 0.09)",
                                  color: "var(--accent-ink)",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                {phase.actionLabel}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* ================================================================
              GARDENS -> + NEW GARDEN (SETUP & APPEND TO GARDENS LIST)
              ================================================================ */}
          {route.macro === "gardens" && route.sub === "new" && (
            <>
              <div className="hf-screen-header">
                <h1 className="hf-display-title">New Garden</h1>
              </div>

              <form
                onSubmit={(e) => void handleCreateGarden(e)}
                className="hf-composer-card"
                style={{ maxWidth: 580 }}
              >
                <div className="hf-field-group">
                  <label className="hf-field-label" htmlFor="garden-name-input">
                    Garden Name
                  </label>
                  <input
                    id="garden-name-input"
                    type="text"
                    className="hf-clean-input"
                    value={newGardenName}
                    onChange={(e) => setNewGardenName(e.target.value)}
                    placeholder="Storefront, Support, Checkout..."
                    required
                  />
                </div>

                <div className="hf-field-group">
                  <label
                    className="hf-field-label"
                    htmlFor="garden-access-input"
                  >
                    Access Channel
                  </label>
                  <input
                    id="garden-access-input"
                    type="text"
                    className="hf-clean-input"
                    value={newGardenAccess}
                    onChange={(e) => setNewGardenAccess(e.target.value)}
                    placeholder="WhatsApp number, @handle, or endpoint"
                    required
                  />
                </div>

                <div className="hf-field-group">
                  <label className="hf-field-label">Swarm Mission</label>
                  <div className="hf-prompt-well" style={{ minHeight: 165 }}>
                    <textarea
                      className="hf-prompt-textarea"
                      style={{ minHeight: 105 }}
                      value={newGardenMission}
                      onChange={(e) => setNewGardenMission(e.target.value)}
                      placeholder="What should the scouts map in this garden?"
                    />

                    <div className="hf-prompt-chips">
                      <div className="hf-chips-left">
                        <button
                          type="button"
                          className="hf-chip"
                          onClick={() =>
                            setNewGardenMission(
                              "Map all stages until purchase completion and verify saved bag items."
                            )
                          }
                        >
                          Checkout stages
                        </button>
                        <button
                          type="button"
                          className="hf-chip"
                          onClick={() =>
                            setNewGardenMission(
                              "Verify discount coupon eligibility rules and per-CPF limits."
                            )
                          }
                        >
                          Coupon rules
                        </button>
                        <button
                          type="button"
                          className="hf-chip"
                          onClick={() =>
                            setNewGardenMission(
                              "Test home delivery vs. in-store pickup options and post-order tracking."
                            )
                          }
                        >
                          Delivery options
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="hf-seq-strip">
                  <div className="hf-seq-head">
                    <span className="hf-seq-title">Active Scouts</span>
                  </div>

                  <div className="hf-squad-row">
                    {([3, 5, 8] as const).map((num) => (
                      <button
                        key={num}
                        type="button"
                        className={`hf-seq-tile ${
                          newGardenBeeCount === num ? "is-filled" : ""
                        }`}
                        onClick={() => setNewGardenBeeCount(num)}
                      >
                        <strong>{num} scouts</strong>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="hf-cta-btn"
                  disabled={creatingGarden}
                >
                  {creatingGarden ? "Creating..." : "Create Garden"}
                </button>
              </form>
            </>
          )}

          {/* ================================================================
              GARDENS -> SELECTED GARDEN (PIXEL ART CANVAS + FIELD JOURNAL)
              ================================================================ */}
          {route.macro === "gardens" && route.sub !== "new" && (
            <>
              <div
                className="hf-screen-header"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
                  <h1 className="hf-display-title">{activeGarden.name}</h1>
                  <span
                    style={{
                      fontSize: 13,
                      color: "var(--ink2)",
                      fontWeight: 500,
                    }}
                  >
                    {activeGarden.accessChannel}
                  </span>
                </div>
              </div>

              <section className="hf-gallery-shell">
                <GardenInteractivePixelCanvas
                  mode="missao"
                  flowers={activeGarden.flowers}
                  bees={activeGardenBees}
                  selectedBeeId={selectedBee.id}
                  selectedFlowerId={selectedFlower.id}
                  onSelectBee={(beeId) => {
                    setSelectedBeeId(beeId);
                    const found = activeGardenBees.find((b) => b.id === beeId);
                    if (found) setSelectedFlowerId(found.flowerId);
                  }}
                  onSelectFlower={(flowerId) => setSelectedFlowerId(flowerId)}
                />

                {/* FIELD JOURNAL */}
                <div
                  className="hf-composer-card"
                  style={{ marginTop: 4, gap: 12 }}
                >
                  <div className="hf-card-section-header">
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      <BotanicalFlowerGlyph
                        size={18}
                        variant="search"
                        mapped
                      />
                      <span className="hf-section-title">Field Journal</span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    {activeGardenBees.map((bee) => {
                      const fl =
                        activeGarden.flowers.find(
                          (f) => f.id === bee.flowerId
                        ) ?? activeGarden.flowers[0];
                      const isMapped = fl.status === "descoberto";
                      const missionBadge =
                        bee.state === "STANDBY_READY"
                          ? "STANDBY"
                          : isMapped
                          ? "MAPPED"
                          : bee.carryingPollen
                          ? "COLLECTING"
                          : "VERIFYING";
                      return (
                        <div
                          key={bee.id}
                          onClick={() => {
                            setSelectedBeeId(bee.id);
                            setSelectedFlowerId(fl.id);
                          }}
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "135px 145px 130px minmax(220px, 1fr)",
                            alignItems: "center",
                            gap: 12,
                            padding: "11px 14px",
                            borderRadius: 10,
                            background:
                              bee.id === selectedBee.id
                                ? "rgba(0, 122, 83, 0.06)"
                                : "#FAF9F5",
                            border:
                              bee.id === selectedBee.id
                                ? "1.5px solid rgba(0, 122, 83, 0.35)"
                                : "1px solid var(--line)",
                            fontSize: 12.5,
                            cursor: "pointer",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontWeight: 700,
                              color: "var(--ink)",
                            }}
                          >
                            <ScoutBeeGlyph
                              size={19}
                              mood="focused"
                              carryingPollen={bee.carryingPollen}
                            />
                            <div>
                              <div>{bee.name}</div>
                              <div
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 500,
                                  color: "var(--ink3)",
                                }}
                              >
                                {bee.role}
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              fontWeight: 700,
                              color: "var(--ink)",
                            }}
                          >
                            {fl.name}
                          </div>

                          <div>
                            <span
                              style={{
                                display: "inline-block",
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: "3px 8px",
                                borderRadius: 999,
                                background: isMapped
                                  ? "rgba(0, 122, 83, 0.12)"
                                  : "rgba(245, 184, 46, 0.18)",
                                color: isMapped ? "#005A3C" : "#B45309",
                              }}
                            >
                              {missionBadge}
                            </span>
                          </div>

                          <div
                            style={{
                              color: "var(--ink2)",
                              lineHeight: 1.35,
                            }}
                          >
                            {fl.summary}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
};
