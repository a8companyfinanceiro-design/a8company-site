// assessor-whatsapp — Assessor do Lucas no WhatsApp (API oficial do WhatsApp Cloud / Meta).
// Recebe texto ou áudio do número autorizado, entende para qual empresa/pilar é,
// registra na Central de Comandos (public.registrar_comando), lança compromissos na agenda
// integrada (public.agenda_eventos → robô horário envia ao Google Agenda na cor da empresa)
// e responde no WhatsApp.
// Segredos lidos só do ambiente: WA_TOKEN, WA_PHONE_NUMBER_ID, WA_APP_SECRET, WA_VERIFY_TOKEN, GEMINI/OPENAI/ANTHROPIC_API_KEY.
// Nunca grava nem devolve o valor de uma chave.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const GRAPH = `https://graph.facebook.com/${Deno.env.get("WA_GRAPH_VERSION") ?? "v23.0"}`;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const PILARES = ["Gestão", "Marketing", "Comercial", "Financeiro", "Tecnologia", "Contábil", "Jurídico", "RH"];
const DONO_EMAIL = "lucastrostdorf00@gmail.com";

function ocultar(s: unknown): string {
  let t = typeof s === "string" ? s : JSON.stringify(s ?? "");
  for (const k of ["WA_TOKEN", "WA_APP_SECRET", "GEMINI_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "META_API_KEY"]) { const v = env(k); if (v) t = t.split(v).join("[OCULTO]"); }
  return t.slice(0, 500);
}

// ---------- segurança: assinatura do Meta ----------
async function assinaturaValida(raw: string, header: string | null): Promise<boolean> {
  const secret = env("WA_APP_SECRET");
  if (!secret || !header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  const recebido = header.slice(7);
  if (recebido.length !== hex.length) return false;
  let d = 0; for (let i = 0; i < hex.length; i++) d |= hex.charCodeAt(i) ^ recebido.charCodeAt(i);
  return d === 0;
}

// ---------- WhatsApp ----------
async function enviar(para: string, texto: string) {
  const r = await fetch(`${GRAPH}/${env("WA_PHONE_NUMBER_ID")}/messages`, {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto.slice(0, 4000) } }),
  });
  if (!r.ok) throw new Error(`envio WhatsApp HTTP ${r.status}: ${ocultar(await r.text())}`);
}

async function baixarMidia(mediaId: string): Promise<{ b64: string; mime: string }> {
  const h = { Authorization: `Bearer ${env("WA_TOKEN")}` };
  const meta = await (await fetch(`${GRAPH}/${mediaId}`, { headers: h, signal: AbortSignal.timeout(20_000) })).json();
  if (!meta?.url) throw new Error("mídia sem URL");
  const bin = new Uint8Array(await (await fetch(meta.url, { headers: h, signal: AbortSignal.timeout(60_000) })).arrayBuffer());
  if (bin.length > 10_000_000) throw new Error("arquivo maior que 10 MB");
  let s = ""; for (let i = 0; i < bin.length; i += 0x8000) s += String.fromCharCode(...bin.subarray(i, i + 0x8000));
  return { b64: btoa(s), mime: String(meta.mime_type ?? "audio/ogg").split(";")[0] };
}

// ---------- IAs em sequência (se uma cair, a próxima assume) ----------
// Ordem: Gemini → Meta (Muse) → OpenAI (ChatGPT) → Anthropic (Claude API). Usa só provedores ligados em ia_config
// e com chave no backend. Toda chamada registra custo em ia_uso (limites do Hub continuam valendo).
class SemIA extends Error {}
type Modelo = { provedor: string; modelo_id: string; preco_entrada_1m_usd: number; preco_saida_1m_usd: number };

async function registrarUso(m: Modelo, ok: boolean, motivo: string, ent: number, sai: number, t0: number, status: number, erro?: unknown) {
  await admin.from("ia_uso").insert({ agente: "assessor-whatsapp", empresa_slug: "pessoal", provedor: m.provedor, modelo: m.modelo_id,
    status: ok ? "ok" : "erro", motivo, tokens_entrada: ent, tokens_saida: sai,
    custo_usd: ok ? (ent * Number(m.preco_entrada_1m_usd) + sai * Number(m.preco_saida_1m_usd)) / 1e6 : 0,
    latencia_ms: Date.now() - t0, http_status: status, erro_msg: ok ? null : ocultar(erro) });
}

async function modelosDisponiveis(soGemini: boolean): Promise<Modelo[]> {
  const { data: cfg } = await admin.from("ia_config").select("*").eq("id", 1).single();
  if (!cfg?.ia_ligada) throw new SemIA("IA desligada no botão de emergência");
  const { data: ms } = await admin.from("ia_modelos").select("provedor,modelo_id,nivel,prioridade,validado_ok,preco_entrada_1m_usd,preco_saida_1m_usd")
    .eq("ativo", true).in("nivel", ["economico", "equilibrado"]);
  const chave: Record<string, string> = { gemini: "GEMINI_API_KEY", meta: "META_API_KEY", openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY" };
  const ordemProv = soGemini ? ["gemini"] : ["gemini", "meta", "openai", "anthropic"];
  return (ms ?? []).filter((m: any) => ordemProv.includes(m.provedor) && cfg[`${m.provedor}_ligado`] !== false && env(chave[m.provedor]) && (m.provedor !== "meta" || env("META_API_BASE")))
    .filter((m: any) => m.validado_ok !== false || m.provedor !== "gemini") // gemini reprovado no teste fica de fora; os outros tentam
    .sort((a: any, b: any) => ordemProv.indexOf(a.provedor) - ordemProv.indexOf(b.provedor)
      || (a.nivel === "economico" ? 0 : 1) - (b.nivel === "economico" ? 0 : 1) || a.prioridade - b.prioridade) as Modelo[];
}

// partes: [{text}] ou [{text},{inline_data:{mime_type,data}}] (áudio só no Gemini)
async function ia(partes: any[], json: boolean, motivo: string): Promise<string> {
  const midia = partes.find((p) => p.inline_data)?.inline_data;
  const temAudio = !!midia && String(midia.mime_type).startsWith("audio/");
  const textoPrompt = partes.filter((p) => p.text).map((p) => p.text).join("\n");
  const lista = await modelosDisponiveis(!!midia);
  const erros: string[] = [];
  for (const m of lista) {
    const t0 = Date.now();
    try {
      let r: Response, c: any, texto = "", ent = 0, sai = 0;
      if (m.provedor === "gemini") {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m.modelo_id)}:generateContent`, {
          method: "POST", signal: AbortSignal.timeout(60_000),
          headers: { "Content-Type": "application/json", "x-goog-api-key": env("GEMINI_API_KEY") },
          body: JSON.stringify({ contents: [{ role: "user", parts: partes }],
            generationConfig: { maxOutputTokens: 2500, ...(json ? { responseMimeType: "application/json" } : {}) } }) });
        c = await r.json().catch(() => ({}));
        const u = c?.usageMetadata ?? {}; ent = u.promptTokenCount ?? 0; sai = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
        texto = (c?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();
      } else if (m.provedor === "openai" || m.provedor === "meta") {
        // Meta Model API (Muse) usa o mesmo formato da OpenAI; endereço vem de META_API_BASE
        const ehMeta = m.provedor === "meta";
        r = await fetch(ehMeta ? `${env("META_API_BASE").replace(/\/$/, "")}/chat/completions` : "https://api.openai.com/v1/chat/completions", {
          method: "POST", signal: AbortSignal.timeout(60_000),
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${env(ehMeta ? "META_API_KEY" : "OPENAI_API_KEY")}` },
          body: JSON.stringify({ model: m.modelo_id, max_completion_tokens: 2500, messages: [{ role: "user", content: textoPrompt }],
            ...(json ? { response_format: { type: "json_object" } } : {}) }) });
        c = await r.json().catch(() => ({}));
        ent = c?.usage?.prompt_tokens ?? 0; sai = c?.usage?.completion_tokens ?? 0;
        texto = String(c?.choices?.[0]?.message?.content ?? "").trim();
      } else {
        r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST", signal: AbortSignal.timeout(60_000),
          headers: { "Content-Type": "application/json", "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: m.modelo_id, max_tokens: 2500, messages: [{ role: "user", content: textoPrompt }] }) });
        c = await r.json().catch(() => ({}));
        ent = c?.usage?.input_tokens ?? 0; sai = c?.usage?.output_tokens ?? 0;
        texto = (c?.content ?? []).filter((x: any) => x.type === "text").map((x: any) => x.text).join("").trim();
      }
      const ok = r.ok && !!texto;
      await registrarUso(m, ok, motivo, ent, sai, t0, r.status, c?.error?.message ?? c?.error);
      if (ok) return texto;
      erros.push(`${m.provedor}/${m.modelo_id}: HTTP ${r.status}`);
    } catch (e) { erros.push(`${m.provedor}/${m.modelo_id}: ${ocultar((e as Error).message)}`); }
  }
  // Áudio: última tentativa com transcrição da OpenAI (se houver chave)
  if (temAudio && env("OPENAI_API_KEY")) {
    const aud = partes.find((p) => p.inline_data).inline_data;
    try {
      const bin = Uint8Array.from(atob(aud.data), (ch) => ch.charCodeAt(0));
      const fd = new FormData();
      fd.append("file", new Blob([bin], { type: aud.mime_type }), "audio.ogg");
      fd.append("model", env("OPENAI_TRANSCRIBE_MODEL") || "whisper-1");
      fd.append("language", "pt");
      const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", signal: AbortSignal.timeout(90_000),
        headers: { Authorization: `Bearer ${env("OPENAI_API_KEY")}` }, body: fd });
      const c = await r.json().catch(() => ({}));
      if (r.ok && c?.text) return String(c.text).trim();
      erros.push(`openai/transcrição: HTTP ${r.status}`);
    } catch (e) { erros.push(`openai/transcrição: ${ocultar((e as Error).message)}`); }
  }
  throw new SemIA(`nenhuma IA respondeu (${erros.join(" | ") || "nenhuma IA ligada com chave"})`);
}

