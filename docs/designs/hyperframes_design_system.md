# HyperFrames Design System — Agents Swarm Edition

Este documento consolida a engenharia reversa direta do pacote `/Applications/HyperFrames.app/Contents/Resources/app.asar` (`src-CNcb9WqD.css`, `index-CopQMvlp.css`, `frameyPill-CLbQZQ8e.css`, `bannerFrame-DamPFKM3.js`, `src-oDwiL0Uk.js` e `hyperframesMark-CBzA80Um.js`) aplicada às **5 telas clicáveis** do **Agents Swarm**.

---

## 1. Tokens de Cor (`[data-chrome="paper"]`)

Extraídos literalmente de `src-CNcb9WqD.css`:

| Token CSS | Valor Original HyperFrames | Papel no Agents Swarm |
| :--- | :--- | :--- |
| `--paper` | `#f2f0ed` | Fundo quente de papel em toda a janela da aplicação |
| `--card` | `oklch(98.7% .005 70)` (`#faf9f7`) | Superfície de cartões secundários e painéis |
| `--raised` / `--field` | `oklch(100% 0 70)` (`#ffffff`) | Cartão principal do Composer, inputs e modais |
| `--bubble` | `oklch(94.9% .005 70)` (`#efede9`) | Pílulas de contexto, chips e track de abas |
| `--ink` | `oklch(20.5% .003 70)` (`#171615`) | Títulos (`Make something.`, `COMPUTER USE`) e texto primário |
| `--ink2` | `oklch(40.3% .003 70)` (`#494744`) | Subtítulos curtos e rótulos de abas inativas |
| `--ink3` | `oklch(50.3% .003 70)` (`#666460`) | Metadados de rodapé (`Created Oct 28 · edited 3d ago`) |
| `--line` | `oklch(20.5% .003 70 / .08)` | Bordas hairline de 1px em cartões e divisores |
| `--line-strong` | `oklch(20.5% .003 70 / .15)` | Bordas tracejadas (`Your cuts`) e inputs |
| `--accent-fill` | `oklch(53.6% .114 164)` (`#007a53`) | Botão CTA primário (`Let's go` / `Update the app`) |
| `--agent` | `#3ce6ac` | Cursor vivo (`Framey` / Abelha Rainha) e anel de clique (`ripple`) |
| `--scout-gold` | `#f5a126` | Variante dourada do cursor `Framey` para Scouts no Jardim |
| `--danger` | `oklch(56% .19 25)` (`#dc3c2a`) | Alerta crítico e `/panic` |

---

## 2. Tipografia Original (`frontend/public/fonts/`)

Arquivos `.woff2` extraídos de `/renderer/desktop-static/`:
- **UI & Corpo (`--font-sans`)**: `TT Norms Pro` (`400`, `500`, `600`, `700`) + `Inter-Variable.woff2`.
- **Headline Hero (`Make something.`)**: `InterDisplay-Variable.woff2` / `TT Norms Pro Bold` (`font-size: 40px`, `font-weight: 800`, `letter-spacing: -0.04em`).
- **Banner Condensed (`COMPUTER USE`)**: `InterTight-900.woff2` (`font-weight: 900`, `letter-spacing: -0.045em`, caixa alta condensada).

---

## 3. Geometria & Física do Cursor (`Framey` / `bannerFrame-DamPFKM3.js`)

- **Geometria SVG Exata (`src-oDwiL0Uk.js`)**:
  - Triângulo arredondado: `d="M77.55 48.44 L122.77 65.85 L99.3 89.41 Z"`
  - Borda externa branca: `stroke="#fff" stroke-width="24" stroke-linejoin="round"`
  - Corpo interno: `fill="var(--agent)" stroke="var(--agent)" stroke-width="19" stroke-linejoin="round"`
  - Globo ocular: `<circle cx="111.6" cy="68.2" r="11.5" fill="#fff" />`
  - Expressões de pupila (`translate(111.6, 68.2)`):
    - `dashes` (Rainha): `M-2.6 -2 V2 M2.6 -2 V2`
    - `dots` (Scouts ativos): dois círculos `cx="-2.8"` e `cx="2.8"`, `r="1.9"`
    - `sleepy` (Cooldown/Repouso): `M-5 0 q2.4 3 4.8 0 M0.4 0 q2.4 3 4.8 0`
- **Física de Movimento (`bannerFrame-DamPFKM3.js`)**:
  - Trajetória Bézier Cúbica (`ARC = { handle: 0.3, size: 0.16, flow: 0.15 }`).
  - Perfil de velocidade Minimum-Jerk: $t^3(10 - 15t + 6t^2)$ com *follow-through bump* (`0.016` em `peak = 0.82`).
  - Lei de Fitts: $\text{glideMs}(d, w) = \text{clamp}(1.1 \times (150 + 120 \log_2(d/w + 1)), 300, 1000)$.
  - Inclinação dinâmica até `40deg` (`MAX_LEAN`) e anel concêntrico no clique (`RIPPLE_SECONDS = 0.52`).

---

## 4. Diagramação Ultra-Clean (5 Telas Clicáveis)

1. **Shell Fixo**:
   - Barra superior de `38px` com semáforo macOS, setas `← →`, toggle de sidebar e link discreto à direita (`Talk to the Queen`).
   - Rail lateral esquerdo de `52px` com o logo `<>` mint do HyperFrames no topo, ícones das 5 telas no centro (com fundo ativo `34px × 34px` arredondado) e utilitários na base.
2. **Regra de Densidade de Texto**:
   - Proibido parágrafos longos ou blocos de telemetria verbosos.
   - Cartões de galeria exibem **apenas 1 canvas visual (16:10)** + **título de 1 linha (13px bold)** + **subtítulo de 1 linha (11.5px muted)**.
3. **As 5 Telas**:
   - **Tela 1 (`🏠` Home — `Make something.` / Mission Control da Rainha)**: Coluna esquerda com o Composer Card (`Make` | `Reference` | `Script`, prompt limpo, chips inferiores, `Your cuts (optional)` com 4 slots tracejados, botão verde `#007a53` `Let's go` e cursor `Framey` repousando na quina inferior direita); Coluna direita com o banner interativo `COMPUTER USE` (onde o cursor da Rainha clica e digita ao vivo com anel mint e pílulas `Typed` / `Dragged`) + galeria 2×2 (`Your Gardens` / `Remix Inspiration`) com previews visuais animados.
   - **Tela 2 (`🗺️` Visão Total da Colmeia)**: Galeria visual 2×2 do Grafo 4D em Y (`Evolução de Rotas em Y`), Hexágonos de Estigmergia, Pool SQLite WAL e Saturação de Esponja.
   - **Tela 3 (`⚙️` Setup da Missão)**: Composer expandido para calibrar o esquadrão cirúrgico (`3–10` Scouts), cortes de escopo e disparo imediato.
   - **Tela 4 (`🥚` Incubadora 1:1:1)**: Grid visual limpo dos números Baileys maturados (Tríade `wa_id` + Signal + ASN `/24`).
   - **Tela 5 (`🌻` Jardins de Scouts)**: Canvas interativo estilo SimAnt (`Sandbox Garden` | `External Garden`) onde os cursores `Framey` dos Scouts (`S1..S5`) voam em arcos Bézier entre as flores sem poluição textual.
