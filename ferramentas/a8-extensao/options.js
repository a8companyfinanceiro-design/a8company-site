let SITES = [];
function el(tag, props, ...filhos) { const e = Object.assign(document.createElement(tag), props || {}); filhos.forEach(f => e.append(f)); return e; }
function desenhar() {
  const t = document.getElementById("tabela"); t.textContent = "";
  const cab = el("tr"); ["Ativo", "Nome", "Endereço", "Entrar sozinho", ""].forEach(x => cab.append(el("th", { textContent: x }))); t.append(cab);
  SITES.forEach((s, i) => {
    const ativo = el("input", { type: "checkbox", checked: !!s.ativo, onchange: (e) => { SITES[i].ativo = e.target.checked; } });
    const pode = a8PodeAutoLogin(s.url);
    const auto = el("input", { type: "checkbox", checked: !!s.autoLogin && pode, disabled: !pode, title: pode ? "" : "Este portal não permite login automático", onchange: (e) => { SITES[i].autoLogin = e.target.checked; } });
    const rm = el("button", { className: "sec", textContent: "Remover", onclick: () => { SITES.splice(i, 1); desenhar(); } });
    const tr = el("tr");
    tr.append(el("td", {}, ativo), el("td", { textContent: s.nome }), el("td", { textContent: s.url, style: "font-size:11px;color:#666" }), el("td", {}, auto), el("td", {}, rm));
    t.append(tr);
  });
}
async function carregar() {
  const { empresa, sites } = await a8Ler();
  SITES = sites.map(s => ({ ...s }));
  document.getElementById("nome").value = empresa.nome || "";
  document.getElementById("sigla").value = empresa.sigla || "";
  document.getElementById("cor").value = empresa.cor || "#5D4037";
  const cfg = await chrome.storage.local.get(["chave", "vmpayBase", "ultimoFaturamento"]);
  document.getElementById("chave").value = cfg.chave || "";
  document.getElementById("vmpayBase").value = cfg.vmpayBase || "";
  const f = (cfg.ultimoFaturamento || {}).vmpay;
  document.getElementById("fat").textContent = f ? ("Última leitura do VM Pay: " + (f.erro ? "erro (" + f.erro + ")" : f.dia + " · " + f.linhas + " linha(s) · gravadas " + f.gravados + " · sem ligação com máquina do app " + f.sem_mapa)) : "";
  desenhar();
}
document.getElementById("add").onclick = () => {
  const nome = document.getElementById("novoNome").value.trim(), url = document.getElementById("novaUrl").value.trim();
  if (!nome || !/^https:\/\/[^\s]+$/.test(url)) { document.getElementById("msg").textContent = "Informe o nome e um endereço que comece com https://"; return; }
  SITES.push({ nome, url, ativo: true, autoLogin: false }); document.getElementById("novoNome").value = ""; document.getElementById("novaUrl").value = ""; desenhar();
};
document.getElementById("salvar").onclick = async () => {
  const origens = [...new Set(SITES.filter(s => s.ativo).map(s => a8Origem(s.url)).filter(Boolean))];
  let ok = true;
  if (origens.length) ok = await chrome.permissions.request({ origins: origens });
  SITES.forEach(s => { if (!a8PodeAutoLogin(s.url)) s.autoLogin = false; });
  await chrome.storage.local.set({
    empresa: { nome: document.getElementById("nome").value.trim(), sigla: document.getElementById("sigla").value.trim().toUpperCase(), cor: document.getElementById("cor").value },
    sites: SITES
  });
  const chave = document.getElementById("chave").value.trim();
  const vmpayBase = document.getElementById("vmpayBase").value.trim().replace(/\/+$/, "");
  if (chave && !/^a8x_[0-9a-f]{64}$/.test(chave)) { document.getElementById("msg").textContent = "Chave inválida. Copie de novo do app."; return; }
  if (vmpayBase && !/^https:\/\/vmpay\.vertitecnologia\.com\.br\/[a-z0-9_]+$/.test(vmpayBase)) { document.getElementById("msg").textContent = "Endereço do VM Pay inválido."; return; }
  await chrome.storage.local.set({ chave, vmpayBase });
  await chrome.runtime.sendMessage("atualizar-selo");
  chrome.runtime.sendMessage("rodar-agora");
  document.getElementById("msg").textContent = ok ? "Salvo. Verificando os portais agora." : "Salvo, mas sem permissão para algum portal: ele não será verificado.";
};
carregar();