// Transcrição inteligente: corrige pelo contexto trocas de som comuns (língua presa, sotaque, fala rápida)
// e usa o vocabulário próprio de cada cliente (nomes, empresas, palavras que ele ensinou com "aprender X = Y").
const REGRA_FALA = "A pessoa pode trocar sons parecidos ao falar (T/D, P/B, F/V, C/G, S/Z/X, R/L, CH/X, letras engolidas) " +
  "ou falar rápido. Corrija cada palavra para a que faz sentido no contexto da frase e da vida/empresa da pessoa " +
  "(ex.: \"bagar o doleto\" = \"pagar o boleto\"; \"reunião na derça\" = \"reunião na terça\"; " +
  "\"me empresta aqui 5 minutos\" = \"me lembra daqui 5 minutos\"). " +
  "Nomes próprios: prefira os da lista de vocabulário quando o som for parecido.";

async function vocabularioDo(cliente: Cliente): Promise<string> {
  const partes: string[] = [];
  const { data: c } = await admin.from("assessor_clientes").select("vocabulario").eq("id", cliente.id).maybeSingle();
  const voc = ((c as any)?.vocabulario ?? []) as string[];
  if (voc.length) partes.push(`Palavras e correções ensinadas por esta pessoa: ${voc.slice(-80).join("; ")}.`);
  if (cliente.modo === "hub") {
    const { data: emps } = await admin.from("empresas").select("nome").order("nome");
    partes.push(`Empresas do Lucas: ${(emps ?? []).map((e: any) => e.nome).join(", ")}, Hub de Comandos.`);
  } else {
    if (cliente.nome_empresa) partes.push(`Empresa desta pessoa: ${cliente.nome_empresa}${cliente.ramo ? ` (${cliente.ramo})` : ""}.`);
    const { data: its } = await admin.from("assessor_itens").select("titulo").eq("cliente_id", cliente.id).order("criado_em", { ascending: false }).limit(25);
    if (its?.length) partes.push(`Assuntos recentes desta pessoa: ${its.map((i: any) => i.titulo).join("; ")}.`);
  }
  return partes.join(" ").slice(0, 3000);
}

function instrAudio(vocab: string) {
  return "Transcreva este áudio em português do Brasil. " + REGRA_FALA + " " + vocab +
    " Tire vícios de fala, mantenha todas as informações (datas, horários e valores exatos). Devolva SÓ o texto corrigido. " +
    "Se não houver fala, responda exatamente [SEM_FALA].";
}

const INSTR_IMAGEM = "Leia esta imagem ou documento enviado pelo WhatsApp. Se for comprovante, nota fiscal, boleto ou recibo, responda em UMA linha: " +
  "tipo (despesa, receita ou conta a pagar), valor em R$, data, estabelecimento ou favorecido e o que foi. Se for boleto, inclua o vencimento. " +
  "Se não for comprovante, descreva em até 3 linhas o que é útil registrar. Nunca invente valores; se não conseguir ler, diga [ILEGIVEL].";

function agoraSP(): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit" }).format(new Date());
}

// Regras comuns de conversa (memória, desfazer, preferências, lembretes) para os dois modos.
function regrasConversa(ctx: string, desf: { id: number; resumo: string }[]): string {
  return `\nCONVERSA RECENTE (use para entender respostas curtas como "os dois", "sim", "esse", "o primeiro", "pode" — elas respondem à última pergunta do assessor):\n` +
    `${ctx || "(nenhuma)"}\n` +
    `REGISTROS QUE AINDA DÁ PARA DESFAZER (id: o que foi lançado):\n${desf.length ? desf.map((d) => `${d.id}: ${d.resumo}`).join("\n") : "(nenhum)"}\n` +
    `Se a pessoa quer desfazer/cancelar/apagar algo lançado (inclusive respondendo "os dois", "todos", "o primeiro" a uma pergunta sobre desfazer), ` +
    `coloque os ids em "desfazer" e não lance nada novo.\n` +
    `Se a pessoa disser como quer ser chamada ou como o assessor deve se comportar (ex.: "me chama de Lucas", "não use emoji"), preencha "preferencia".\n` +
    `"lembretes": quando ela pedir para ser LEMBRADA/AVISADA de algo ("me lembra daqui 5 minutos de tomar café", "me avisa às 15h de ligar pro João"). ` +
    `Use "em_minutos" quando for relativo a agora; senão data e hora. Lembrete NÃO é compromisso de agenda.\n` +
    `Se a frase estiver estranha ou sem sentido (provável erro do áudio), NÃO lance nada: em "resposta" pergunte de forma natural o que ela quis dizer, ` +
    `sugerindo a interpretação mais provável.\n` +
    `"resposta": texto curto e natural para quando não houver nada para lançar (conversa, dúvida, confirmação). Uma pergunta só, sem repetir.\n`;
}

async function interpretar(texto: string, cliente: Cliente, ctx: string, desf: { id: number; resumo: string }[]) {
  const { data: emps } = await admin.from("empresas").select("id,slug,nome").order("slug");
  const lista = (emps ?? []).map((e: any) => `${e.slug} = ${e.nome}`).join("; ");
  const prompt = `Você é o assessor pessoal do Lucas Trostdorf, dono de várias empresas. Agora é ${agoraSP()} (horário de Brasília). ` +
    `Ele mandou a mensagem abaixo pelo WhatsApp (pode vir de áudio, com troca de sons parecidos como T/D e P/B: entenda pelo contexto). Separe em:\n` +
    `A) "comandos": TAREFAS para alguém das empresas executar (no máximo 5; um por assunto/empresa). Marcar compromisso NÃO é comando.\n` +
    `B) "agenda": compromissos com dia marcado (reunião, treinamento, entrega, visita, ligação, prazo) — no máximo 5.\n` +
    `C) "lembretes": avisos que ele quer receber aqui no WhatsApp.\n` +
    `Empresas válidas (empresa_slug): ${lista}. Use "grupo" se vale para várias empresas e "pessoal" se é da vida pessoal.\n` +
    `Pilar: exatamente um de ${PILARES.join(", ")}.\n` +
    `Para agenda: data AAAA-MM-DD (resolva "amanhã", "sexta", "dia 10", "daqui 10 minutos" a partir de agora; se o dia já passou neste mês, é o próximo), ` +
    `hora_inicio "HH:MM" ou "" se não disse hora, duracao_min (padrão 60), titulo curto usando a MESMA palavra que ele usou ` +
    `(ex.: "Treinamento com o Gabriel", "Reunião com o Gilmar"), local se disse.\n` +
    `Um compromisso de agenda NÃO vira comando também, a menos que ele peça explicitamente uma tarefa além do horário.\n` +
    `Nunca invente nomes, datas ou horários. Se faltar a data de um compromisso, não lance: pergunte em "resposta".\n` +
    `Se a mensagem for uma PERGUNTA pedindo informação (ex.: "o que tenho amanhã?", "quanto a Mundo Virtual deve?", "quais pedidos da LGC estão abertos?"), ` +
    `marque "pergunta": true e deixe o resto vazio.\n` +
    regrasConversa(ctx, desf) +
    `Responda SOMENTE JSON: {"pergunta":false,"comandos":[{"empresa_slug":"","pilar":"","titulo":"","pedido":""}],` +
    `"agenda":[{"empresa_slug":"","titulo":"","data":"","hora_inicio":"","duracao_min":60,"local":"","obs":""}],` +
    `"lembretes":[{"titulo":"","em_minutos":null,"data":"","hora":""}],"desfazer":[],"preferencia":{"apelido":"","regra":""},` +
    `"resposta":""}\n\n${tom(cliente)}\n\nMENSAGEM:\n${texto}`;
  const bruto = await ia([{ text: prompt }], true, "interpretar comando do WhatsApp");
  const j = JSON.parse(bruto.replace(/^```(json)?|```$/g, ""));
  const porSlug = new Map((emps ?? []).map((e: any) => [e.slug, e]));
  const slugOk = (s: unknown) => (typeof s === "string" && porSlug.has(s) ? s : "grupo");
  const comandos = (Array.isArray(j?.comandos) ? j.comandos : []).slice(0, 5).map((c: any) => ({
    empresa_slug: slugOk(c?.empresa_slug),
    pilar: PILARES.includes(c?.pilar) ? c.pilar : "Gestão",
    titulo: String(c?.titulo ?? "Comando do Lucas").slice(0, 80),
    pedido: String(c?.pedido ?? texto).slice(0, 4000),
  }));
  const agenda = (Array.isArray(j?.agenda) ? j.agenda : []).slice(0, 5)
    .filter((a: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(a?.data ?? "")))
    .map((a: any) => ({
      empresa_slug: slugOk(a?.empresa_slug),
      titulo: String(a?.titulo ?? "Compromisso").slice(0, 120),
      data: String(a.data),
      hora: /^\d{2}:\d{2}$/.test(String(a?.hora_inicio ?? "")) ? String(a.hora_inicio) : "",
      duracao: Math.min(Math.max(Number(a?.duracao_min) || 60, 15), 600),
      local: String(a?.local ?? "").slice(0, 200),
      obs: String(a?.obs ?? "").slice(0, 500),
    }));
  // Comando que só repete um compromisso da agenda é descartado (agenda não vira tarefa).
  const palavras = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  const agPal = new Set(agenda.flatMap((a: any) => palavras(a.titulo)));
  const comandosOk = comandos.filter((c: any) => {
    if (!agenda.length) return true;
    const p = palavras(c.titulo); if (!p.length) return false;
    return p.filter((w) => agPal.has(w)).length / p.length < 0.5;
  });
  return { pergunta: j?.pergunta === true, comandos: comandosOk, agenda, lembretes: lerLembretes(j), desfazer: lerDesfazer(j, desf),
    preferencia: lerPreferencia(j), resposta: String(j?.resposta ?? j?.resposta_curta ?? "").slice(0, 600), porSlug };
}

function lerLembretes(j: any) {
  return (Array.isArray(j?.lembretes) ? j.lembretes : []).slice(0, 5).map((l: any) => {
    const min = Number(l?.em_minutos);
    let quando: Date | null = null; let diaInteiro = false;
    if (Number.isFinite(min) && min > 0 && min < 60 * 24 * 60) quando = new Date(Date.now() + Math.round(min) * 60_000);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(String(l?.data ?? ""))) {
      const temHora = /^\d{2}:\d{2}$/.test(String(l?.hora ?? ""));
      quando = new Date(`${l.data}T${temHora ? l.hora : "00:00"}:00-03:00`); diaInteiro = !temHora;
    }
    return { titulo: String(l?.titulo ?? "").slice(0, 140), quando, diaInteiro };
  }).filter((l: any) => l.titulo && l.quando);
}
function lerDesfazer(j: any, desf: { id: number }[]): number[] {
  const ok = new Set(desf.map((d) => d.id));
  return (Array.isArray(j?.desfazer) ? j.desfazer : []).map(Number).filter((n: number) => ok.has(n));
}
function lerPreferencia(j: any) {
  const p = j?.preferencia ?? {};
  return { apelido: String(p?.apelido ?? "").trim().slice(0, 40), regra: String(p?.regra ?? "").trim().slice(0, 200) };
}

