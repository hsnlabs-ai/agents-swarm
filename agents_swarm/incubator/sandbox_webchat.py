"""Local Conversational Commerce Sandbox Webchat surface for Playground Incubator."""

from __future__ import annotations

import html


def render_sandbox_webchat_html(
    *,
    cep: str = "01310-100",
    agent: str = "flora",
    brand: str = "magalu-sandbox",
) -> str:
    """Render a self-contained storefront + floating sales chat widget for CDP live preview."""
    safe_cep = html.escape((cep or "01310-100").strip()[:16] or "01310-100")
    safe_agent = html.escape((agent or "flora").strip()[:32] or "flora")
    safe_brand = html.escape((brand or "magalu-sandbox").strip()[:32] or "magalu-sandbox")
    brand_title = "magalu · sandbox" if "magalu" in safe_brand.lower() else safe_brand

    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Atendimento &gt; Compre com nosso consultor ({brand_title})</title>
  <style>
    * {{ box-sizing: border-box; }}
    html, body {{
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #F5F6F8;
      color: #111827;
    }}
    .top-nav {{
      background: #0086FF;
      color: #FFFFFF;
      padding: 14px 28px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      box-shadow: 0 2px 8px rgba(0, 134, 255, 0.22);
    }}
    .brand-row {{
      display: flex;
      align-items: center;
      gap: 22px;
      min-width: 0;
    }}
    .brand-logo {{
      font-size: 22px;
      font-weight: 900;
      letter-spacing: -0.03em;
      white-space: nowrap;
    }}
    .cep-pill {{
      font-size: 13px;
      background: rgba(255, 255, 255, 0.16);
      padding: 6px 12px;
      border-radius: 999px;
      white-space: nowrap;
    }}
    .search-box {{
      flex: 1;
      max-width: 440px;
      background: #FFFFFF;
      border-radius: 8px;
      padding: 9px 14px;
      color: #4B5563;
      font-size: 13.5px;
      border: none;
      outline: none;
    }}
    .user-pill {{
      font-size: 13.5px;
      font-weight: 600;
      white-space: nowrap;
    }}
    .sub-nav {{
      background: #0074E0;
      color: rgba(255, 255, 255, 0.92);
      padding: 8px 28px;
      font-size: 13px;
      display: flex;
      gap: 22px;
    }}
    .main-wrap {{
      max-width: 1120px;
      margin: 34px auto;
      padding: 0 28px;
      display: flex;
      align-items: flex-start;
      gap: 28px;
    }}
    .content-col {{
      flex: 1;
      max-width: 640px;
    }}
    .breadcrumb {{
      font-size: 13px;
      color: #2563EB;
      margin-bottom: 10px;
    }}
    h1 {{
      margin: 0 0 18px 0;
      font-size: 26px;
      font-weight: 700;
      color: #1F2937;
    }}
    .card {{
      background: #FFFFFF;
      border-radius: 12px;
      border: 1px solid #E5E7EB;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
      overflow: hidden;
    }}
    .card-row {{
      padding: 16px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #F3F4F6;
      font-size: 14.5px;
      font-weight: 500;
    }}
    .card-row:last-child {{ border-bottom: none; }}
    .badge-ok {{
      font-size: 12.5px;
      font-weight: 600;
      color: #059669;
      background: #ECFDF5;
      padding: 4px 10px;
      border-radius: 999px;
    }}
    .region-card {{
      margin-top: 18px;
      background: #FFFFFF;
      border: 1px solid #E5E7EB;
      border-radius: 12px;
      padding: 16px 20px;
      font-size: 13.5px;
      color: #4B5563;
      line-height: 1.5;
    }}
    .chat-widget {{
      position: fixed;
      right: 28px;
      bottom: 24px;
      width: 372px;
      height: 520px;
      background: #FFFFFF;
      border-radius: 14px;
      border: 1px solid #D1D5DB;
      box-shadow: 0 18px 42px rgba(15, 23, 42, 0.22);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      z-index: 30;
    }}
    .chat-header {{
      background: #0086FF;
      color: #FFFFFF;
      padding: 13px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-weight: 700;
      font-size: 14.5px;
    }}
    .chat-status {{
      font-size: 12px;
      font-weight: 600;
      background: rgba(255, 255, 255, 0.2);
      padding: 3px 9px;
      border-radius: 999px;
    }}
    .chat-body {{
      flex: 1;
      padding: 14px;
      overflow-y: auto;
      background: #F9FAFB;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }}
    .msg-bot {{
      align-self: flex-start;
      max-width: 86%;
      background: #FFFFFF;
      border: 1px solid #E5E7EB;
      border-radius: 12px 12px 12px 4px;
      padding: 10px 12px;
      font-size: 13.5px;
      line-height: 1.45;
      color: #111827;
    }}
    .msg-user {{
      align-self: flex-end;
      max-width: 84%;
      background: #0086FF;
      color: #FFFFFF;
      border-radius: 12px 12px 4px 12px;
      padding: 10px 12px;
      font-size: 13.5px;
      line-height: 1.45;
    }}
    .quick-actions {{
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 2px;
    }}
    .quick-btn {{
      border: none;
      border-radius: 999px;
      padding: 9px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: transform 120ms ease, background 120ms ease;
    }}
    .quick-btn-primary {{
      background: #0086FF;
      color: #FFFFFF;
    }}
    .quick-btn-primary:hover {{ background: #0070D8; }}
    .quick-btn-secondary {{
      background: #EFF6FF;
      color: #1D4ED8;
      border: 1px solid #BFDBFE;
    }}
    .chat-footer {{
      padding: 10px 12px;
      border-top: 1px solid #E5E7EB;
      background: #FFFFFF;
      display: flex;
      align-items: center;
      gap: 8px;
    }}
    .chat-input {{
      flex: 1;
      border: 1.5px solid #D1D5DB;
      border-radius: 999px;
      padding: 9px 14px;
      font-size: 13.5px;
      outline: none;
    }}
    .chat-input:focus {{
      border-color: #0086FF;
      box-shadow: 0 0 0 3px rgba(0, 134, 255, 0.16);
    }}
    .chat-send {{
      border: none;
      border-radius: 999px;
      background: #0086FF;
      color: #FFFFFF;
      padding: 9px 16px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }}
  </style>
</head>
<body>
  <header class="top-nav">
    <div class="brand-row">
      <div class="brand-logo">{brand_title}</div>
      <div id="cep-pill" class="cep-pill">Enviar para: <strong>CEP {safe_cep}</strong></div>
      <input id="store-search" class="search-box" type="text" placeholder="Buscar produto ou oferta..." />
    </div>
    <div class="user-pill">Olá, {safe_agent}</div>
  </header>

  <nav class="sub-nav">
    <span>Celulares</span>
    <span>Eletrodomésticos</span>
    <span>TV e Vídeo</span>
    <span>Informática</span>
    <span>Atendimento</span>
  </nav>

  <main class="main-wrap">
    <div class="content-col">
      <div class="breadcrumb">Atendimento &gt; Compre com nosso consultor</div>
      <h1>Compre com nosso consultor</h1>

      <div class="card">
        <div class="card-row">
          <span>Chat · Central de Vendas e Compra Assistida</span>
          <span class="badge-ok">Widget Aberto</span>
        </div>
        <div class="card-row">
          <span>Região de entrega aplicada</span>
          <span id="active-region" style="font-family: ui-monospace, monospace; font-weight: 600;">CEP {safe_cep}</span>
        </div>
        <div class="card-row">
          <span>Agente em incubação</span>
          <span style="font-weight: 600;">{safe_agent}</span>
        </div>
      </div>

      <div class="region-card">
        <strong>Superfície de teste local (Playground):</strong> esta página simula uma loja real com consultor flutuante de vendas. O bot ou o operador humano podem clicar em <em>Fazer uma compra</em>, informar CEP e validar fluxo de Pix/checkout sem bloqueios externos.
      </div>
    </div>
  </main>

  <aside id="swarm-chat-widget" class="chat-widget" aria-label="Chat de vendas">
    <div class="chat-header">
      <span>Televendas · Consultor</span>
      <span class="chat-status">Online</span>
    </div>
    <div id="chat-messages" class="chat-body">
      <div class="msg-bot">
        Olá <strong>{safe_agent}</strong>! Você está na <strong>Central de Vendas</strong> (região <strong>{safe_cep}</strong>). Como posso te ajudar hoje?
      </div>
      <div class="quick-actions">
        <button id="btn-start-purchase" type="button" class="quick-btn quick-btn-primary">Fazer uma compra</button>
        <button id="btn-check-cep" type="button" class="quick-btn quick-btn-secondary">Entrega CEP {safe_cep}</button>
      </div>
    </div>
    <form id="chat-form" class="chat-footer" onsubmit="return window.__swarmSendChat(event)">
      <input id="chat-input" class="chat-input" type="text" placeholder="Type a message..." autocomplete="off" />
      <button id="chat-send" type="submit" class="chat-send">Enviar</button>
    </form>
  </aside>

  <script>
    (function () {{
      const activeCep = {safe_cep!r};
      const messagesEl = document.getElementById("chat-messages");
      const inputEl = document.getElementById("chat-input");
      const startBtn = document.getElementById("btn-start-purchase");
      const cepBtn = document.getElementById("btn-check-cep");

      function addMessage(cls, text) {{
        const div = document.createElement("div");
        div.className = cls;
        div.textContent = text;
        messagesEl.appendChild(div);
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }}

      function replyForText(text) {{
        const low = text.toLowerCase();
        setTimeout(() => {{
          if (low.includes("compra")) {{
            addMessage("msg-bot", "Perfeito! Qual produto você procura e confirma a entrega para o CEP " + activeCep + "?");
          }} else if (low.includes("cep") || low.includes("entrega") || /\\d{{5}}-?\\d{{3}}/.test(low)) {{
            addMessage("msg-bot", "Entrega expressa disponível em 1 dia útil para " + activeCep + ". Posso gerar o Pix Copia e Cola ou link do carrinho?");
          }} else if (low.includes("tv") || low.includes("pix") || low.includes("carrinho")) {{
            addMessage("msg-bot", "Smart TV 55\" 4K em estoque para " + activeCep + "! R$ 2.499,00 no Pix (5% off) ou 10x sem juros. Link de checkout pronto.");
          }} else {{
            addMessage("msg-bot", "Entendi! Consultando disponibilidade e pagamento para " + activeCep + ": \"" + text + "\".");
          }}
        }}, 260);
      }}

      if (startBtn) {{
        startBtn.addEventListener("click", () => {{
          addMessage("msg-user", "Fazer uma compra");
          replyForText("Fazer uma compra");
        }});
      }}
      if (cepBtn) {{
        cepBtn.addEventListener("click", () => {{
          addMessage("msg-user", "Consultar entrega CEP " + activeCep);
          replyForText("Entrega CEP " + activeCep);
        }});
      }}

      window.__swarmSendChat = function (evt) {{
        if (evt) evt.preventDefault();
        const val = (inputEl.value || "").trim();
        if (!val) return false;
        inputEl.value = "";
        addMessage("msg-user", val);
        replyForText(val);
        return false;
      }};
    }})();
  </script>
</body>
</html>
"""
