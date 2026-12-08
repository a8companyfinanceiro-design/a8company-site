// A8 Extensão — leitores de faturamento SEM IA (C-0855, item 1).
// Lê o relatório do portal já logado neste Chrome e manda ao app MV Toy pela chave própria deste Chrome.
const A8_APP = { url: "https://koxormltidkmdwxgqbsm.supabase.co", chavePublica: "sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe" };

function a8OntemBR() {
  const d = new Date(Date.now() - 864e5);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD
}

// Roda DENTRO da página do relatório de vendas do VM Pay (agrupado por Dia + Máquina).
function a8LerTabelaVMPay() {
  const num = (s) => Number(String(s || "").replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, ""));
  const tab = [...document.querySelectorAll("table")].find(t => /Máquina/i.test(t.innerText) && /Valor/i.test(t.innerText));
  if (!tab) {
    if (/Nenhum registro/i.test(document.body.innerText)) return { ok: true, linhas: [] };
    if (document.querySelector("input[type=password]")) return { ok: false, motivo: "deslogado" };
    return { ok: false, motivo: "sem-tabela" };
  }
  const cab = [...tab.querySelectorAll("thead th, tr:first-child th")].map(th => th.innerText.trim().toLowerCase());
  const iDia = cab.findIndex(c => c.startsWith("dia")), iMaq = cab.findIndex(c => c.startsWith("máquina") || c.startsWith("maquina"));
  const iQtd = cab.findIndex(c => c.startsWith("quantidade")), iVal = cab.findIndex(c => c.startsWith("valor"));
  if (iDia < 0 || iMaq < 0 || iVal < 0) return { ok: false, motivo: "colunas-mudaram" };
  const linhas = [];
  tab.querySelectorAll("tbody tr").forEach(tr => {
    const c = [...tr.children].map(td => td.innerText.trim());
    if (!c[iDia] || /total/i.test(c[0])) return;
    const [dd, mm, aa] = c[iDia].split("/");
    if (!aa) return;
    linhas.push({ dia: aa + "-" + mm + "-" + dd, maquina: c[iMaq], qtd: iQtd >= 0 ? num(c[iQtd]) : null, valor: num(c[iVal]) });
  });
  return { ok: true, linhas };
}

async function a8EnviarFaturamento(chave, fonte, linhas) {
  const r = await fetch(A8_APP.url + "/rest/v1/rpc/ext_registrar_faturamento", {
    method: "POST",
    headers: { "apikey": A8_APP.chavePublica, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: chave, p_fonte: fonte, p_linhas: linhas })
  });
  if (!r.ok) throw new Error("app recusou (" + r.status + ")");
  return r.json();
}

async function a8ReportarStatus(chave, status) {
  try {
    await fetch(A8_APP.url + "/rest/v1/rpc/ext_reportar_status", {
      method: "POST",
      headers: { "apikey": A8_APP.chavePublica, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: chave, p_versao: chrome.runtime.getManifest().version, p_status: status })
    });
  } catch (e) { /* sem internet: tenta na próxima rodada */ }
}

// Lê o VM Pay de ontem uma vez por dia (depois das 6h). Base = endereço do operador, ex.: https://vmpay.vertitecnologia.com.br/manda_moreira_trostdorf_touzo
async function a8LerVMPay(base, chave, leituras) {
  const ontem = a8OntemBR();
  if (leituras.vmpay === ontem) return null; // já lido hoje
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }));
  if (hora < 6) return null;
  if (leituras.vmpayErroEm && Date.now() - leituras.vmpayErroEm < 2 * 60 * 60 * 1000) return null; // falhou: espera 2 h (regra P42)
  const url = base.replace(/\/+$/, "") + "/reports/vends?utf8=%E2%9C%93&vend%5Boccurred_at%5D=yesterday&vend%5Bgroups%5D%5B%5D=day&vend%5Bgroups%5D%5B%5D=machine&per_page=100";
  let aba;
  try {
    aba = await chrome.tabs.create({ url, active: false });
    await new Promise(r => setTimeout(r, 10000));
    let [r] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: a8LerTabelaVMPay });
    let res = r && r.result;
    if (res && !res.ok && res.motivo === "sem-tabela") { // às vezes precisa apertar Pesquisar
      await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: () => { const b = [...document.querySelectorAll("button,input[type=submit]")].find(x => /pesquisar/i.test(x.innerText || x.value || "")); if (b) b.click(); } });
      await new Promise(r2 => setTimeout(r2, 8000));
      [r] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: a8LerTabelaVMPay });
      res = r && r.result;
    }
    if (!res || !res.ok) { leituras.vmpayErroEm = Date.now(); return { erro: (res && res.motivo) || "erro" }; }
    const volta = res.linhas.length ? await a8EnviarFaturamento(chave, "vmpay", res.linhas) : { gravados: 0, sem_mapa: 0, recusados: 0 };
    leituras.vmpay = ontem; delete leituras.vmpayErroEm;
    return { ok: true, dia: ontem, linhas: res.linhas.length, ...volta };
  } catch (e) {
    leituras.vmpayErroEm = Date.now();
    return { erro: String(e.message || e) };
  } finally {
    if (aba) { try { await chrome.tabs.remove(aba.id); } catch (e) {} }
  }
}