// Brasil não tem horário de verão desde 2019: offset fixo -03:00
function lancarAgenda(a: any, empresa: any, textoOriginal: string) {
  const id = crypto.randomUUID();
  let inicio: Date, fim: Date, diaInteiro = false;
  if (a.hora) { inicio = new Date(`${a.data}T${a.hora}:00-03:00`); fim = new Date(inicio.getTime() + a.duracao * 60_000); }
  else { diaInteiro = true; inicio = new Date(`${a.data}T00:00:00-03:00`); fim = new Date(inicio.getTime() + 86_400_000); }
  return admin.from("agenda_eventos").insert({
    id, google_id: `a8:${id}`, calendario: "a8", titulo: a.titulo, inicio: inicio.toISOString(), fim: fim.toISOString(),
    dia_inteiro: diaInteiro, local: a.local || null, empresa_id: empresa?.id ?? null, empresa_slug: empresa?.slug ?? a.empresa_slug,
    responsavel_email: DONO_EMAIL, criado_por_email: DONO_EMAIL, status: "confirmado", privado: true, sistema_origem: "assessor-whatsapp",
    observacao: [a.obs, `Pedido no WhatsApp: "${textoOriginal.slice(0, 300)}"`].filter(Boolean).join(" | "),
    google_pendente: true, aprovado_em: new Date().toISOString(), tipo: "compromisso", convidados: [],
  }).then(({ error }) => ({ ok: !error, inicio, diaInteiro, id }));
}

async function statusAbertos(): Promise<string> {
  const { data } = await admin.from("comandos").select("codigo,empresa_nome,titulo,status")
    .in("status", ["Recebido", "Em andamento", "Aguardando você"]).order("criado_em", { ascending: false }).limit(10);
  if (!data?.length) return "Nenhum comando aberto na Central.";
  return "Últimos comandos abertos:\n" + data.map((c: any) => `• ${c.codigo} · ${c.empresa_nome ?? "-"} · ${c.titulo} (${c.status})`).join("\n");
}

async function agendaProxima(): Promise<string> {
  const { data } = await admin.from("agenda_eventos").select("titulo,inicio,dia_inteiro,empresa_slug")
    .eq("responsavel_email", DONO_EMAIL).eq("status", "confirmado").or("cancelado.is.null,cancelado.eq.false")
    .gte("inicio", new Date().toISOString()).order("inicio").limit(10);
  if (!data?.length) return "Nenhum compromisso nos próximos dias no Hub.";
  const f = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return "Próximos compromissos:\n" + data.map((e: any) => `• ${f.format(new Date(e.inicio))}${e.dia_inteiro ? " (dia todo)" : ""} · ${e.titulo}`).join("\n");
}

const AJUDA = "É só falar comigo como falaria com um assessor, por texto ou áudio. Por exemplo:\n" +
  "• \"Marca reunião com o Gilmar sexta às 10h\"\n• \"Me lembra daqui 20 minutos de ligar pro contador\"\n" +
  "• \"Pede pra Limpou montar a proposta da academia\"\n• \"O que eu tenho amanhã?\"\n• foto de comprovante ou PDF, que eu leio e lanço\n" +
  "Se eu entender algo errado, fala *desfazer*. Para eu aprender um nome, fala *aprender Fulano = Ciclano*.";

// ---------- clientes (cada cliente é um espaço isolado) ----------
type Cliente = { id: string; nome: string; modo: "hub" | "basico"; ativo: boolean; limite_mensagens_dia: number; limite_comandos_mes: number; nivel_ia: string;
  nome_empresa: string | null; ramo: string | null; contas: string[]; origem: string; plano: string | null; kit_marca_enviado_em: string | null;
  apelido: string | null; preferencias: string[] };

// Como chamar a pessoa: o apelido que ela pediu ou o primeiro nome.
function nomeDe(c: { nome?: string | null; apelido?: string | null }): string {
  if (c.apelido?.trim()) return c.apelido.trim();
  return String(c.nome ?? "").replace(/\(.*?\)/g, "").trim().split(/\s+/)[0] || "";
}

// Jeito de falar do assessor (vale para todas as respostas escritas por IA).
function tom(c: Cliente): string {
  const n = nomeDe(c);
  return `JEITO DE FALAR: você é um assessor pessoal humano, simpático e objetivo, conversando no WhatsApp. ` +
    `${n ? `Chame a pessoa de ${n}. ` : ""}Nunca use "chefe", "senhor(a)", "prezado" nem linguagem de sistema. ` +
    `Frases curtas, português do dia a dia, no máximo 1 emoji. Nunca mostre códigos internos (C-0000, slugs, "Central de Comandos", "holding"). ` +
    `Nunca repita a mesma pergunta duas vezes. Se precisar confirmar algo, faça UMA pergunta clara com as opções.` +
    (c.preferencias?.length ? ` Preferências que a pessoa pediu: ${c.preferencias.slice(-20).join(" ")}` : "");
}

// Conversa recente (para entender "os dois", "sim", "esse", respostas a perguntas do assessor).
async function conversaRecente(c: Cliente, rowId: number): Promise<string> {
  const { data } = await admin.from("assessor_wa_mensagens").select("id,texto,resposta,criado_em")
    .eq("cliente_id", c.id).lt("id", rowId).gte("criado_em", new Date(Date.now() - 3 * 3_600_000).toISOString())
    .order("id", { ascending: false }).limit(8);
  const n = nomeDe(c) || "Pessoa";
  return (data ?? []).reverse().map((m: any) => [m.texto ? `${n}: ${String(m.texto).slice(0, 400)}` : "", m.resposta ? `Assessor: ${String(m.resposta).slice(0, 500)}` : ""]
    .filter(Boolean).join("\n")).join("\n");
}

// Registros recentes que ainda dá para desfazer (últimas 2 horas).
const JANELA_DESFAZER_MIN = 120;
async function desfaziveis(c: Cliente, tel: string): Promise<{ id: number; resumo: string }[]> {
  const { data } = await admin.from("assessor_wa_mensagens").select("id,texto,interpretacao,criado_em")
    .eq("cliente_id", c.id).eq("status", "registrada").is("desfeita_em", null).not("criados", "is", null)
    .gte("criado_em", new Date(Date.now() - JANELA_DESFAZER_MIN * 60_000).toISOString()).order("id", { ascending: false }).limit(6);
  return (data ?? []).map((m: any) => {
    const it = m.interpretacao ?? {};
    const titulos = [...(it.agenda ?? []), ...(it.lembretes ?? []), ...(it.comandos ?? []), ...(it.itens ?? [])].map((x: any) => x?.titulo).filter(Boolean);
    return { id: m.id, resumo: titulos.length ? titulos.join(" + ") : String(m.texto ?? "").slice(0, 80) };
  });
}

// "hoje às 8h20", "amanhã às 10h", "ter., 08/12 às 15h", "amanhã (dia todo)"
function quandoHumano(d: Date, diaInteiro: boolean): string {
  const dia = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(x);
  const hoje = dia(new Date()), amanha = dia(new Date(Date.now() + 86_400_000));
  const hm = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d).replace(":00", "h").replace(":", "h");
  const k = dia(d);
  const nomeDia = k === hoje ? "hoje" : k === amanha ? "amanhã" : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" }).format(d);
  return diaInteiro ? `${nomeDia} (dia todo)` : `${nomeDia} às ${hm}`;
}

const abertura = (n: string) => { const a = ["Pronto", "Feito", "Combinado", "Anotado"][Math.floor(Math.random() * 4)]; return n ? `${a}, ${n}!` : `${a}!`; };

// O cliente vem SÓ do telefone que o Meta assinou. Nunca do texto da mensagem.
async function clienteDoTelefone(tel: string): Promise<Cliente | null> {
  const { data } = await admin.from("assessor_telefones").select("ativo, cliente:assessor_clientes(id,nome,modo,ativo,limite_mensagens_dia,limite_comandos_mes,nivel_ia,nome_empresa,ramo,contas,origem,plano,kit_marca_enviado_em,apelido,preferencias)")
    .eq("telefone", tel).maybeSingle();
  const c = (data as any)?.cliente;
  if (!data?.ativo || !c?.ativo) return null;
  return c as Cliente;
}

async function tentarAtivar(tel: string, texto: string): Promise<string | null> {
  const m = texto.trim().match(/^ativar\s+(\d{6})$/i);
  if (!m) return null;
  const { data: t } = await admin.from("assessor_telefones").select("telefone,codigo_ativacao,codigo_expira_em,tentativas_ativacao,ativo").eq("telefone", tel).maybeSingle();
  if (!t || t.ativo) return "Não encontrei um convite pendente para este número.";
  if ((t.tentativas_ativacao ?? 0) >= 5) return "Muitas tentativas. Peça um novo código para quem te convidou.";
  const valido = t.codigo_ativacao === m[1] && t.codigo_expira_em && new Date(t.codigo_expira_em) > new Date();
  if (!valido) { await admin.from("assessor_telefones").update({ tentativas_ativacao: (t.tentativas_ativacao ?? 0) + 1 }).eq("telefone", tel); return "Código inválido ou vencido."; }
  await admin.from("assessor_telefones").update({ ativo: true, ativado_em: new Date().toISOString(), codigo_ativacao: null, codigo_expira_em: null }).eq("telefone", tel);
  return "ATIVADO";
}

