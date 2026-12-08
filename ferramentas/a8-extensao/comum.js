// A8 Extensão — dados e regras compartilhadas
// autoLogin: só para portais SIMPLES (sem código no celular e sem captcha). A senha fica no gerenciador
// de senhas (Bitwarden, com "preencher ao carregar a página" ligado); a extensão nunca lê nem guarda senha.
const A8_PADRAO = {
  empresa: { nome: "", sigla: "", cor: "#5D4037" },
  sites: [
    { nome: "VS Web (Shopping Jaraguá)", url: "https://vsweb.solpanamby.com.br/?FillGIS", ativo: true, autoLogin: false },
    { nome: "EWS (Franco da Rocha / Limeira)", url: "https://www.easewebservices.com.br/Home", ativo: true, autoLogin: false },
    { nome: "BGF (Passeio São Carlos)", url: "https://bgfgerenciamento.com.br/", ativo: false, autoLogin: false },
    { nome: "Intranet Mall (Passeio São Carlos)", url: "https://app.intranetmall.com/passeiosaocarlos/", ativo: false, autoLogin: false }
  ],
  status: {}
};
// Portais que NUNCA entram no login automático (pedem código/captcha ou bloqueiam automação)
const A8_BLOQUEADOS = /(facebook|instagram|meta\.com|google\.|mercadopago|mercadolivre|bb\.com|itau|bradesco|santander|caixa\.gov|nubank|inter\.co|c6bank|sicoob|sicredi|pagbank|pagseguro|gov\.br)/i;
const A8_INTERVALO_LOGIN_MS = 6 * 60 * 60 * 1000; // no máximo 1 tentativa a cada 6 horas por portal
async function a8Ler() {
  const d = await chrome.storage.local.get(["empresa", "sites", "status"]);
  return {
    empresa: d.empresa || A8_PADRAO.empresa,
    sites: (d.sites || A8_PADRAO.sites).map(s => ({ autoLogin: false, ...s })),
    status: d.status || {}
  };
}
function a8Origem(url) { try { return new URL(url).origin + "/*"; } catch (e) { return null; } }
function a8PodeAutoLogin(url) { return !A8_BLOQUEADOS.test(url || ""); }
