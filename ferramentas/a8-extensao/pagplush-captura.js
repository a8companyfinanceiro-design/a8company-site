// A8 Extensão — roda DENTRO da página do PagPlush (mundo da página), antes do app carregar.
// Só "escuta" as respostas que o próprio app recebe ao abrir (máquinas e histórico de vendas).
// Não lê senha, não lê token, não faz chamadas novas.
(function () {
  const ALVO = /\/(machinegeral|relatoriogeral\/historico|relatoriogeral|getmaquinas)(\?|$)/;
  const forma = (v, d) => { d = d || 0; if (Array.isArray(v)) return v.length ? ["[" + v.length + "]", forma(v[0], d + 1)] : "[]"; if (v && typeof v === "object") return d > 3 ? "{..}" : Object.fromEntries(Object.keys(v).slice(0, 40).map(k => [k, forma(v[k], d + 1)])); return typeof v; };
  window.__a8pp = window.__a8pp || {};
  const abrir = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this.__a8u = String(u); return abrir.apply(this, arguments); };
  const enviar = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    const x = this;
    if (x.__a8u && ALVO.test(x.__a8u)) {
      x.addEventListener("load", () => {
        try {
          const nome = x.__a8u.match(ALVO)[1];
          const dados = JSON.parse(x.responseText);
          window.__a8pp[nome] = forma(dados); // formato (sem valores) para conferência
          window.postMessage({ a8pp: true, nome, dados }, location.origin);
        } catch (e) { /* resposta não é JSON: ignora */ }
      });
    }
    return enviar.apply(this, arguments);
  };
})();