// ---------- perguntas: responde com dados do PRÓPRIO cliente ----------
async function dadosHub() {
  const [cmd, ag, div, emp] = await Promise.all([
    admin.from("comandos").select("codigo,empresa_nome,pilar,titulo,status,criado_em").in("status", ["Recebido", "Em andamento", "Aguardando você"]).order("criado_em", { ascending: false }).limit(40),
    admin.from("agenda_eventos").select("titulo,inicio,dia_inteiro,empresa_slug").eq("responsavel_email", DONO_EMAIL).eq("status", "confirmado")
      .or("cancelado.is.null,cancelado.eq.false").gte("inicio", new Date(Date.now() - 86_400_000).toISOString()).order("inicio").limit(30),
    admin.from("dividas").select("empresa,credor,saldo_pendente,data_ref").eq("ativo", true).limit(40),
    admin.from("empresas").select("slug,nome,fase,status").order("slug"),
  ]);
  return { comandos_abertos: cmd.data, agenda: ag.data, dividas: div.data, empresas: emp.data };
}
async function dadosBasico(clienteId: string) {
  const { data } = await admin.from("assessor_itens").select("tipo,conta,titulo,detalhe,quando,dia_inteiro,valor,status,criado_em")
    .eq("cliente_id", clienteId).or(`status.eq.aberto,criado_em.gte.${new Date(Date.now() - 60 * 86_400_000).toISOString()}`)
    .order("criado_em", { ascending: false }).limit(120);
  return { itens: data };
}
async function responderPergunta(texto: string, dados: unknown, cliente: Cliente, ctx = ""): Promise<string> {
  const prompt = `Você é um assessor pessoal. Agora é ${agoraSP()} (Brasília). Responda a pergunta em português simples, ` +
    `em no máximo 8 linhas, usando SOMENTE os dados abaixo. Se a resposta não estiver nos dados, diga que não encontrou. ` +
    `Nunca invente números. Valores em R$. Datas em formato brasileiro.\n${tom(cliente)}\n` +
    (ctx ? `\nCONVERSA RECENTE:\n${ctx}\n` : "") +
    `\nDADOS:\n${JSON.stringify(dados).slice(0, 24000)}\n\nPERGUNTA:\n${texto}`;
  return (await ia([{ text: prompt }], false, "responder pergunta no WhatsApp")).slice(0, 3500);
}

// ---------- modo básico (clientes do produto) ----------
async function interpretarBasico(texto: string, cliente: Cliente, ctx: string, desf: { id: number; resumo: string }[]) {
  const duas = cliente.contas?.length > 1;
  const prompt = `Você é o assessor pessoal de um cliente no WhatsApp. Agora é ${agoraSP()} (Brasília). Classifique a mensagem (pode vir de áudio com troca de sons parecidos como T/D e P/B: entenda pelo contexto).\n` +
    `Itens possíveis (no máximo 5): tipo = tarefa | compromisso | lembrete | despesa | receita | nota; titulo curto; detalhe; ` +
    `data AAAA-MM-DD e hora HH:MM quando houver (resolva "amanhã", "sexta" a partir de agora); valor em reais para despesa/receita.\n` +
    `Se for PERGUNTA sobre o que ele já registrou (ex.: "quanto gastei esse mês?", "o que tenho amanhã?"), marque "pergunta": true.\n` +
    (duas ? `Esta pessoa tem 2 contas: "pessoal" e "empresa"${cliente.nome_empresa ? ` (empresa: ${cliente.nome_empresa}${cliente.ramo ? ", " + cliente.ramo : ""})` : ""}. ` +
      `Para cada item diga "conta": "empresa" quando for do negócio (clientes, fornecedores, aluguel do ponto, produtos, funcionários) e "pessoal" no resto.\n` : "") +
    `Para lembrete relativo a agora ("daqui 20 minutos") use "em_minutos". Título curto com as palavras da pessoa.\n` +
    `Nunca invente datas, valores ou nomes; se faltar algo essencial, não lance: pergunte em "resposta".\n` +
    regrasConversa(ctx, desf) +
    `Responda SOMENTE JSON: {"pergunta":false,"itens":[{"tipo":"","titulo":"","detalhe":"","data":"","hora":"","em_minutos":null,"valor":null,"conta":"pessoal"}],` +
    `"desfazer":[],"preferencia":{"apelido":"","regra":""},"resposta":""}\n\n${tom(cliente)}\n\nMENSAGEM:\n${texto}`;
  const j = JSON.parse((await ia([{ text: prompt }], true, "interpretar mensagem (cliente)")).replace(/^```(json)?|```$/g, ""));
  const tipos = ["tarefa", "compromisso", "lembrete", "despesa", "receita", "nota"];
  const itens = (Array.isArray(j?.itens) ? j.itens : []).slice(0, 5).filter((i: any) => tipos.includes(i?.tipo)).map((i: any) => {
    const min = Number(i?.em_minutos);
    const rel = Number.isFinite(min) && min > 0 && min < 60 * 24 * 60;
    const temData = rel || /^\d{4}-\d{2}-\d{2}$/.test(String(i?.data ?? ""));
    const temHora = rel || /^\d{2}:\d{2}$/.test(String(i?.hora ?? ""));
    const quando = rel ? new Date(Date.now() + Math.round(min) * 60_000) : temData ? new Date(`${i.data}T${temHora ? i.hora : "00:00"}:00-03:00`) : null;
    const v = Number(i?.valor);
    const conta = cliente.contas?.length === 1 ? cliente.contas[0] : (i?.conta === "empresa" ? "empresa" : "pessoal");
    return { tipo: i.tipo, conta, titulo: String(i?.titulo ?? "").slice(0, 140) || i.tipo, detalhe: String(i?.detalhe ?? "").slice(0, 1000),
      quando, dia_inteiro: temData && !temHora, valor: Number.isFinite(v) && v !== 0 ? Math.round(v * 100) / 100 : null };
  });
  return { pergunta: j?.pergunta === true, itens, desfazer: lerDesfazer(j, desf), preferencia: lerPreferencia(j),
    resposta: String(j?.resposta ?? j?.resposta_curta ?? "").slice(0, 600) };
}

const fmtDH = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const fmtD = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function resumoBasico(clienteId: string, tipo: "agenda" | "status"): Promise<string> {
  let q = admin.from("assessor_itens").select("tipo,titulo,quando,dia_inteiro,valor").eq("cliente_id", clienteId).eq("status", "aberto");
  q = tipo === "agenda" ? q.in("tipo", ["compromisso", "lembrete"]).gte("quando", new Date().toISOString()).order("quando").limit(10)
    : q.in("tipo", ["tarefa", "lembrete"]).order("criado_em", { ascending: false }).limit(10);
  const { data } = await q;
  if (!data?.length) return tipo === "agenda" ? "Nenhum compromisso pela frente." : "Nenhuma tarefa aberta.";
  return (tipo === "agenda" ? "Próximos compromissos:\n" : "Tarefas abertas:\n") + data.map((i: any) =>
    `• ${i.quando ? (i.dia_inteiro ? fmtD.format(new Date(i.quando)) : fmtDH.format(new Date(i.quando))) + " · " : ""}${i.titulo}`).join("\n");
}

const AJUDA_BASICO = "Sou seu A8 Assessor. É só falar comigo por texto ou áudio, do seu jeito. Por exemplo:\n" +
  "• \"Reunião sexta às 15h com o João\"\n• \"Me lembra daqui 20 minutos de tirar o bolo do forno\"\n• \"Pagar o boleto da luz dia 10\"\n" +
  "• \"Gastei 80 no mercado\" ou a foto do comprovante\n• \"Quanto gastei esse mês?\" ou \"O que tenho amanhã?\"\n" +
  "Eu te aviso na hora dos lembretes e mando um resumo às 8h. Se eu entender algo errado, fala *desfazer*.";


// ---------- boas-vindas, kit de marca e ofertas (clientes que vieram do site) ----------
const RODAPE_A8 = "— Feito pela A8 Company · a8company.com.br";

async function ofertaDoRamo(cliente: Cliente): Promise<string | null> {
  if (!cliente.ramo) return null;
  const { data } = await admin.from("a8_ofertas_ramo").select("palavras,mensagem").eq("ativo", true);
  const r = cliente.ramo.toLowerCase();
  const o = (data ?? []).find((x: any) => (x.palavras ?? []).some((p: string) => r.includes(p.toLowerCase())));
  return o?.mensagem ?? null;
}

async function boasVindas(cliente: Cliente, tel: string) {
  const { data: ass } = await admin.from("a8_assinaturas").select("status,fim").eq("assessor_cliente_id", cliente.id).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  const partes = [`Pronto, ${cliente.nome.split(" ")[0]}! Seu número foi ativado no A8 Assessor. 🎉`];
  if (ass?.status === "teste" && ass.fim) partes.push(`Seu teste grátis vai até ${new Date(ass.fim + "T12:00:00-03:00").toLocaleDateString("pt-BR")}.`);
  if (cliente.contas?.length > 1) partes.push(`Você tem 2 contas: *pessoal* e *empresa*${cliente.nome_empresa ? ` (${cliente.nome_empresa})` : ""}. Eu separo sozinho; se quiser, diga no fim: "(empresa)" ou "(pessoal)".`);
  partes.push(cliente.modo === "hub" ? AJUDA : AJUDA_BASICO);
  await enviar(tel, partes.join("\n\n"));
  if (cliente.nome_empresa) {
    try { await enviarKitMarca(cliente, tel); } catch { /* fica pendente; a fila tenta de novo */ }
  }
  const oferta = await ofertaDoRamo(cliente);
  if (oferta) await enviar(tel, oferta);
}

async function enviarKitMarca(cliente: Cliente, tel: string) {
  const { data: c } = await admin.from("assessor_clientes").select("nome_empresa,ramo,cidade,historia_marca,cores_preferidas,kit_marca_tentativas").eq("id", cliente.id).single();
  if (!c?.nome_empresa) return;
  await admin.from("assessor_clientes").update({ kit_marca_tentativas: (c.kit_marca_tentativas ?? 0) + 1 }).eq("id", cliente.id);
  const prompt = `Você é estrategista de marca da A8 Company. Crie um KIT DE MARCA SIMPLES, em português do Brasil, para enviar no WhatsApp.\n` +
    `Empresa: ${c.nome_empresa}. Ramo: ${c.ramo || "não informado"}. Cidade: ${c.cidade || "não informada"}.\n` +
    `Como nasceu (palavras do dono): ${c.historia_marca || "não informado — escreva de forma genérica e verdadeira, sem inventar fatos, datas ou nomes"}.\n` +
    `Cores que o dono gosta: ${c.cores_preferidas || "não informado"}.\n` +
    `Formato WhatsApp (use *negrito*, sem tabelas, no máximo 2.800 caracteres):\n` +
    `*História da marca* (1 parágrafo, até 90 palavras, sem inventar fatos)\n*Propósito* (1 frase)\n*Tom de voz* (3 tópicos curtos)\n` +
    `*3 opções de slogan*\n*Paleta sugerida* (3 cores harmônicas com nome e código HEX, respeitando as cores que ele gosta)\n` +
    `*Fontes sugeridas* (2 fontes gratuitas do Google Fonts: título e texto)\n*Regras de uso do logo* (3 tópicos)\n*5 ideias de posts* para as redes.\n` +
    `Não prometa registro de marca nem resultados. Não use o nome de outras marcas.`;
  const kit = (await ia([{ text: prompt }], false, "kit de marca (brinde)")).slice(0, 3200);
  await enviar(tel, `🎁 *Seu kit de marca grátis — ${c.nome_empresa}*\n\n${kit}\n\n${RODAPE_A8}\n` +
    `Quer proteger o nome da sua marca? Responda *MARCA* e a A8 Marcas faz a busca no INPI para você.`);
  await admin.from("assessor_clientes").update({ kit_marca_enviado_em: new Date().toISOString() }).eq("id", cliente.id);
}

