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

document.getElementById("cmdEnviar").onclick = async () => {
  const msg = document.getElementById("cmdMsg");
  const { chave } = await chrome.storage.local.get("chave");
  if (!chave) { msg.textContent = "Ligue este Chrome ao app primeiro (Configurar › chave)."; return; }
  const titulo = document.getElementById("cmdTitulo").value.trim();
  if (titulo.length < 3) { msg.textContent = "Escreva o que precisa ser feito."; return; }
  const [aba] = await chrome.tabs.query({ active: true, currentWindow: true });
  const link = aba && /^https:\/\//.test(aba.url || "") ? aba.url.split(/[?#]/)[0] : null;
  msg.textContent = "Enviando...";
  try {
    const r = await fetch(A8_APP.url + "/rest/v1/rpc/ext_registrar_comando", { method: "POST", headers: { "apikey": A8_APP.chavePublica, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: chave, p_titulo: titulo, p_pedido: document.getElementById("cmdPedido").value.trim(), p_link: link }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.message || r.status);
    msg.textContent = (d.acao === "novo" ? "Registrado: " : "Juntado ao comando ") + d.codigo;
    document.getElementById("cmdTitulo").value = ""; document.getElementById("cmdPedido").value = "";
  } catch (e) { msg.textContent = "Não enviou: " + (e.message || e); }
};
