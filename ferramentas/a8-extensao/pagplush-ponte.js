// A8 Extensão — ponte: leva o que a página do PagPlush recebeu até a extensão (só dentro deste Chrome).
window.addEventListener("message", (ev) => {
  if (ev.source !== window || !ev.data || ev.data.a8pp !== true) return;
  chrome.runtime.sendMessage({ tipo: "pagplush", nome: ev.data.nome, dados: ev.data.dados });
});