// Kits que falharam (IA fora do ar): tenta de novo pela fila, só dentro da janela de 24h do WhatsApp
async function kitsPendentes() {
  const { data } = await admin.from("assessor_clientes").select("id").eq("ativo", true).eq("origem", "site").not("nome_empresa", "is", null)
    .is("kit_marca_enviado_em", null).lt("kit_marca_tentativas", 10).limit(5);
  for (const r of data ?? []) {
    const { data: t } = await admin.from("assessor_telefones").select("telefone,ultima_entrada_em").eq("cliente_id", r.id).eq("ativo", true)
      .gte("ultima_entrada_em", new Date(Date.now() - 23 * 3_600_000).toISOString()).limit(1).maybeSingle();
    if (!t) continue;
    const cli = await clienteDoTelefone(t.telefone);
    if (cli) { try { await enviarKitMarca(cli, t.telefone); } catch { /* tenta na próxima */ } }
  }
}

async function registrarLead(cliente: Cliente, titulo: string, pedido: string) {
  await admin.rpc("registrar_comando", { p_titulo: `${titulo}: ${cliente.nome_empresa ?? cliente.nome}`.slice(0, 80),
    p_pedido: `${pedido} Cliente do A8 Assessor (id ${cliente.id}). Contato só pelo próprio assessor ou com autorização do Lucas.`,
    p_empresa_slug: "a8", p_pilar: "Comercial", p_responsavel: "Gestão — CEO A8 Company" });
}

// Teste grátis vencido ou assinatura encerrada (só clientes do produto)
async function acessoBloqueado(cliente: Cliente): Promise<string | null> {
  if (cliente.modo === "hub") return null;
  const { data: a } = await admin.from("a8_assinaturas").select("status,fim").eq("assessor_cliente_id", cliente.id).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (!a) return null;
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  if (a.status === "teste" && a.fim && a.fim < hoje) return "Seu teste grátis do A8 Assessor terminou. Para continuar, responda *ASSINAR* que a A8 te envia o link de pagamento. Seus registros continuam guardados.";
  if (["cancelada", "suspensa"].includes(a.status) && (!a.fim || a.fim < hoje)) return "Sua assinatura do A8 Assessor está encerrada. Para voltar, responda *ASSINAR*.";
  return null;
}

// ---------- desfazer (últimas 2 horas) e cancelar ----------
// "desfazer" sozinho: 1 registro recente → desfaz; vários → pergunta quais (a resposta vem pela conversa).
async function desfazer(cliente: Cliente, tel: string): Promise<string> {
  const lista = await desfaziveis(cliente, tel);
  const n = nomeDe(cliente);
  if (!lista.length) return `${n ? n + ", não" : "Não"} achei nada lançado nas últimas 2 horas para desfazer.`;
  if (lista.length === 1) {
    const k = await desfazerMensagem(cliente, lista[0].id);
    return k ? `Pronto, desfiz: ${lista[0].resumo}.` : "Esse já não dá para desfazer, porque alguém já começou a trabalhar nele.";
  }
  const ops = lista.slice(0, 4).map((d, i) => `${i + 1}) ${d.resumo}`).join("\n");
  return `Tenho ${lista.length} lançamentos recentes:\n${ops}\nQual eu desfaço? Pode responder com o número, "todos" ou "o último".`;
}

async function desfazerVarios(cliente: Cliente, ids: number[]): Promise<string> {
  const lista = await desfaziveis(cliente, "");
  const feitos: string[] = [];
  for (const id of ids) if (await desfazerMensagem(cliente, id)) feitos.push(lista.find((d) => d.id === id)?.resumo ?? "registro");
  if (!feitos.length) return "Não consegui desfazer, porque esses já estavam em andamento.";
  return `Pronto, desfiz: ${feitos.join(" e ")}.`;
}

async function desfazerMensagem(cliente: Cliente, msgId: number): Promise<number> {
  const { data: m } = await admin.from("assessor_wa_mensagens").select("id,criados").eq("id", msgId).eq("cliente_id", cliente.id).is("desfeita_em", null).maybeSingle();
  if (!m) return 0;
  const c = (m.criados ?? {}) as Record<string, string[]>;
  let n = 0;
  if (c.itens?.length) {
    const { data } = await admin.from("assessor_itens").update({ status: "cancelado" }).eq("cliente_id", cliente.id).in("id", c.itens).select("id");
    n += data?.length ?? 0;
  }
  if (cliente.modo === "hub" && c.agenda?.length) {
    const { data } = await admin.from("agenda_eventos").update({ cancelado: true, google_pendente: false })
      .in("id", c.agenda).eq("sistema_origem", "assessor-whatsapp").select("id,google_id");
    n += data?.length ?? 0;
  }
  if (cliente.modo === "hub" && c.comandos?.length) {
    const { data } = await admin.from("comandos").update({ status: "Não feito", motivo_nao_feito: "Desfeito pelo Lucas no WhatsApp", proximo_passo: "Nenhum" })
      .in("codigo", c.comandos).eq("status", "Recebido").select("codigo");
    n += data?.length ?? 0;
  }
  await admin.from("assessor_wa_mensagens").update({ desfeita_em: new Date().toISOString() }).eq("id", m.id);
  return n;
}

async function cancelarAssinatura(cliente: Cliente): Promise<string> {
  await admin.from("a8_assinaturas").update({ status: "cancelada", fim: new Date().toISOString().slice(0, 10), motivo_cancelamento: "Pedido pelo WhatsApp" })
    .eq("assessor_cliente_id", cliente.id).in("status", ["teste", "ativa", "atrasada"]);
  await admin.rpc("registrar_comando", { p_titulo: `Cancelamento A8 Assessor: ${cliente.nome}`.slice(0, 80),
    p_pedido: `O cliente ${cliente.nome} pediu cancelamento pelo WhatsApp. Acesso segue até o fim do período pago; contatar só se ele autorizar.`,
    p_empresa_slug: "a8", p_pilar: "Comercial", p_responsavel: "Gestão — CEO A8 Company" });
  return "Cancelamento registrado. Seu acesso continua até o fim do período já pago e não haverá novas cobranças. Se mudar de ideia, é só me chamar.";
}

// ---------- mensagens que o assessor puxa (lembretes e resumo) ----------
// Dentro de 24h da última mensagem do cliente: texto livre. Fora disso: mensagem-modelo aprovada no Meta (WA_TEMPLATE_AVISO).
async function enviarProativo(cli: string | null, tel: string, tipo: "lembrete" | "resumo", ref: string, texto: string) {
  const { error: dup } = await admin.from("assessor_envios").insert({ cliente_id: cli, telefone: tel, tipo, ref_id: ref, status: "enviando" });
  if (dup) return "duplicado";
  const marcar = (o: Record<string, unknown>) => admin.from("assessor_envios").update(o).eq("tipo", tipo).eq("ref_id", ref).eq("telefone", tel);
  try {
    const { data: t } = await admin.from("assessor_telefones").select("ultima_entrada_em").eq("telefone", tel).maybeSingle();
    const naJanela = t?.ultima_entrada_em && Date.now() - new Date(t.ultima_entrada_em).getTime() < 23.5 * 3_600_000;
    if (naJanela) { await enviar(tel, texto); await marcar({ status: "enviado", modo: "texto" }); return "texto"; }
    const modelo = env("WA_TEMPLATE_AVISO");
    if (!modelo) { await marcar({ status: "pendente", modo: "sem_janela", erro: "fora da janela de 24h e sem mensagem-modelo aprovada" }); return "sem_janela"; }
    const param = texto.replace(/\s*\n+\s*/g, " · ").replace(/\s{4,}/g, " ").slice(0, 900);
    const r = await fetch(`${GRAPH}/${env("WA_PHONE_NUMBER_ID")}/messages`, {
      method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: tel, type: "template",
        template: { name: modelo, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: param }] }] } }),
    });
    if (!r.ok) throw new Error(`modelo HTTP ${r.status}: ${ocultar(await r.text())}`);
    await marcar({ status: "enviado", modo: "modelo" }); return "modelo";
  } catch (e) { await marcar({ status: "erro", erro: ocultar((e as Error).message) }); return "erro"; }
}

// Telefone para avisos: o último número em que a pessoa falou com o assessor.
async function telefoneDeAviso(clienteId: string): Promise<string | null> {
  const { data } = await admin.from("assessor_telefones").select("telefone").eq("cliente_id", clienteId).eq("ativo", true)
    .not("ultima_entrada_em", "is", null).order("ultima_entrada_em", { ascending: false }).limit(1).maybeSingle();
  return data?.telefone ?? null;
}

