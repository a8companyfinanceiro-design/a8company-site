importScripts("comum.js", "leitores.js");
// A cada 10 minutos: abre (sem mostrar) cada portal ativo com o login que já está no Chrome.
// Isso mantém a sessão viva e permite saber se o login caiu. Nada da página é guardado ou enviado.

async function checarSite(site) {
  try {
    const r = await fetch(site.url, { credentials: "include", cache: "no-store", redirect: "follow" });
    const t = await r.text();
    const caiu = r.status === 401 || r.status === 403 || /type=["']?password/i.test(t) || /\/login/i.test(r.url);
    return caiu ? "caiu" : "ok";
  } catch (e) { return "erro"; }
}

const espera = (ms) => new Promise(r => setTimeout(r, ms));
function avisar(id, titulo, msg) { chrome.notifications.create(id, { type: "basic", iconUrl: "icon128.png", title: titulo, message: msg }); }

// Roda DENTRO da página de login. Não lê o conteúdo dos campos: só vê se estão preenchidos.
function a8ClicarEntrar() {
  const visivel = (el) => !!(el && el.offsetParent !== null);
  const captcha = document.querySelector("iframe[src*='recaptcha'],iframe[src*='hcaptcha'],iframe[src*='turnstile'],.g-recaptcha,.h-captcha,.cf-turnstile");
  if (captcha) return "captcha";
  const senha = [...document.querySelectorAll("input[type=password]")].find(visivel);
  if (!senha) return "sem-campo";
  if (!senha.value) return "vazio";
  const form = senha.form;
  const usuario = form ? [...form.querySelectorAll("input[type=email],input[type=text]")].find(visivel) : null;
  if (usuario && !usuario.value) return "vazio";
  const botoes = [...(form || document).querySelectorAll("button,input[type=submit]")].filter(visivel);
  const btn = botoes.find(b => b.type === "submit") || botoes.find(b => /entrar|acessar|login|logar|sign in/i.test(b.innerText || b.value || ""));
  if (!btn) return "sem-botao";
  btn.click();
  return "enviado";
}

async function tentarLogin(site, status) {
  const antes = status[site.url] || {};
  if (!site.autoLogin || !a8PodeAutoLogin(site.url)) return;
  if (antes.ultimaTentativa && Date.now() - antes.ultimaTentativa < A8_INTERVALO_LOGIN_MS) return; // ritmo de gente
  antes.ultimaTentativa = Date.now();
  status[site.url] = antes;
  await chrome.storage.local.set({ status });
  let aba;
  try {
    aba = await chrome.tabs.create({ url: site.url, active: false });
    await espera(9000); // tempo de a página carregar e o gerenciador de senhas preencher
    const [r] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: a8ClicarEntrar });
    const res = r && r.result;
    if (res !== "enviado") {
      const motivo = { captcha: "pediu verificação de robô", vazio: "o gerenciador de senhas não preencheu", "sem-campo": "não achei a tela de login", "sem-botao": "não achei o botão Entrar" }[res] || "erro";
      antes.autoLogin = "parou: " + motivo;
      avisar("a8-login-" + site.url, "Entre manualmente: " + site.nome, "Tentei entrar sozinho e parei porque " + motivo + ". Não vou tentar de novo nas próximas 6 horas.");
      return;
    }
    await espera(8000);
    const estado = await checarSite(site);
    antes.autoLogin = estado === "ok" ? "entrou sozinho" : "não confirmou";
    if (estado === "ok") { antes.estado = "ok"; antes.quando = new Date().toISOString(); }
    else avisar("a8-login-" + site.url, "Entre manualmente: " + site.nome, "Cliquei em Entrar, mas o portal não confirmou o login. Não vou tentar de novo nas próximas 6 horas.");
  } catch (e) {
    antes.autoLogin = "erro";
  } finally {
    if (aba) { try { await chrome.tabs.remove(aba.id); } catch (e) {} }
    status[site.url] = antes;
    await chrome.storage.local.set({ status });
  }
}

async function rodada() {
  const { empresa, sites, status } = await a8Ler();
  const agora = new Date().toISOString();
  for (const s of sites.filter(x => x.ativo)) {
    const tem = await chrome.permissions.contains({ origins: [a8Origem(s.url)] });
    if (!tem) { status[s.url] = { ...(status[s.url] || {}), estado: "sem permissão", quando: agora }; continue; }
    const antes = status[s.url] || {};
    const estado = await checarSite(s);
    const jaLogou = antes.jaLogou || estado === "ok";
    status[s.url] = { ...antes, estado, quando: agora, jaLogou, desde: estado === antes.estado ? (antes.desde || agora) : agora };
    if (estado === "caiu" && jaLogou) {
      if (s.autoLogin && a8PodeAutoLogin(s.url)) { await tentarLogin(s, status); continue; }
      if (antes.estado === "ok") {
        avisar("a8-" + s.url, "Login caiu: " + s.nome, (empresa.nome ? "Chrome da " + empresa.nome + ". " : "") + "Entre de novo no portal (pode ser pelo celular, com a Área de Trabalho Remota).");
      }
    }
  }
  await chrome.storage.local.set({ status });
  await lerFaturamento(empresa, sites, status);
  await atualizarSelo();
}

