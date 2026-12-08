function el(tag, props, ...filhos) { const e = Object.assign(document.createElement(tag), props || {}); filhos.forEach(f => e.append(f)); return e; }
function rotulo(st) {
  if (!st) return el("span", { className: "outro", textContent: "aguardando" });
  if (st.estado === "ok") return el("span", { className: "ok", textContent: "● logado" + (st.autoLogin === "entrou sozinho" ? " (entrou sozinho)" : "") });
  if (st.estado === "caiu") return st.jaLogou ? el("span", { className: "caiu", textContent: "● caiu — entrar de novo" + (st.autoLogin && st.autoLogin.startsWith("parou") ? " (" + st.autoLogin + ")" : "") }) : el("span", { className: "outro", textContent: "● não logado aqui" });
  return el("span", { className: "outro", textContent: "● " + st.estado });
}
async function desenhar() {
  const { empresa, sites, status } = await a8Ler();
  const f = document.getElementById("faixa");
  f.textContent = (empresa.nome ? "Chrome da " + empresa.nome : "A8 Extensão — defina a empresa em Configurar") + " · v" + chrome.runtime.getManifest().version;
  f.style.background = empresa.cor || "#5D4037";
  const t = document.getElementById("lista"); t.textContent = "";
  const ativos = sites.filter(s => s.ativo);
  if (!ativos.length) t.append(el("tr", {}, el("td", { className: "outro", textContent: "Nenhum portal ativo. Use Configurar." })));
  ativos.forEach(s => {
    const st = status[s.url]; const h = st && st.quando ? new Date(st.quando).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
    t.append(el("tr", {}, el("td", { textContent: s.nome + (s.autoLogin ? " ⟳" : "") }), el("td", {}, rotulo(st)), el("td", { className: "outro", textContent: h })));
  });
}
document.getElementById("agora").onclick = async () => { document.getElementById("agora").textContent = "Verificando..."; await chrome.runtime.sendMessage("rodar-agora"); document.getElementById("agora").textContent = "Verificar agora"; desenhar(); };
document.getElementById("config").onclick = () => chrome.runtime.openOptionsPage();
desenhar();