async function rodarLembretes() {
  const agora = new Date();
  // Agenda do Hub (Lucas): avisa no WhatsApp 10 min antes de cada compromisso com horário.
  const { data: hubs } = await admin.from("assessor_clientes").select("id,nome,apelido").eq("modo", "hub").eq("ativo", true);
  for (const h of hubs ?? []) {
    const tel = await telefoneDeAviso(h.id); if (!tel) continue;
    const { data: evs } = await admin.from("agenda_eventos").select("id,titulo,inicio,local").eq("responsavel_email", DONO_EMAIL).eq("status", "confirmado")
      .or("cancelado.is.null,cancelado.eq.false").eq("dia_inteiro", false)
      .gte("inicio", new Date(agora.getTime() - 2 * 60_000).toISOString()).lte("inicio", new Date(agora.getTime() + 11 * 60_000).toISOString()).limit(10);
    for (const e of evs ?? []) {
      const n = nomeDe(h as any);
      await enviarProativo(h.id, tel, "lembrete", `ag:${e.id}`,
        `${n ? n + ", " : ""}${quandoHumano(new Date(e.inicio), false).replace(/^hoje /, "")} você tem: ${e.titulo}${e.local ? ` (${e.local})` : ""}. ⏰`);
    }
  }
  const { data: itens } = await admin.from("assessor_itens").select("id,cliente_id,telefone,tipo,titulo,quando,dia_inteiro")
    .eq("status", "aberto").is("avisado_em", null).in("tipo", ["lembrete", "compromisso", "tarefa"]).not("quando", "is", null)
    .lte("quando", new Date(agora.getTime() + 15 * 60_000).toISOString()).gte("quando", new Date(agora.getTime() - 86_400_000).toISOString()).limit(100);
  let n = 0;
  for (const i of itens ?? []) {
    const q = new Date(i.quando);
    // Dia inteiro: avisa a partir das 8h do dia (Brasília). Com horário: avisa até 10 min antes.
    // Lembrete: avisa na hora pedida. Compromisso/tarefa: 10 min antes.
    const prazo = i.dia_inteiro ? new Date(q.getTime() + 8 * 3_600_000) : new Date(q.getTime() - (i.tipo === "lembrete" ? 0 : 10 * 60_000));
    if (agora < prazo) continue;
    const { data: cli } = await admin.from("assessor_clientes").select("ativo,nome,apelido").eq("id", i.cliente_id).maybeSingle();
    if (!cli?.ativo) continue;
    const tel = i.telefone ?? await telefoneDeAviso(i.cliente_id);
    const nm = nomeDe(cli as any);
    const txt = i.tipo === "lembrete"
      ? `${nm ? nm + ", " : ""}passando para lembrar: ${i.titulo}. ⏰`
      : `${nm ? nm + ", " : ""}${i.dia_inteiro ? "hoje" : quandoHumano(q, false).replace(/^hoje /, "")} você tem: ${i.titulo}. ⏰`;
    if (tel) await enviarProativo(i.cliente_id, tel, "lembrete", i.id, txt);
    await admin.from("assessor_itens").update({ avisado_em: new Date().toISOString() }).eq("id", i.id);
    n++;
  }
  return n;
}

async function rodarResumo() {
  const hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const ini = new Date(`${hojeSP}T00:00:00-03:00`); const fim = new Date(ini.getTime() + 86_400_000);
  const { data: tels } = await admin.from("assessor_telefones")
    .select("telefone,cliente_id,cliente:assessor_clientes(id,nome,modo,ativo,contas)").eq("ativo", true).eq("resumo_diario", true).not("ultima_entrada_em", "is", null);
  let n = 0;
  for (const t of tels ?? []) {
    const c = (t as any).cliente; if (!c?.ativo) continue;
    const linhas: string[] = [`Bom dia! Seu resumo de ${fmtD.format(ini)}:`];
    if (c.modo === "hub") {
      const { data: ag } = await admin.from("agenda_eventos").select("titulo,inicio,dia_inteiro").eq("responsavel_email", DONO_EMAIL).eq("status", "confirmado")
        .or("cancelado.is.null,cancelado.eq.false").gte("inicio", ini.toISOString()).lt("inicio", fim.toISOString()).order("inicio").limit(12);
      const { count: abertos } = await admin.from("comandos").select("id", { count: "exact", head: true }).in("status", ["Recebido", "Em andamento", "Aguardando você"]);
      const { data: aguardando } = await admin.from("comandos").select("codigo,titulo").eq("status", "Aguardando você").order("criado_em").limit(3);
      linhas.push(ag?.length ? `📅 Agenda:\n${ag.map((e: any) => `• ${e.dia_inteiro ? "dia todo" : fmtDH.format(new Date(e.inicio)).slice(-5)} · ${e.titulo}`).join("\n")}` : "📅 Agenda livre hoje.");
      linhas.push(`📌 ${abertos ?? 0} comandos abertos na Central.`);
      if (aguardando?.length) linhas.push(`Esperando você:\n${aguardando.map((x: any) => `• ${x.codigo} · ${x.titulo}`).join("\n")}`);
    } else {
      const { data: hoje } = await admin.from("assessor_itens").select("titulo,quando,dia_inteiro").eq("cliente_id", c.id).eq("status", "aberto")
        .in("tipo", ["compromisso", "lembrete", "tarefa"]).gte("quando", ini.toISOString()).lt("quando", fim.toISOString()).order("quando");
      const { count: tarefas } = await admin.from("assessor_itens").select("id", { count: "exact", head: true }).eq("cliente_id", c.id).eq("status", "aberto").eq("tipo", "tarefa");
      const { data: gastos } = await admin.from("assessor_itens").select("valor,conta").eq("cliente_id", c.id).eq("tipo", "despesa").neq("status", "cancelado")
        .gte("criado_em", new Date(ini.getTime() - 7 * 86_400_000).toISOString());
      const soma = (f: (g: any) => boolean) => (gastos ?? []).filter(f).reduce((a: number, g: any) => a + Number(g.valor ?? 0), 0);
      const total = soma(() => true);
      if ((c.contas ?? []).length > 1) linhas.push(`💼 Últimos 7 dias — pessoal: ${brl(soma((g) => g.conta !== "empresa"))} · empresa: ${brl(soma((g) => g.conta === "empresa"))}`);
      linhas.push(hoje?.length ? `📅 Hoje:\n${hoje.map((e: any) => `• ${e.dia_inteiro ? "dia todo" : fmtDH.format(new Date(e.quando)).slice(-5)} · ${e.titulo}`).join("\n")}` : "📅 Nada marcado para hoje.");
      linhas.push(`✅ ${tarefas ?? 0} tarefas abertas · 💸 ${brl(total)} em gastos nos últimos 7 dias.`);
    }
    linhas.push("Para não receber mais, mande *parar resumo*.");
    const r = await enviarProativo(c.id, t.telefone, "resumo", hojeSP, linhas.join("\n\n"));
    if (r === "texto" || r === "modelo") n++;
  }
  return n;
}

// Saudação humana: "Bom dia, Lucas! Hoje você tem 3 compromissos, o primeiro às 10h (Reunião com o Gilmar). No que posso ajudar?"
async function saudacao(c: Cliente): Promise<string> {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date()));
  const oi = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const n = nomeDe(c);
  const hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const fim = new Date(new Date(`${hojeSP}T00:00:00-03:00`).getTime() + 86_400_000).toISOString();
  let evs: { titulo: string; quando: string; dia_inteiro: boolean }[] = [];
  if (c.modo === "hub") {
    const { data } = await admin.from("agenda_eventos").select("titulo,inicio,dia_inteiro").eq("responsavel_email", DONO_EMAIL).eq("status", "confirmado")
      .or("cancelado.is.null,cancelado.eq.false").gte("inicio", new Date().toISOString()).lt("inicio", fim).order("inicio").limit(10);
    evs = (data ?? []).map((e: any) => ({ titulo: e.titulo, quando: e.inicio, dia_inteiro: e.dia_inteiro }));
  } else {
    const { data } = await admin.from("assessor_itens").select("titulo,quando,dia_inteiro").eq("cliente_id", c.id).eq("status", "aberto")
      .in("tipo", ["compromisso", "lembrete"]).gte("quando", new Date().toISOString()).lt("quando", fim).order("quando").limit(10);
    evs = (data ?? []) as any;
  }
  const comHora = evs.filter((e) => !e.dia_inteiro);
  const agenda = !evs.length ? "Sua agenda está livre pelo resto do dia." :
    `Ainda hoje você tem ${evs.length === 1 ? "1 compromisso" : evs.length + " compromissos"}` +
    (comHora.length ? `, o próximo ${quandoHumano(new Date(comHora[0].quando), false).replace(/^hoje /, "")} (${comHora[0].titulo})` : "") + ".";
  return `${oi}${n ? ", " + n : ""}! ${agenda} No que posso ajudar?`;
}

// ---------- processamento de uma mensagem ----------
const MAX_TENTATIVAS = 36; // ~6 horas tentando a cada 10 min

async function processar(msg: any) {
  const de = String(msg.from ?? "");
  const { data: ins } = await admin.from("assessor_wa_mensagens")
    .insert({ wa_message_id: msg.id, de, tipo: msg.type, bruto: msg }).select("id").maybeSingle();
  if (!ins) return; // mensagem repetida (o Meta reenvia): ignora
  await executar(ins.id, msg, 0);
}