// Item 1 (C-0855): faturamento sem IA + status para o painel central do app
async function lerFaturamento(empresa, sites, status) {
  const cfg = await chrome.storage.local.get(["chave", "vmpayBase", "leituras", "ultimoFaturamento"]);
  if (!cfg.chave) return;
  const leituras = cfg.leituras || {};
  let ultimo = cfg.ultimoFaturamento || {};
  if (cfg.vmpayBase && await chrome.permissions.contains({ origins: ["https://vmpay.vertitecnologia.com.br/*"] })) {
    const r = await a8LerVMPay(cfg.vmpayBase, cfg.chave, leituras);
    if (r) {
      ultimo = { ...ultimo, vmpay: { ...r, quando: new Date().toISOString() } };
      if (r.erro && ultimo.vmpayAvisoDia !== a8OntemBR()) {
        ultimo.vmpayAvisoDia = a8OntemBR();
        avisar("a8-fat-vmpay", "Faturamento do VM Pay não lido", r.erro === "deslogado" ? "O VM Pay está deslogado neste Chrome. Entre de novo e eu leio na próxima rodada." : "Não consegui ler o relatório (" + r.erro + "). Tento de novo na próxima rodada.");
      }
      await chrome.storage.local.set({ leituras, ultimoFaturamento: ultimo });
    }
  }
  const resumo = { empresa: empresa.nome || "", portais: sites.filter(s => s.ativo).map(s => ({ nome: s.nome, estado: (status[s.url] || {}).estado || "?", quando: (status[s.url] || {}).quando || null, autoLogin: !!s.autoLogin })), faturamento: ultimo };
  await a8ReportarStatus(cfg.chave, resumo);
}

async function atualizarSelo() {
  const { empresa, sites, status } = await a8Ler();
  const caidos = sites.filter(s => s.ativo && status[s.url] && status[s.url].estado === "caiu" && status[s.url].jaLogou).length;
  if (caidos > 0) {
    await chrome.action.setBadgeText({ text: "!" + caidos });
    await chrome.action.setBadgeBackgroundColor({ color: "#D32F2F" });
  } else {
    await chrome.action.setBadgeText({ text: (empresa.sigla || "").slice(0, 4) });
    await chrome.action.setBadgeBackgroundColor({ color: empresa.cor || "#5D4037" });
  }
  await chrome.action.setTitle({ title: (empresa.nome ? "A8 Extensão — Chrome da " + empresa.nome : "A8 Extensão") + " · v" + chrome.runtime.getManifest().version });
}

// Ponte de atualização: quando a pasta da extensão recebe uma versão nova, ela se recarrega sozinha.
async function autoAtualizar() {
  try {
    const m = await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json();
    if (m.version && m.version !== chrome.runtime.getManifest().version) chrome.runtime.reload();
  } catch (e) { /* instalada pela loja: a própria loja atualiza */ }
}

function agendar() {
  chrome.alarms.create("a8-rodada", { periodInMinutes: 10 });
  chrome.alarms.create("a8-atualizar", { periodInMinutes: 15 });
  rodada();
}
chrome.runtime.onInstalled.addListener(agendar);
chrome.runtime.onStartup.addListener(agendar);
chrome.alarms.onAlarm.addListener(a => { if (a.name === "a8-rodada") rodada(); if (a.name === "a8-atualizar") autoAtualizar(); });
chrome.runtime.onMessage.addListener((m, _s, responder) => {
  if (m && m.tipo === "vendasContrato") { // portais de shopping: busca no app os valores por dia do contrato
    (async () => {
      const { chave } = await chrome.storage.local.get("chave");
      if (!chave) return responder({ erro: "ligue este Chrome ao app (Configurar › chave)" });
      try {
        const r = await fetch(A8_APP.url + "/rest/v1/rpc/ext_vendas_contrato", { method: "POST", headers: { "apikey": A8_APP.chavePublica, "Content-Type": "application/json" },
          body: JSON.stringify({ p_token: chave, p_portal: m.portal, p_contrato: m.contrato, p_inicio: m.inicio, p_fim: m.fim }) });
        const d = await r.json();
        responder(r.ok ? d : { erro: d.message || r.status });
      } catch (e) { responder({ erro: String(e.message || e) }); }
    })();
    return true;
  }
  if (m && m.tipo === "pagplush") { // guarda a última resposta de cada tipo para o leitor do PagPlush
    chrome.storage.session.set({ ["pp_" + m.nome]: { quando: Date.now(), dados: m.dados } });
    return;
  }
  if (m === "rodar-agora") { rodada().then(() => responder(true)); return true; }
  if (m === "atualizar-selo") { atualizarSelo().then(() => responder(true)); return true; }
});
