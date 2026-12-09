/* A8 Plataforma (F1) — a operação da própria A8 Company: clientes (de fora e do grupo),
   soluções A8, entregas, educação e números. Usa o banco central A8 e os módulos que já existem.
   Só a chave pública fica aqui; quem vê o quê é decidido pelas regras do banco (gestão da A8 vê tudo).
   Texto sempre por textContent (sem injeção de HTML). */
(function () {
  'use strict';
  const SB = supabase.createClient('https://koxormltidkmdwxgqbsm.supabase.co', 'sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe');
  const FASES = [['pronto', 'Prontos'], ['teste', 'Em teste'], ['desenvolvimento', 'Em desenvolvimento'], ['prototipo', 'Protótipo'], ['escopo', 'Escopo'], ['ideia', 'Ideia']];
  const FORA_DA_CARTEIRA = ['a8', 'grupo', 'pessoal', 'tecnologia'];
  const ABAS = [['inicio', 'Início'], ['clientes', 'Clientes'], ['solucoes', 'Soluções'], ['entregas', 'Entregas'], ['educacao', 'Educação']];
  const st = { user: null, a8: null, aba: 'inicio', cache: {} };
  const $app = document.getElementById('app'), $tabs = document.getElementById('tabs'), $sair = document.getElementById('sair');

  function h(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return e;
  }
  const brl = (n) => (n == null ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
  const limpa = () => { $app.textContent = ''; };
  function toast(msg) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3200); }
  function erro(e) { toast(String((e && (e.message || e.error_description)) || e || 'Erro').replace(/^.*?ERROR:\s*/, '')); }
  async function sel(q) { const r = await q; if (r.error) { erro(r.error); return []; } return r.data || []; }
  async function dados(chave, fn) { if (!st.cache[chave]) st.cache[chave] = await fn(); return st.cache[chave]; }
  const campo = (rot, el) => h('div', null, h('label', null, rot), el);
  const kpi = (valor, rotulo) => h('div', { class: 'kpi' }, h('b', null, valor), h('span', null, rotulo));

  // ---------- entrada ----------
  async function iniciar() {
    const { data } = await SB.auth.getSession();
    st.user = data.session ? data.session.user : null;
    $sair.hidden = !st.user;
    if (!st.user) return telaLogin();
    const a8 = await sel(SB.from('empresas').select('id,slug,nome,fase,status').eq('slug', 'a8'));
    const cli = await sel(SB.from('clientes_a8').select('id').limit(1));
    if (!a8.length || !cli.length) return semAcesso();
    st.a8 = a8[0];
    $tabs.hidden = false;
    $tabs.textContent = '';
    ABAS.forEach(([id, rot]) => $tabs.append(h('button', { 'data-aba': id, onclick: () => abrir(id) }, rot)));
    abrir(st.aba);
  }
  $sair.onclick = async () => { await SB.auth.signOut(); location.reload(); };

  function telaLogin() {
    limpa(); $tabs.hidden = true;
    const em = h('input', { type: 'email', autocomplete: 'email', placeholder: 'seu@email.com' });
    const se = h('input', { type: 'password', autocomplete: 'current-password' });
    $app.append(
      h('h2', null, 'A8 Plataforma'),
      h('p', { class: 'mu' }, 'A operação da A8 Company: clientes, soluções, entregas, educação e números. Entre com o mesmo login do grupo.'),
      h('div', { class: 'card' }, campo('E-mail', em), campo('Senha', se),
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('button', { class: 'pri', onclick: async () => { const r = await SB.auth.signInWithPassword({ email: em.value.trim(), password: se.value }); if (r.error) return erro(r.error.message.includes('Invalid') ? 'E-mail ou senha incorretos.' : r.error); iniciar(); } }, 'Entrar'),
          h('button', { class: 'sec', onclick: async () => { if (!em.value) return toast('Digite o e-mail.'); const r = await SB.auth.resetPasswordForEmail(em.value.trim(), { redirectTo: location.href }); if (r.error) return erro(r.error); toast('Enviamos o link para criar nova senha.'); } }, 'Esqueci a senha'))));
  }
  function semAcesso() {
    limpa(); $tabs.hidden = true;
    $app.append(h('h2', null, 'Acesso da gestão A8'),
      h('div', { class: 'card' }, h('p', null, 'Este login ainda não tem acesso à gestão da A8 Company.'),
        h('p', { class: 'mu' }, 'Nesta fase só a gestão da A8 entra aqui. O portal do cliente (cada empresa vendo os próprios serviços e treinamentos) chega na fase 3.')));
  }
  function abrir(id) {
    st.aba = id;
    $tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.aba === id));
    limpa(); $app.append(h('p', { class: 'mu' }, 'Carregando…'));
    ({ inicio: telaInicio, clientes: telaClientes, solucoes: telaSolucoes, entregas: telaEntregas, educacao: telaEducacao })[id]().catch(erro);
  }

  // ---------- dados compartilhados ----------
  const modulos = () => dados('modulos', () => sel(SB.from('a8_modulos').select('codigo,nome,pilar,descricao,fase,status,prioridade,empresas_piloto,preco_mensal,preco_status,publico_alvo').order('prioridade', { ascending: true, nullsFirst: false })));
  const clientesFora = () => dados('fora', () => sel(SB.from('clientes_a8').select('id,nome,segmento,entrega,fase,gerente_conta').order('nome')));
  const empresasGrupo = () => dados('grupo', async () => (await sel(SB.from('empresas').select('id,slug,nome,segmento,status,fase,modelo,app_url').order('nome'))).filter((e) => !FORA_DA_CARTEIRA.includes(e.slug)));
  const ligados = () => dados('ligados', () => sel(SB.from('a8_modulos_ligados').select('empresa_id,modulo_codigo,ligado').eq('ligado', true)));
  const comandosA8 = () => dados('comandos', () => sel(SB.from('comandos').select('codigo,titulo,pilar,status,proximo_passo,motivo_nao_feito,atualizado_em').eq('empresa_id', st.a8.id).order('atualizado_em', { ascending: false }).limit(200)));

  // ---------- Início ----------
  async function telaInicio() {
    const [fora, grupo, mods, cmds, ind] = await Promise.all([clientesFora(), empresasGrupo(), modulos(), comandosA8(),
      sel(SB.from('empresa_indicadores').select('dia,faturamento_mes,caixa,contas_receber,contas_pagar,clientes_ativos').eq('empresa_id', st.a8.id).order('dia', { ascending: false }).limit(1))]);
    const abertos = cmds.filter((c) => !['Feito', 'Não feito'].includes(c.status));
    const aguardando = cmds.filter((c) => c.status === 'Aguardando você');
    const prontos = mods.filter((m) => m.fase === 'pronto').length;
    const i = ind[0] || {};
    limpa();
    $app.append(
      h('h2', null, 'A8 Company · empresa modelo'),
      h('p', { class: 'mu' }, (st.a8.fase || '') + ' · status: ' + (st.a8.status || '—')),
      h('div', { class: 'kpis' },
        kpi(fora.length, 'clientes de fora do grupo'),
        kpi(fora.filter((c) => c.fase === 'Ativo').length, 'clientes de fora ativos'),
        kpi(grupo.length, 'empresas do grupo na carteira'),
        kpi(prontos + ' / ' + mods.length, 'soluções prontas / catálogo'),
        kpi(abertos.length, 'comandos A8 em aberto'),
        kpi(aguardando.length, 'aguardando o Lucas')),
      h('h3', null, 'Financeiro A8'),
      ind.length
        ? h('div', { class: 'kpis' }, kpi(brl(i.faturamento_mes), 'faturamento do mês'), kpi(brl(i.caixa), 'caixa'), kpi(brl(i.contas_receber), 'a receber'), kpi(brl(i.contas_pagar), 'a pagar'))
        : h('div', { class: 'card' }, h('p', { class: 'mu' }, 'Os números financeiros da A8 ainda não estão sendo lançados no módulo Financeiro. Assim que entrarem, aparecem aqui (receita de clientes de fora e do grupo separadas).')),
      h('h3', null, 'Meta da empresa modelo'),
      h('div', { class: 'card' }, h('p', null, '10 clientes pagantes de fora do grupo até 31/03/2027.'), h('p', { class: 'mu' }, 'Hoje: ' + fora.filter((c) => c.fase === 'Ativo').length + ' ativos fora do grupo. Meta em validação.')),
      aguardando.length ? h('h3', null, 'Esperando decisão do Lucas') : null,
      ...aguardando.slice(0, 6).map((c) => h('div', { class: 'card' }, h('b', null, c.codigo + ' · ' + c.titulo), c.proximo_passo ? h('p', { class: 'mu' }, c.proximo_passo) : null)));
  }

  // ---------- Clientes ----------
  async function telaClientes() {
    const [fora, grupo, lig, mods] = await Promise.all([clientesFora(), empresasGrupo(), ligados(), modulos()]);
    const nomeMod = Object.fromEntries(mods.map((m) => [m.codigo, m.nome]));
    const porEmpresa = {};
    lig.forEach((l) => { if (l.empresa_id) (porEmpresa[l.empresa_id] = porEmpresa[l.empresa_id] || []).push(l.modulo_codigo); });
    const busca = h('input', { class: 'busca', type: 'search', placeholder: 'Buscar cliente…' });
    const lista = h('div', { class: 'lista' });
    const desenhar = () => {
      const q = busca.value.trim().toLowerCase();
      const ok = (t) => !q || String(t || '').toLowerCase().includes(q);
      lista.textContent = '';
      lista.append(h('h3', null, 'Clientes de fora do grupo'));
      fora.filter((c) => ok(c.nome + ' ' + c.segmento)).forEach((c) => lista.append(h('div', { class: 'card' },
        h('div', null, h('b', null, c.nome), h('p', { class: 'mu' }, c.segmento || ''), c.entrega ? h('p', null, c.entrega) : null),
        h('span', { class: 'pill' + (c.fase === 'Ativo' ? ' ok' : '') }, c.fase || 'sem fase'))));
      lista.append(h('h3', null, 'Empresas do grupo (clientes da A8)'));
      grupo.filter((e) => ok(e.nome + ' ' + (e.segmento || ''))).forEach((e) => {
        const m = porEmpresa[e.id] || [];
        lista.append(h('div', { class: 'card' },
          h('div', null, h('b', null, e.nome), h('p', { class: 'mu' }, e.fase || ''),
            m.length ? h('p', { class: 'mu' }, 'Módulos A8: ' + m.map((c) => nomeMod[c] || c).join(', ')) : h('p', { class: 'mu' }, 'Nenhum módulo A8 ligado ainda.'),
            e.app_url ? h('a', { href: e.app_url, target: '_blank', rel: 'noopener', style: 'color:var(--a8-primaria)' }, 'Abrir app') : null),
          h('span', { class: 'pill grupo' }, 'grupo · ' + (e.status || '—'))));
      });
    };
    busca.addEventListener('input', desenhar);
    limpa();
    $app.append(h('h2', null, 'Clientes'),
      h('p', { class: 'mu' }, fora.length + ' de fora do grupo · ' + grupo.length + ' empresas do grupo. Contrato, serviços por pilar e cobrança de cada cliente chegam na fase 2.'),
      busca, lista);
    desenhar();
  }

  // ---------- Soluções ----------
  async function telaSolucoes() {
    const mods = await modulos();
    const busca = h('input', { class: 'busca', type: 'search', placeholder: 'Buscar solução…' });
    const lista = h('div', { class: 'lista' });
    const desenhar = () => {
      const q = busca.value.trim().toLowerCase();
      lista.textContent = '';
      FASES.forEach(([fase, rot]) => {
        const itens = mods.filter((m) => m.fase === fase && (!q || (m.nome + ' ' + (m.pilar || '') + ' ' + (m.descricao || '')).toLowerCase().includes(q)));
        if (!itens.length) return;
        lista.append(h('h3', null, rot + ' (' + itens.length + ')'));
        itens.forEach((m) => lista.append(h('div', { class: 'card' },
          h('div', null, h('b', null, m.nome), h('p', { class: 'mu' }, (m.pilar || '') + (m.empresas_piloto ? ' · piloto: ' + m.empresas_piloto : ''))),
          h('span', { class: 'pill' + (m.preco_status === 'aprovado' ? ' ok' : '') },
            m.preco_mensal && Number(m.preco_mensal) > 0 ? brl(m.preco_mensal) + '/mês · ' + (m.preco_status || '') : (m.preco_status || 'sem preço')))));
      });
    };
    busca.addEventListener('input', desenhar);
    limpa();
    $app.append(h('h2', null, 'Soluções A8'), h('p', { class: 'mu' }, 'Catálogo central de módulos. A A8 usa primeiro; o que funciona aqui vira produto para os clientes.'), busca, lista);
    desenhar();
  }

  // ---------- Entregas ----------
  async function telaEntregas() {
    const cmds = await comandosA8();
    const filtro = h('select', null, h('option', { value: 'abertos' }, 'Em aberto'), h('option', { value: 'aguardando' }, 'Aguardando o Lucas'), h('option', { value: 'feitos' }, 'Feitos'), h('option', { value: 'todos' }, 'Todos'));
    const lista = h('div', { class: 'lista' });
    const desenhar = () => {
      const f = filtro.value;
      const it = cmds.filter((c) => f === 'todos' || (f === 'feitos' ? c.status === 'Feito' : f === 'aguardando' ? c.status === 'Aguardando você' : !['Feito', 'Não feito'].includes(c.status)));
      lista.textContent = '';
      if (!it.length) lista.append(h('p', { class: 'mu' }, 'Nada nesta lista.'));
      it.forEach((c) => lista.append(h('div', { class: 'card' },
        h('div', null, h('b', null, c.codigo + ' · ' + c.titulo), h('p', { class: 'mu' }, (c.pilar || '') + (c.proximo_passo ? ' · próximo passo: ' + c.proximo_passo : '')),
          c.motivo_nao_feito ? h('p', { class: 'mu' }, 'Travado: ' + c.motivo_nao_feito) : null),
        h('span', { class: 'pill' + (c.status === 'Feito' ? ' ok' : c.status === 'Aguardando você' ? ' alerta' : '') }, c.status))));
    };
    filtro.addEventListener('change', desenhar);
    limpa();
    $app.append(h('h2', null, 'Entregas da A8'), h('p', { class: 'mu' }, 'Comandos e entregas da própria A8 (Central de Comandos). Entregas por cliente e por pilar chegam na fase 2.'), campo('Mostrar', filtro), lista);
    desenhar();
  }

  // ---------- Educação ----------
  async function telaEducacao() {
    const trilhas = [
      ['Raio-X A8', 'Diagnóstico dos 8 pilares em 7 dias: como aplicar, como ler o resultado e o plano de 90 dias.'],
      ['A8 Agenda de Serviços', 'Implantação, cadastro de serviços e profissionais, lista de espera e repasse.'],
      ['A8 Ponto & RH', 'Ponto pelo celular, fechamento do mês e o que a Portaria 671 exige.'],
      ['Mentoria A8', 'A porta de entrada para empresas que querem crescer pelos 8 pilares.'],
      ['Time A8 e agentes de IA', 'Como pedir trabalho aos 8 diretores de IA e aprovar pela Fila.']];
    limpa();
    $app.append(h('h2', null, 'A8 Universidade'),
      h('p', { class: 'mu' }, 'Trilhas de treinamento para o time e para os clientes. Aulas, provas e certificado entram na fase 2 (janeiro); a parte aberta aparece também no site.'),
      ...trilhas.map(([t, d]) => h('div', { class: 'card' }, h('div', null, h('b', null, t), h('p', { class: 'mu' }, d)), h('span', { class: 'pill' }, 'em produção'))));
  }

  SB.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
  iniciar().catch(erro);
})();