async function executar(rowId: number, msg: any, tentativas: number) {
  const de = String(msg.from ?? "");
  const upd = (o: Record<string, unknown>) => admin.from("assessor_wa_mensagens").update(o).eq("id", rowId);
  let texto = ""; let transcrito = false;
  try {
    const { data: cfg } = await admin.from("assessor_wa_config").select("ligado").eq("id", 1).single();
    if (!cfg?.ligado) { await upd({ status: "ignorada", erro: "assessor desligado" }); return; }

    const cliente = await clienteDoTelefone(de);
    if (!cliente) {
      // Número desconhecido: só aceita "ATIVAR 123456". Nunca mostra dado nenhum.
      const r = msg.type === "text" ? await tentarAtivar(de, String(msg.text?.body ?? "")) : null;
      if (r === "ATIVADO") {
        await upd({ status: "ativacao", resposta: "ativado", texto: null, bruto: null });
        await admin.from("assessor_telefones").update({ ultima_entrada_em: new Date().toISOString() }).eq("telefone", de);
        const novo = await clienteDoTelefone(de);
        if (novo) await boasVindas(novo, de);
        return;
      }
      if (r) { await upd({ status: "ativacao", resposta: r, texto: null, bruto: null }); await enviar(de, r); return; }
      const { count } = await admin.from("assessor_wa_mensagens").select("id", { count: "exact", head: true })
        .eq("de", de).eq("status", "nao_cadastrado").gte("criado_em", new Date(Date.now() - 86_400_000).toISOString());
      await upd({ status: "nao_cadastrado", bruto: null });
      if ((count ?? 0) === 0) await enviar(de, "Este número não está cadastrado no A8 Assessor. Se você recebeu um convite, mande: ATIVAR seguido do código de 6 dígitos.");
      return;
    }
    await upd({ cliente_id: cliente.id });
    await admin.from("assessor_telefones").update({ ultima_entrada_em: new Date().toISOString() }).eq("telefone", de);

    if (tentativas === 0) {
      const { count } = await admin.from("assessor_wa_mensagens").select("id", { count: "exact", head: true })
        .eq("cliente_id", cliente.id).gte("criado_em", new Date(Date.now() - 86_400_000).toISOString());
      if ((count ?? 0) > cliente.limite_mensagens_dia) {
        await upd({ status: "bloqueada", erro: "limite diário do plano" });
        await enviar(de, "Você chegou ao limite de mensagens de hoje do seu plano. Amanhã eu volto a registrar normalmente.");
        return;
      }
      const inicioMes = new Date(); inicioMes.setUTCDate(1); inicioMes.setUTCHours(3, 0, 0, 0);
      const { count: noMes } = await admin.from("assessor_wa_mensagens").select("id", { count: "exact", head: true })
        .eq("cliente_id", cliente.id).in("status", ["registrada", "respondida"]).gte("criado_em", inicioMes.toISOString());
      if ((noMes ?? 0) > cliente.limite_comandos_mes) {
        await upd({ status: "bloqueada", erro: "limite mensal do plano" });
        await enviar(de, "Você chegou ao limite mensal do seu plano. Fale com a A8 para ampliar.");
        return;
      }
    }

    if (msg.type === "text") texto = String(msg.text?.body ?? "").trim();
    else if (msg.type === "audio") {
      const { data: row } = await admin.from("assessor_wa_mensagens").select("texto,transcrito").eq("id", rowId).single();
      if (row?.transcrito && row?.texto) { texto = row.texto; transcrito = true; }
      else {
        const a = await baixarMidia(msg.audio.id);
        texto = await ia([{ text: instrAudio(await vocabularioDo(cliente)) }, { inline_data: { mime_type: a.mime, data: a.b64 } }], false, "áudio WhatsApp → texto");
        transcrito = true;
        if (/\[?SEM_FALA\]?/i.test(texto)) { await upd({ status: "sem_fala" }); await enviar(de, "Não consegui ouvir fala nesse áudio. Pode mandar de novo?"); return; }
      }
    } else if (msg.type === "image" || msg.type === "document") {
      const { data: row } = await admin.from("assessor_wa_mensagens").select("texto,transcrito").eq("id", rowId).single();
      const legenda = String(msg.image?.caption ?? msg.document?.caption ?? "").trim();
      if (row?.transcrito && row?.texto) { texto = row.texto; transcrito = true; }
      else {
        const mime = String(msg.document?.mime_type ?? msg.image?.mime_type ?? "");
        if (msg.type === "document" && !/^(application\/pdf|image\/)/.test(mime)) {
          await upd({ status: "ignorada", erro: `documento ${mime}` }); await enviar(de, "Consigo ler fotos e PDFs. Esse tipo de arquivo eu ainda não leio."); return;
        }
        const a = await baixarMidia(msg.type === "image" ? msg.image.id : msg.document.id);
        const leitura = await ia([{ text: INSTR_IMAGEM + (legenda ? ` Legenda do usuário: "${legenda}".` : "") },
          { inline_data: { mime_type: a.mime, data: a.b64 } }], false, "foto/PDF WhatsApp → texto");
        if (/\[?ILEGIVEL\]?/i.test(leitura)) { await upd({ status: "sem_fala", erro: "imagem ilegível" }); await enviar(de, "Não consegui ler essa imagem. Pode mandar uma foto mais nítida ou escrever o valor?"); return; }
        texto = `Enviei ${msg.type === "image" ? "a foto de" : "o PDF de"} um documento: ${leitura}${legenda ? ` | Minha legenda: ${legenda}` : ""}`;
        transcrito = true;
      }
    } else { await upd({ status: "ignorada", erro: `tipo ${msg.type}` }); await enviar(de, "Eu entendo texto, áudio, foto e PDF."); return; }
    if (texto.length > 4000) texto = texto.slice(0, 4000);
    await upd({ texto, transcrito });

    const t = texto.toLowerCase().trim().replace(/[.!?]$/, "");
    if (cliente.modo !== "hub" && ["assinar", "quero assinar"].includes(t)) {
      await registrarLead(cliente, "Assinatura A8 Assessor", `O cliente pediu para assinar o plano ${cliente.plano ?? ""}. Enviar o link de pagamento.`);
      const r = "Perfeito! Já pedi seu link de pagamento; ele chega aqui mesmo no WhatsApp. Enquanto isso seus registros ficam guardados.";
      await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    const bloqueio = await acessoBloqueado(cliente);
    if (bloqueio) { await enviar(de, bloqueio); await upd({ status: "bloqueada", erro: "assinatura", resposta: bloqueio }); return; }
    if (cliente.modo !== "hub" && ["marca", "registrar marca"].includes(t)) {
      await registrarLead(cliente, "Lead A8 Marcas", `O cliente quer proteger a marca "${cliente.nome_empresa ?? ""}" (ramo: ${cliente.ramo ?? "-"}). Fazer busca de viabilidade no INPI e enviar proposta.`);
      const r = "Ótimo! Passei para a A8 Marcas. Eles fazem a busca do seu nome no INPI e te mandam a proposta por aqui.";
      await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    if (cliente.modo !== "hub" && ["quero app", "quero o app"].includes(t)) {
      await registrarLead(cliente, "Lead app do ramo", `O cliente (${cliente.ramo ?? "ramo não informado"}) quer conhecer o app do ramo junto com o assessor.`);
      const r = "Anotado! A A8 vai te mostrar o app com a sua marca por aqui mesmo.";
      await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    if (cliente.modo !== "hub" && ["kit", "kit da marca", "meu kit"].includes(t)) {
      if (!cliente.nome_empresa) { const r = "O kit de marca é para quem cadastrou uma empresa. Quer incluir? Fale com a A8."; await enviar(de, r); await upd({ status: "respondida", resposta: r }); return; }
      if (cliente.kit_marca_enviado_em && Date.now() - new Date(cliente.kit_marca_enviado_em).getTime() < 86_400_000) {
        const r = "Seu kit de marca já foi enviado hoje — é só rolar a conversa para cima."; await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
      }
      await enviarKitMarca(cliente, de); await upd({ status: "respondida", resposta: "kit de marca" }); return;
    }
    const ajuda = cliente.modo === "hub" ? AJUDA : AJUDA_BASICO;
    if (["ajuda", "menu", "o que você faz", "como funciona"].includes(t)) { await enviar(de, ajuda); await upd({ status: "respondida", resposta: ajuda }); return; }
    if (/^(oi+|ol[aá]|e a[ií]|bom dia|boa tarde|boa noite|opa|eai)$/.test(t)) {
      const r = await saudacao(cliente); await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    if (["status", "abertos", "pendentes"].includes(t)) {
      const s = cliente.modo === "hub" ? await statusAbertos() : await resumoBasico(cliente.id, "status");
      await enviar(de, s); await upd({ status: "respondida", resposta: s }); return;
    }
    const ens = texto.match(/^(?:aprender|aprenda|corrigir|corrija)\s*:?\s*(.{1,60}?)(?:\s*=\s*|\s+é\s+)(.{1,60})$/i);
    if (ens) {
      const { data: c0 } = await admin.from("assessor_clientes").select("vocabulario").eq("id", cliente.id).maybeSingle();
      const voc = [...(((c0 as any)?.vocabulario ?? []) as string[]), `"${ens[1].trim()}" = ${ens[2].trim()}`].slice(-200);
      await admin.from("assessor_clientes").update({ vocabulario: voc }).eq("id", cliente.id);
      const r = `Anotado! Quando eu ouvir "${ens[1].trim()}", vou entender "${ens[2].trim()}".`;
      await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    if (t === "desfazer" || t === "desfaz") {
      const r = await desfazer(cliente, de);
      await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    if (t === "parar resumo" || t === "voltar resumo") {
      const liga = t === "voltar resumo";
      await admin.from("assessor_telefones").update({ resumo_diario: liga }).eq("telefone", de);
      const r = liga ? "Combinado, volto a mandar o resumo às 8h." : "Combinado, não mando mais o resumo das 8h. Para voltar, mande *voltar resumo*.";
      await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    if (cliente.modo !== "hub" && (t === "cancelar assinatura" || t === "cancelar plano")) {
      const r = await cancelarAssinatura(cliente);
      await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
    }
    if (["agenda", "compromissos"].includes(t)) {
      const s = cliente.modo === "hub" ? await agendaProxima() : await resumoBasico(cliente.id, "agenda");
      await enviar(de, s); await upd({ status: "respondida", resposta: s }); return;
    }

    const partes: string[] = [];
    const n = nomeDe(cliente);
    if (tentativas > 0) partes.push(`${n ? n + ", as" : "As"} IAs voltaram e processei a mensagem que estava guardada.`);
    const codigos: string[] = [];
    let criados: Record<string, string[]> | null = null;
    const ctx = await conversaRecente(cliente, rowId);
    const desf = await desfaziveis(cliente, de);

    // Respostas comuns aos dois modos: desfazer pela conversa e preferências
    const tratarComum = async (it: any): Promise<boolean> => {
      if (it.desfazer?.length) {
        const r = await desfazerVarios(cliente, it.desfazer);
        await enviar(de, r); await upd({ status: "respondida", resposta: r }); return true;
      }
      if (it.preferencia?.apelido || it.preferencia?.regra) {
        const patch: Record<string, unknown> = {};
        if (it.preferencia.apelido) patch.apelido = it.preferencia.apelido;
        if (it.preferencia.regra) patch.preferencias = [...(cliente.preferencias ?? []), it.preferencia.regra].slice(-30);
        await admin.from("assessor_clientes").update(patch).eq("id", cliente.id);
        const nome = it.preferencia.apelido || n;
        const temOutra = (it.comandos?.length || it.agenda?.length || it.lembretes?.length || it.itens?.length);
        if (!temOutra) {
          const r = it.resposta || `Combinado${nome ? ", " + nome : ""}! Vou lembrar disso daqui pra frente.`;
          await enviar(de, r); await upd({ status: "respondida", resposta: r }); return true;
        }
      }
      return false;
    };

    if (cliente.modo === "hub") {
      const it = await interpretar(texto, cliente, ctx, desf);
      await upd({ interpretacao: { pergunta: it.pergunta, comandos: it.comandos, agenda: it.agenda, lembretes: it.lembretes.map((l: any) => ({ titulo: l.titulo })), desfazer: it.desfazer } });
      if (await tratarComum(it)) return;
      if (it.pergunta) {
        const r = await responderPergunta(texto, await dadosHub(), cliente, ctx);
        partes.push(r); const resp = partes.join("\n\n");
        await enviar(de, resp); await upd({ status: "respondida", resposta: resp }); return;
      }
      if (!it.comandos.length && !it.agenda.length && !it.lembretes.length) {
        const r = it.resposta || `Não entendi bem${n ? ", " + n : ""}. Pode me falar de outro jeito?`;
        await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
      }
      const linhas: string[] = [];
      const cmdNovos: string[] = []; const agIds: string[] = []; const itIds: string[] = [];
      let avisoAntes = false;
      for (const a of it.agenda) {
        const emp = it.porSlug.get(a.empresa_slug);
        const r = await lancarAgenda(a, emp, texto);
        if (!r.ok) { linhas.push(`Não consegui lançar "${a.titulo}" na agenda, vou verificar.`); continue; }
        agIds.push(r.id);
        if (!r.diaInteiro) avisoAntes = true;
        linhas.push(`Marquei ${a.titulo.replace(/^./, (x: string) => x.toLowerCase())}, ${quandoHumano(r.inicio, r.diaInteiro)}${emp && !["grupo", "pessoal"].includes(emp.slug) ? ` (${emp.nome})` : ""}.`);
      }
      for (const l of it.lembretes) {
        const { data: novo } = await admin.from("assessor_itens").insert({ cliente_id: cliente.id, telefone: de, tipo: "lembrete", conta: "pessoal",
          titulo: l.titulo, quando: l.quando.toISOString(), dia_inteiro: l.diaInteiro, origem_mensagem_id: rowId }).select("id").maybeSingle();
        if (novo?.id) itIds.push(novo.id);
        linhas.push(`${quandoHumano(l.quando, l.diaInteiro).replace(/^./, (x) => x.toUpperCase())} eu te lembro: ${l.titulo}.`);
      }
      for (const c of it.comandos) {
        const nome = it.porSlug.get(c.empresa_slug)?.nome ?? c.empresa_slug;
        const { data, error } = await admin.rpc("registrar_comando", { p_titulo: c.titulo, p_pedido: c.pedido, p_empresa_slug: c.empresa_slug, p_pilar: c.pilar, p_responsavel: `Gestão — CEO ${nome}` });
        if (error) { linhas.push(`Não consegui registrar "${c.titulo}", vou verificar.`); continue; }
        const r0 = Array.isArray(data) ? data[0] : data;
        codigos.push(r0?.codigo);
        if (r0?.acao === "novo" && r0?.codigo) cmdNovos.push(r0.codigo);
        const quem = ["grupo", "pessoal"].includes(c.empresa_slug) ? "Passei para o time" : `Passei para o CEO da ${nome}`;
        linhas.push(r0?.acao && r0.acao !== "novo" ? `Isso já estava pedido (${c.titulo}); juntei ao pedido que existia.` : `${quem}: ${c.titulo}.`);
      }
      partes.push(`${abertura(n)} ${linhas.join("\n")}`);
      if (avisoAntes) partes.push("Te aviso aqui 10 minutos antes.");
      if (it.resposta && /\?/.test(it.resposta)) partes.push(it.resposta);
      criados = { comandos: cmdNovos, agenda: agIds, itens: itIds };
      if (transcrito) partes.push("Se entendi algo errado, é só falar *desfazer*.");
    } else {
      const it = await interpretarBasico(texto, cliente, ctx, desf);
      await upd({ interpretacao: it });
      if (await tratarComum(it)) return;
      if (it.pergunta) {
        const r = await responderPergunta(texto, await dadosBasico(cliente.id), cliente, ctx);
        partes.push(r); const resp = partes.join("\n\n");
        await enviar(de, resp); await upd({ status: "respondida", resposta: resp }); return;
      }
      if (!it.itens.length) {
        const r = it.resposta || `Não entendi bem${n ? ", " + n : ""}. Pode me falar de outro jeito?`;
        await enviar(de, r); await upd({ status: "respondida", resposta: r }); return;
      }
      const linhas: string[] = []; const itIds: string[] = [];
      for (const i of it.itens) {
        const { data: novoItem, error } = await admin.from("assessor_itens").insert({ cliente_id: cliente.id, telefone: de, tipo: i.tipo, conta: i.conta, titulo: i.titulo,
          detalhe: i.detalhe || null, quando: i.quando?.toISOString() ?? null, dia_inteiro: i.dia_inteiro, valor: i.valor, origem_mensagem_id: rowId }).select("id").maybeSingle();
        if (novoItem?.id) itIds.push(novoItem.id);
        const conta = cliente.contas?.length > 1 ? ` (${i.conta})` : "";
        const q = i.quando ? quandoHumano(i.quando, i.dia_inteiro) : "";
        linhas.push(error ? `Não consegui salvar "${i.titulo}", vou verificar.` :
          i.tipo === "lembrete" ? `${q ? q.replace(/^./, (x) => x.toUpperCase()) + " eu" : "Eu"} te lembro: ${i.titulo}.` :
          i.tipo === "despesa" ? `Gasto${conta}: ${i.titulo}${i.valor != null ? ", " + brl(i.valor) : ""}.` :
          i.tipo === "receita" ? `Entrada${conta}: ${i.titulo}${i.valor != null ? ", " + brl(i.valor) : ""}.` :
          i.tipo === "compromisso" ? `Marquei ${i.titulo.replace(/^./, (x: string) => x.toLowerCase())}${q ? ", " + q : ""}.` :
          `${i.titulo}${q ? " (" + q + ")" : ""}.`);
      }
      criados = { itens: itIds };
      partes.push(`${abertura(n)} ${linhas.join("\n")}`);
      if (it.itens.some((i: any) => i.tipo === "compromisso" && i.quando && !i.dia_inteiro)) partes.push("Te aviso aqui 10 minutos antes.");
      if (it.resposta && /\?/.test(it.resposta)) partes.push(it.resposta);
      if (transcrito) partes.push("Se entendi algo errado, é só falar *desfazer*.");
    }
    const resposta = partes.join("\n\n");
    await enviar(de, resposta);
    await upd({ status: "registrada", comandos: codigos.length ? codigos : null, criados, resposta, erro: null });
  } catch (e) {
    const erro = ocultar((e as Error).message);
    if (e instanceof SemIA) {
      const n = tentativas + 1;
      if (n < MAX_TENTATIVAS) {
        await upd({ status: "aguardando_ia", tentativas: n, erro });
        if (n === 1) { try { await enviar(de, "Recebi e guardei. As IAs estão fora do ar agora; eu processo sozinho assim que alguma voltar (tento a cada 10 minutos)."); } catch { /* sem envio */ } }
        return;
      }
      const cliente = await clienteDoTelefone(de);
      if (texto && cliente?.modo === "hub") {
        const { data } = await admin.rpc("registrar_comando", { p_titulo: "Mensagem do WhatsApp (classificar)", p_pedido: texto, p_empresa_slug: "grupo", p_pilar: "Gestão", p_responsavel: "Hub de Comandos" });
        const r0 = Array.isArray(data) ? data[0] : data;
        await upd({ status: "registrada_sem_ia", tentativas: n, comandos: r0?.codigo ? [r0.codigo] : null, erro });
        try { await enviar(de, `As IAs ficaram fora por horas. Registrei sua mensagem como ${r0?.codigo ?? "comando"} para o Hub classificar.`); } catch { /* sem envio */ }
      } else if (texto && cliente) {
        await admin.from("assessor_itens").insert({ cliente_id: cliente.id, telefone: de, tipo: "nota", titulo: "Mensagem guardada (classificar)", detalhe: texto, origem_mensagem_id: rowId });
        await upd({ status: "registrada_sem_ia", tentativas: n, erro });
        try { await enviar(de, "As IAs ficaram fora por horas. Guardei sua mensagem como nota para você não perder nada."); } catch { /* sem envio */ }
      } else {
        await upd({ status: "erro", tentativas: n, erro });
        try { await enviar(de, "Não consegui transcrever seu áudio por horas. Pode mandar em texto?"); } catch { /* sem envio */ }
      }
      return;
    }
    await upd({ status: "erro", erro });
    try { await enviar(de, "Tive um problema para registrar agora. Guardei sua mensagem e vou conferir."); } catch { /* sem envio */ }
  }
}

// Reprocessa a fila (chamado pelo agendador do banco a cada 10 min)
async function reprocessarFila() {
  const { data } = await admin.from("assessor_wa_mensagens").select("id,bruto,tentativas")
    .eq("status", "aguardando_ia").order("id").limit(10);
  for (const r of data ?? []) if (r.bruto) await executar(r.id, r.bruto, r.tentativas ?? 0);
  await kitsPendentes();
  return (data ?? []).length;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && env("WA_VERIFY_TOKEN") && url.searchParams.get("hub.verify_token") === env("WA_VERIFY_TOKEN");
    return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method", { status: 405 });
  const tokenInterno = req.headers.get("x-ia-teste-token");
  if (tokenInterno) {
    const { data: ok } = await admin.rpc("ia_token_teste_valido", { t: tokenInterno });
    if (ok !== true) return new Response("forbidden", { status: 403 });
    let corpo: any = {}; try { corpo = await req.json(); } catch { /* sem corpo */ }
    const acao = String(corpo?.acao ?? "fila");
    const n = acao === "lembretes" ? await rodarLembretes() : acao === "resumo" ? await rodarResumo() : await reprocessarFila();
    return new Response(JSON.stringify({ ok: true, acao, processados: n }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  const raw = await req.text();
  if (raw.length > 1_000_000) return new Response("grande demais", { status: 413 });
  if (!(await assinaturaValida(raw, req.headers.get("x-hub-signature-256")))) return new Response("assinatura inválida", { status: 401 });
  let body: any = {}; try { body = JSON.parse(raw); } catch { return new Response("ok"); }
  const msgs: any[] = [];
  for (const e of body?.entry ?? []) for (const c of e?.changes ?? []) for (const m of c?.value?.messages ?? []) msgs.push(m);
  const trabalho = Promise.all(msgs.slice(0, 20).map(processar));
  // @ts-ignore EdgeRuntime existe no Supabase
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(trabalho); else await trabalho;
  return new Response("ok", { status: 200 });
});
