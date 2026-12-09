// A8 Extensão — botão "Preencher semana com o app" no VS Web (Shopping Jaraguá). C-0855 item 2.
// Só PREENCHE os dias com o valor do app. Quem confere o contrato e clica em Enviar é a pessoa.
(function () {
  if (!document.querySelector("input[id^='vendas01']")) return;
  const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
  const texto = document.body.innerText;
  const contrato = (texto.match(/CONTRATO\s+(\d+)/i) || [])[1];
  const mesAno = texto.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*-(\d{4})\b/i);
  if (!contrato || !mesAno) return;
  const mes = MESES[mesAno[1].toLowerCase()], ano = Number(mesAno[2]);
  const campos = [...document.querySelectorAll("input[id^='vendas01']")].filter(i => /^vendas01\d{2}$/.test(i.id));
  const dataDe = (i) => ano + "-" + String(mes).padStart(2, "0") + "-" + i.id.slice(-2);
  const brl = (n) => Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const caixa = document.createElement("div");
  caixa.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99999;background:#fff;border:2px solid #5D4037;border-radius:10px;padding:10px 12px;font:13px Segoe UI,Arial;max-width:280px;box-shadow:0 4px 16px rgba(0,0,0,.2)";
  const botao = document.createElement("button");
  botao.textContent = "A8 · Preencher semana com o app";
  botao.style.cssText = "background:#5D4037;color:#fff;border:0;border-radius:6px;padding:8px 10px;cursor:pointer;width:100%;font-weight:600";
  const msg = document.createElement("div"); msg.style.cssText = "margin-top:6px;color:#333";
  msg.textContent = "Contrato " + contrato;
  caixa.append(botao, msg); document.body.append(caixa);

  botao.onclick = async () => {
    const editaveis = campos.filter(i => !i.readOnly && !i.disabled && dataDe(i) < new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
    if (!editaveis.length) { msg.textContent = "Nenhum dia para preencher."; return; }
    const datas = editaveis.map(dataDe).sort();
    msg.textContent = "Buscando no app...";
    const r = await chrome.runtime.sendMessage({ tipo: "vendasContrato", portal: "vsweb", contrato, inicio: datas[0], fim: datas[datas.length - 1] });
    if (!r || r.erro) { msg.textContent = "Não consegui: " + ((r && r.erro) || "sem resposta"); return; }
    if (!r.ligado) { msg.textContent = "Contrato " + contrato + " ainda não está ligado às máquinas no painel A8 (app/extensao)."; return; }
    const porDia = Object.fromEntries((r.dias || []).map(d => [d.dia, d.valor]));
    let n = 0;
    editaveis.forEach(i => {
      const v = porDia[dataDe(i)] || 0;
      i.focus(); i.value = brl(v);
      ["input", "keyup", "change", "blur"].forEach(t => i.dispatchEvent(new Event(t, { bubbles: true })));
      i.style.background = "#E8F5E9"; n++;
    });
    msg.textContent = n + " dia(s) preenchido(s) com o app. Confira o contrato " + contrato + " no topo e clique em Enviar.";
  };
})();
