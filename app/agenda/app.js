/* A8 Agenda (A8 Barber · A8 Beleza) — um app para todo negócio que vende horário.
   O mesmo motor serve os dois apps: /app/barber/ e /app/beleza/ definem window.A8_AGENDA = { app: 'barber' | 'beleza' }
   antes de carregar este arquivo (C-0788: barbearia e beleza SEPARADOS).
   Usa o módulo central "Agenda de Serviços" do banco A8 (funções agd_*). Só a chave pública fica aqui;
   quem pode o quê é decidido pelas regras do banco. Texto sempre por textContent (sem injeção de HTML). */
(function () {
  'use strict';
  const SB = supabase.createClient('https://koxormltidkmdwxgqbsm.supabase.co', 'sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe');
  const TZ = 'America/Sao_Paulo';
  const NICHOS = { barbearia: 'Barbearia', salao: 'Salão de beleza', manicure: 'Manicure / esmalteria', estetica: 'Estética', sobrancelha: 'Sobrancelha e cílios', maquiagem: 'Maquiagem', outro: 'Outro serviço com horário' };
  const PLANOS = { autonomo: 'Trabalho sozinha(o)', equipe: 'Tenho equipe', espaco: 'Alugo salas / cadeiras' };
  const VINCULO = { proprio: 'Dono(a)', funcionario: 'Funcionário (comissão)', parceiro: 'Parceiro — Lei do Salão Parceiro (% do salão)', aluguel_fixo: 'Aluga cadeira/sala (valor fixo)' };
  const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  // ---------- qual app (Barber ou Beleza) ----------
  const APPS = {
    barber: { nome: 'A8 Barber', nichos: ['barbearia'], cor: '#E0A84F', chamada: 'Marque seu corte ou gerencie a sua barbearia.', exemplo: 'Ex.: Barbearia do Zé', outro: { url: '/app/beleza/', nome: 'A8 Beleza' } },
    beleza: { nome: 'A8 Beleza', nichos: ['salao', 'manicure', 'estetica', 'sobrancelha', 'maquiagem', 'outro'], cor: '#F27BA8', chamada: 'Agende seu horário ou gerencie o seu salão.', exemplo: 'Ex.: Studio da Ana', outro: { url: '/app/barber/', nome: 'A8 Barber' } },
  };
  const APP = APPS[(window.A8_AGENDA && window.A8_AGENDA.app) || ''] || { nome: 'A8 Agenda', nichos: Object.keys(NICHOS), cor: '#4DFF3B', chamada: 'Agende seu horário ou gerencie o seu negócio.', exemplo: 'Ex.: Studio da Ana', outro: null };
  const CHAVE = 'a8agenda.neg.' + (APP.nichos.length === 1 ? 'barber' : APP.nichos.length < 7 ? 'beleza' : 'geral');
  try { if (window.A8_AGENDA && APPS[window.A8_AGENDA.app]) localStorage.setItem('a8agenda.app', window.A8_AGENDA.app); } catch (e) {}
  const st = { user: null, negs: [], neg: null, papel: null, aba: null };
  const $app = document.getElementById('app'), $tabs = document.getElementById('tabs'), $sair = document.getElementById('sair');

  // ---------- utilidades ----------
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
  const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const dataHora = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const hojeISO = (soma = 0) => { const d = new Date(Date.now() + soma * 864e5); return d.toLocaleDateString('en-CA', { timeZone: TZ }); };
  const mesISO = () => hojeISO().slice(0, 8) + '01';
  const so = (s) => String(s || '').replace(/\D/g, '');
  function toast(msg) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3200); }
  function erro(e) {
    const m = String((e && (e.message || e.error_description)) || e || 'Erro');
    if (m.includes('EMAIL_NAO_LIBERADO')) return toast('Este e-mail ainda não foi convidado. Peça o convite ao estabelecimento.');
    toast(m.replace(/^.*?ERROR:\s*/, ''));
  }
  async function rpc(nome, args) { const r = await SB.rpc(nome, args); if (r.error) { erro(r.error); throw r.error; } return r.data; }
  async function sel(q) { const r = await q; if (r.error) { erro(r.error); return []; } return r.data || []; }
  const campo = (rot, el) => h('div', null, h('label', null, rot), el);
  const limpa = () => { $app.textContent = ''; };
  const termo = () => (st.neg && st.neg.nicho === 'barbearia' ? { prof: 'barbeiro', profs: 'Barbeiros', cli: 'cliente' } : { prof: 'profissional', profs: 'Profissionais', cli: 'cliente' });
  const equipe = () => ['dono', 'gestor', 'recepcao', 'profissional'].includes(st.papel);
  const gestao = () => ['dono', 'gestor'].includes(st.papel);

  // ---------- marca do cliente (white label central) ----------
  function vestirMarca(n) {
    const m = n ? { cor_primaria: n.cor_primaria || APP.cor, logo_url: n.logo_url, nome_exibicao: n.nome } : { cor_primaria: APP.cor, nome_exibicao: APP.nome };
    if (window.A8WhiteLabel) A8WhiteLabel.aplicar(m, document.documentElement, { soA8: true });
    document.title = (n ? n.nome + ' · ' : '') + APP.nome;
  }

  // ---------- entrada ----------
  async function iniciar() {
    const { data } = await SB.auth.getSession();
    st.user = data.session ? data.session.user : null;
    $sair.hidden = !st.user;
    if (!st.user) return telaLogin();
    const membros = await sel(SB.from('agd_membros').select('negocio_id,papel').eq('user_id', st.user.id));
    const ids = membros.map((m) => m.negocio_id);
    const negs = ids.length ? await sel(SB.from('agd_negocios').select('*').in('id', ids)) : [];
    const todos = negs.map((n) => ({ ...n, papel: membros.find((m) => m.negocio_id === n.id).papel }));
    st.negs = todos.filter((n) => APP.nichos.includes(n.nicho)); // cada app só mostra o seu ramo
    st.noOutro = todos.length > st.negs.length;
    const salvo = (() => { try { return localStorage.getItem(CHAVE); } catch (e) { return null; } })();
    const n = st.negs.find((x) => x.id === salvo) || (st.negs.length === 1 ? st.negs[0] : null);
    if (n) return abrirNegocio(n);
    telaNegocios();
  }
  $sair.onclick = async () => { await SB.auth.signOut(); try { localStorage.removeItem(CHAVE); } catch (e) {} location.reload(); };

  function telaLogin() {
    vestirMarca(null); limpa(); $tabs.hidden = true;
    const em = h('input', { type: 'email', autocomplete: 'email', placeholder: 'seu@email.com' });
    const se = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'mínimo 8 caracteres' });
    const nm = h('input', { autocomplete: 'name', placeholder: 'Seu nome' });
    $app.append(
      h('h2', null, 'Entrar'),
      h('p', { class: 'mu' }, APP.chamada),
      h('div', { class: 'card' }, campo('E-mail', em), campo('Senha', se),
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('button', { class: 'pri', onclick: async () => { const r = await SB.auth.signInWithPassword({ email: em.value.trim(), password: se.value }); if (r.error) return erro(r.error.message.includes('Invalid') ? 'E-mail ou senha incorretos.' : r.error); iniciar(); } }, 'Entrar'),
          h('button', { class: 'sec', onclick: async () => { if (!em.value) return toast('Digite o e-mail.'); const r = await SB.auth.resetPasswordForEmail(em.value.trim(), { redirectTo: location.href }); if (r.error) return erro(r.error); toast('Enviamos o link para criar nova senha.'); } }, 'Esqueci a senha'))),
      h('div', { class: 'card' }, h('h3', null, 'Primeiro acesso'),
        h('p', { class: 'mu' }, 'Use o e-mail em que você recebeu o convite do estabelecimento.'),
        campo('Seu nome', nm),
        h('button', { class: 'sec', style: 'margin-top:10px', onclick: async () => {
          if (se.value.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.');
          const r = await SB.auth.signUp({ email: em.value.trim(), password: se.value, options: { data: { nome: nm.value.trim() }, emailRedirectTo: location.href } });
          if (r.error) return erro(r.error);
          toast(r.data.session ? 'Conta criada.' : 'Confira seu e-mail para confirmar a conta.'); if (r.data.session) iniciar();
        } }, 'Criar minha conta')));
  }

  function telaNegocios() {
    vestirMarca(null); limpa(); $tabs.hidden = true;
    $app.append(h('h2', null, 'Seus lugares'));
    if (!st.negs.length) $app.append(h('p', { class: 'mu' }, 'Você ainda não está em nenhum estabelecimento. Peça o convite ou crie o seu negócio abaixo.'));
    if (st.noOutro && APP.outro) $app.append(h('p', { class: 'mu' }, 'Você também tem lugar no ', h('a', { href: APP.outro.url, style: 'color:var(--a8-primaria)' }, APP.outro.nome), '.'));
    st.negs.forEach((n) => $app.append(h('div', { class: 'card', style: 'cursor:pointer', onclick: () => abrirNegocio(n) },
      h('b', null, n.nome), ' ', h('span', { class: 'pill' }, n.papel === 'cliente' ? 'cliente' : n.papel), h('div', { class: 'mu' }, NICHOS[n.nicho] + (n.cidade ? ' · ' + n.cidade : '')))));
    // cadastro do negócio (C-0778: ramo → app do ramo já pronto)
    const nome = h('input', { placeholder: APP.exemplo });
    const nicho = h('select', null, APP.nichos.map((k) => h('option', { value: k }, NICHOS[k])));
    const plano = h('select', null, Object.entries(PLANOS).map(([k, v]) => h('option', { value: k }, v)));
    const cidade = h('input', { placeholder: 'Araraquara' }), wa = h('input', { inputmode: 'tel', placeholder: '16 99999-9999' });
    $app.append(h('div', { class: 'card' }, h('h3', null, 'Criar o meu negócio'),
      h('p', { class: 'mu' }, 'Escolha o seu ramo: a agenda já vem com os serviços mais comuns, e você ajusta depois.'),
      campo('Nome do negócio', nome), APP.nichos.length > 1 && campo('Ramo', nicho), campo('Como você trabalha', plano), campo('Cidade', cidade), campo('WhatsApp do negócio', wa),
      h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
        const id = await rpc('agd_criar_negocio', { p_nome: nome.value, p_nicho: nicho.value, p_plano: plano.value, p_cidade: cidade.value, p_whatsapp: so(wa.value) });
        await servicosPadrao(id, nicho.value);
        toast('Pronto! Sua agenda está criada.'); iniciar();
      } }, 'Criar e começar')));
    cartaoA8();
  }

  // ---------- A8: abrir o negócio de um cliente e convidar o dono (só o dono da A8 vê) ----------
  async function cartaoA8() {
    const r = await SB.rpc('agd_a8_sou_admin');
    if (r.error || r.data !== true) return;
    const nome = h('input', { placeholder: 'Ex.: Barbearia Santiago' });
    const nicho = h('select', null, Object.entries(NICHOS).map(([k, v]) => h('option', { value: k }, v)));
    const plano = h('select', null, Object.entries(PLANOS).map(([k, v]) => h('option', { value: k, selected: k === 'equipe' }, v)));
    const email = h('input', { type: 'email', placeholder: 'email.do.dono@exemplo.com' });
    const cidade = h('input', { placeholder: 'Araraquara' }), wa = h('input', { inputmode: 'tel', placeholder: '16 99999-9999' });
    const saida = h('p', { class: 'mu' });
    $app.append(h('div', { class: 'card' }, h('h3', null, 'A8 · Abrir negócio para um cliente'),
      h('p', { class: 'mu' }, 'Cria a agenda com os serviços do ramo e convida o dono pelo e-mail. Ele entra em a8company.com.br/app/agenda, em "Primeiro acesso", com esse mesmo e-mail.'),
      campo('Nome do negócio', nome), campo('Ramo', nicho), campo('Como trabalha', plano), campo('E-mail do dono', email), campo('Cidade', cidade), campo('WhatsApp do negócio', wa),
      h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
        if (!nome.value.trim() || !email.value.trim()) return toast('Preencha o nome do negócio e o e-mail do dono.');
        const j = await rpc('agd_a8_abrir_negocio', { p_nome: nome.value, p_nicho: nicho.value, p_plano: plano.value, p_email_dono: email.value, p_cidade: cidade.value, p_whatsapp: so(wa.value) });
        saida.textContent = j && j.situacao ? j.situacao : 'Pronto.';
        toast('Negócio criado.');
      } }, 'Criar e convidar o dono'), saida));
  }

  // serviços de partida por ramo (o dono edita depois)
  async function servicosPadrao(neg, nicho) {
    const P = {
      barbearia: [['Corte', 30, 45], ['Barba', 20, 30], ['Corte + barba', 50, 70], ['Pezinho', 10, 15], ['Sobrancelha na navalha', 10, 15], ['Corte infantil', 30, 40]],
      salao: [['Corte feminino', 60, 90], ['Escova', 45, 60], ['Coloração', 120, 180], ['Hidratação', 45, 80], ['Mão', 40, 35]],
      manicure: [['Mão', 40, 35], ['Pé', 45, 40], ['Mão + pé', 80, 70]],
      estetica: [['Limpeza de pele', 60, 150], ['Drenagem', 60, 120]],
      sobrancelha: [['Design de sobrancelha', 30, 40], ['Lash lifting', 60, 120]],
      maquiagem: [['Maquiagem social', 60, 150]], outro: [['Atendimento', 60, 100]],
    }[nicho] || [];
    for (const [n, d, p] of P) await SB.rpc('agd_salvar_servico', { p_negocio: neg, p_id: null, p_nome: n, p_duracao: d, p_preco: p });
  }

  async function abrirNegocio(n) {
    st.neg = n; st.papel = n.papel; try { localStorage.setItem(CHAVE, n.id); } catch (e) {}
    vestirMarca(n);
    const abas = st.papel === 'cliente'
      ? [['agendar', 'Agendar'], ['meus', 'Meus horários'], ['espera', 'Lista de espera'], ['loja', 'Loja']]
      : [['hoje', 'Agenda'], ['agendar', 'Marcar'], ['avisos', 'Avisos'], ['clientes', 'Clientes']].concat(gestao() ? [['servicos', 'Serviços'], ['equipe', termo().profs], ['repasse', 'Repasse'], ['loja', 'Loja'], ['online', 'Online'], ['marca', 'Marca']] : st.papel === 'profissional' ? [['repasse', 'Meu repasse']] : []);
    if (st.negs.length > 1) abas.push(['trocar', 'Trocar']);
    $tabs.textContent = ''; $tabs.hidden = false;
    abas.forEach(([k, l]) => $tabs.append(h('button', { 'data-k': k, onclick: () => (k === 'trocar' ? telaNegocios() : ir(k)) }, l)));
    ir(abas[0][0]);
  }
  function ir(k) {
    st.aba = k; [...$tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.k === k)); limpa();
    if (st.neg.capa_url && (k === 'agendar' || k === 'hoje')) $app.append(h('div', { class: 'capa', style: `background-image:url("${encodeURI(st.neg.capa_url)}")` }));
    ({ agendar: telaAgendar, meus: telaMeus, espera: telaEspera, loja: telaLoja, hoje: telaHoje, avisos: telaAvisos, online: telaOnline, clientes: telaClientes, servicos: telaServicos, equipe: telaEquipe, repasse: telaRepasse, marca: telaMarca })[k]();
  }

  // ---------- agendar (cliente ou equipe) ----------
  async function telaAgendar() {
    const servs = await sel(SB.from('agd_servicos').select('*').eq('negocio_id', st.neg.id).eq('ativo', true).order('nome'));
    const profs = await sel(SB.from('agd_profissionais').select('id,nome').eq('negocio_id', st.neg.id).eq('ativo', true).order('nome'));
    $app.append(h('h2', null, 'Marcar horário'));
    if (!servs.length) return $app.append(h('p', { class: 'mu' }, 'Nenhum serviço cadastrado ainda.'));
    let cliSel = null;
    if (equipe()) {
      const clis = await sel(SB.from('agd_clientes').select('id,nome,telefone').eq('negocio_id', st.neg.id).order('nome'));
      cliSel = h('select', null, h('option', { value: '' }, 'Escolha o cliente…'), clis.map((c) => h('option', { value: c.id }, c.nome + (c.telefone ? ' · ' + c.telefone : ''))));
      $app.append(campo('Cliente', cliSel));
    }
    const sv = h('select', null, servs.map((s) => h('option', { value: s.id }, `${s.nome} · ${s.duracao_min} min · ${brl(s.preco)}`)));
    const pf = h('select', null, h('option', { value: '' }, 'Qualquer ' + termo().prof), profs.map((p) => h('option', { value: p.id }, p.nome)));
    const dia = h('input', { type: 'date', min: hojeISO(), max: hojeISO(120), value: hojeISO() });
    const lista = h('div', { class: 'slots' }), conf = h('div');
    let escolhido = null;
    async function carregar() {
      lista.textContent = ''; conf.textContent = ''; escolhido = null;
      const r = await SB.rpc('agd_horarios_livres', { p_negocio: st.neg.id, p_servico: sv.value, p_dia: dia.value, p_prof: pf.value || null });
      if (r.error) return erro(r.error);
      if (!r.data.length) {
        lista.append(h('p', { class: 'mu' }, 'Sem horário livre neste dia.'));
        if (!equipe()) lista.append(h('button', { class: 'sec', onclick: () => ir('espera') }, 'Me avise se vagar'));
        return;
      }
      r.data.forEach((x) => lista.append(h('button', { onclick: (ev) => {
        [...lista.children].forEach((b) => b.classList.remove('on')); ev.currentTarget.classList.add('on'); escolhido = x;
        conf.textContent = '';
        conf.append(h('div', { class: 'card' }, h('b', null, `${dataHora(x.inicio)} com ${x.prof_nome}`),
          h('button', { class: 'pri', style: 'margin-top:10px;width:100%', onclick: async () => {
            if (equipe() && !cliSel.value) return toast('Escolha o cliente.');
            await rpc('agd_agendar', { p_negocio: st.neg.id, p_servico: sv.value, p_prof: escolhido.prof_id, p_inicio: escolhido.inicio, p_cliente: equipe() ? cliSel.value : null });
            toast('Horário marcado! Você recebe um lembrete antes.'); ir(equipe() ? 'hoje' : 'meus');
          } }, 'Confirmar')));
      } }, hora(x.inicio) + (pf.value ? '' : ' · ' + x.prof_nome.split(' ')[0]))));
    }
    [sv, pf, dia].forEach((e) => e.addEventListener('change', carregar));
    $app.append(campo('Serviço', sv), campo(termo().prof[0].toUpperCase() + termo().prof.slice(1), pf), campo('Dia', dia), h('h3', null, 'Horários livres'), lista, conf);
    carregar();
  }

  async function telaMeus() {
    const ags = await sel(SB.from('agd_agendamentos').select('id,inicio,status,valor,agd_servicos(nome),agd_profissionais(nome)').eq('negocio_id', st.neg.id).gte('inicio', new Date(Date.now() - 30 * 864e5).toISOString()).order('inicio', { ascending: false }));
    $app.append(h('h2', null, 'Meus horários'));
    if (!ags.length) $app.append(h('p', { class: 'mu' }, 'Nenhum horário ainda.'));
    ags.forEach((a) => {
      const futuro = new Date(a.inicio) > new Date() && ['marcado', 'confirmado'].includes(a.status);
      $app.append(h('div', { class: 'card' }, h('b', null, `${a.agd_servicos?.nome} · ${dataHora(a.inicio)}`), ' ', h('span', { class: 'pill' + (a.status === 'confirmado' ? ' ok' : '') }, a.status),
          a.origem === 'online' && h('span', { class: 'pill' }, 'online'),
          a.sinal_status === 'aguardando' && h('span', { class: 'pill', style: 'color:#ffb84d;border-color:#ffb84d' }, `sinal ${brl(a.sinal_valor)} pendente`),
          a.sinal_status === 'pago' && h('span', { class: 'pill ok' }, `sinal ${brl(a.sinal_valor)} pago`),
        h('div', { class: 'mu' }, `${a.agd_profissionais?.nome} · ${brl(a.valor)}`),
        futuro && h('div', { class: 'row', style: 'margin-top:10px' },
          a.status === 'marcado' && h('button', { class: 'pri', onclick: async () => { await rpc('agd_confirmar', { p_ag: a.id }); toast('Presença confirmada.'); ir('meus'); } }, 'Confirmar presença'),
          h('button', { class: 'dan', onclick: async () => { if (!confirmar('Cancelar este horário?')) return; await rpc('agd_cancelar', { p_ag: a.id }); toast('Cancelado. A vaga foi oferecida para a lista de espera.'); ir('meus'); } }, 'Cancelar'))));
    });
  }
  function confirmar(msg) { return window.confirm(msg); }

  async function telaEspera() {
    const servs = await sel(SB.from('agd_servicos').select('id,nome').eq('negocio_id', st.neg.id).eq('ativo', true).order('nome'));
    const minhas = await sel(SB.from('agd_espera').select('id,de,ate,periodo,agendar_sozinho,status,agd_servicos(nome)').eq('negocio_id', st.neg.id).in('status', ['ativa', 'avisada']).order('criado_em'));
    $app.append(h('h2', null, 'Lista de espera'), h('p', { class: 'mu' }, 'Se vagar um horário no período que você escolher, avisamos. Se marcar "agendar sozinho", a vaga já fica sua e você só recebe o aviso.'));
    minhas.forEach((w) => $app.append(h('div', { class: 'card' }, h('b', null, w.agd_servicos?.nome), h('div', { class: 'mu' }, `${w.de.split('-').reverse().join('/')} a ${w.ate.split('-').reverse().join('/')} · ${w.periodo}${w.agendar_sozinho ? ' · agenda sozinho' : ''}`),
      h('button', { class: 'sec', style: 'margin-top:8px', onclick: async () => { await rpc('agd_sair_espera', { p_espera: w.id }); ir('espera'); } }, 'Sair da lista'))));
    const sv = h('select', null, servs.map((s) => h('option', { value: s.id }, s.nome)));
    const de = h('input', { type: 'date', value: hojeISO(), min: hojeISO() }), ate = h('input', { type: 'date', value: hojeISO(7), min: hojeISO() });
    const per = h('select', null, [['qualquer', 'Qualquer horário'], ['manha', 'Manhã'], ['tarde', 'Tarde'], ['noite', 'Noite']].map(([k, v]) => h('option', { value: k }, v)));
    const auto = h('input', { type: 'checkbox', style: 'width:auto' });
    $app.append(h('div', { class: 'card' }, h('h3', null, 'Quero entrar na lista'), campo('Serviço', sv), h('div', { class: 'row' }, campo('De', de), campo('Até', ate)), campo('Período', per),
      h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--tx)' }, auto, 'Se vagar, já pode agendar para mim'),
      h('button', { class: 'pri', style: 'margin-top:10px', onclick: async () => { await rpc('agd_entrar_espera', { p_negocio: st.neg.id, p_servico: sv.value, p_de: de.value, p_ate: ate.value, p_periodo: per.value, p_agendar_sozinho: auto.checked }); toast('Você está na lista.'); ir('espera'); } }, 'Entrar na lista')));
  }

  // ---------- loja ----------
  async function telaLoja() {
    const prods = await sel(SB.from('agd_produtos').select('*').eq('negocio_id', st.neg.id).eq('ativo', true).order('nome'));
    $app.append(h('h2', null, 'Loja'));
    if (gestao()) await lojaGestao(prods);
    if (!prods.length) return $app.append(h('p', { class: 'mu' }, 'Nenhum produto à venda ainda.'));
    if (st.papel !== 'cliente') return;
    const qtd = {};
    $app.append(h('p', { class: 'mu' }, 'Reserve e retire no balcão no seu próximo horário.'));
    prods.forEach((p) => {
      const q = h('input', { type: 'number', min: 0, max: p.estoque, value: 0, style: 'width:80px', oninput: (e) => (qtd[p.id] = Math.max(0, Math.min(p.estoque, +e.target.value || 0))) });
      $app.append(h('div', { class: 'card row' }, p.foto_url && h('img', { src: p.foto_url, alt: '', style: 'max-width:64px;height:64px;object-fit:cover;border-radius:10px;flex:0' }),
        h('div', null, h('b', null, p.nome), h('div', { class: 'mu' }, `${brl(p.preco)} · ${p.estoque > 0 ? p.estoque + ' disponíveis' : 'esgotado'}`)), p.estoque > 0 ? q : null));
    });
    $app.append(h('button', { class: 'pri', style: 'width:100%', onclick: async () => {
      const itens = Object.entries(qtd).filter(([, q]) => q > 0).map(([produto, q]) => ({ produto, qtd: q }));
      if (!itens.length) return toast('Escolha a quantidade.');
      await rpc('agd_reservar_produtos', { p_negocio: st.neg.id, p_itens: itens }); toast('Reservado! Retire no balcão.'); ir('loja');
    } }, 'Reservar produtos'));
  }
  async function lojaGestao(prods) {
    const peds = await sel(SB.from('agd_pedidos').select('id,itens,total,status,criado_em,agd_clientes(nome)').eq('negocio_id', st.neg.id).eq('status', 'reservado').order('criado_em'));
    if (peds.length) $app.append(h('h3', null, 'Reservas para retirar'));
    peds.forEach((o) => $app.append(h('div', { class: 'card' }, h('b', null, `${o.agd_clientes?.nome} · ${brl(o.total)}`), h('div', { class: 'mu' }, o.itens.map((i) => `${i.qtd}x ${i.nome}`).join(', ')),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'pri', onclick: async () => { await rpc('agd_pedido_status', { p_pedido: o.id, p_status: 'retirado' }); ir('loja'); } }, 'Retirou'),
        h('button', { class: 'sec', onclick: async () => { await rpc('agd_pedido_status', { p_pedido: o.id, p_status: 'cancelado' }); ir('loja'); } }, 'Cancelar (volta ao estoque)')))));
    const nm = h('input'), pr = h('input', { inputmode: 'decimal' }), es = h('input', { inputmode: 'numeric', value: '0' }), ft = h('input', { placeholder: 'https://… (opcional)' });
    $app.append(h('div', { class: 'card' }, h('h3', null, 'Produto (pomada, gel, perfume, tratamento…)'), campo('Nome', nm), h('div', { class: 'row' }, campo('Preço', pr), campo('Estoque', es)), campo('Foto (link)', ft),
      h('button', { class: 'pri', style: 'margin-top:10px', onclick: async () => { await rpc('agd_salvar_produto', { p_negocio: st.neg.id, p_id: null, p_nome: nm.value, p_preco: +pr.value.replace(',', '.'), p_estoque: +es.value, p_foto: ft.value || null }); toast('Produto salvo.'); ir('loja'); } }, 'Salvar produto')));
    prods.forEach((p) => $app.append(h('div', { class: 'mu' }, `${p.nome} · ${brl(p.preco)} · estoque ${p.estoque}`)));
  }

  // ---------- equipe: agenda do dia ----------
  async function telaHoje() {
    const dia = h('input', { type: 'date', value: hojeISO() });
    const lista = h('div');
    $app.append(h('h2', null, 'Agenda'), dia, lista);
    async function carregar() {
      lista.textContent = '';
      const ini = new Date(dia.value + 'T00:00:00-03:00').toISOString(), fim = new Date(dia.value + 'T23:59:59-03:00').toISOString();
      let q = SB.from('agd_agendamentos').select('id,inicio,fim,status,valor,prof_id,origem,sinal_valor,sinal_status,agd_servicos(nome),agd_profissionais(nome),agd_clientes(nome,telefone)').eq('negocio_id', st.neg.id).gte('inicio', ini).lte('inicio', fim).order('inicio');
      const ags = await sel(q);
      if (!ags.length) return lista.append(h('p', { class: 'mu' }, 'Nenhum horário neste dia.'));
      ags.forEach((a) => {
        const aberto = ['marcado', 'confirmado'].includes(a.status);
        lista.append(h('div', { class: 'card' }, h('b', null, `${hora(a.inicio)}–${hora(a.fim)} · ${a.agd_clientes?.nome}`), ' ', h('span', { class: 'pill' + (a.status === 'confirmado' ? ' ok' : '') }, a.status),
          a.origem === 'online' && h('span', { class: 'pill' }, 'online'),
          a.sinal_status === 'aguardando' && h('span', { class: 'pill', style: 'color:#ffb84d;border-color:#ffb84d' }, `sinal ${brl(a.sinal_valor)} pendente`),
          a.sinal_status === 'pago' && h('span', { class: 'pill ok' }, `sinal ${brl(a.sinal_valor)} pago`),
          h('div', { class: 'mu' }, `${a.agd_servicos?.nome} com ${a.agd_profissionais?.nome} · ${brl(a.valor)}`),
          aberto && h('div', { class: 'row', style: 'margin-top:10px' },
            a.sinal_status === 'aguardando' && h('button', { class: 'pri', onclick: async () => { if (!confirmar(`Confirma que o sinal de ${brl(a.sinal_valor)} caiu na conta?`)) return; await rpc('agd_sinal_recebido', { p_ag: a.id }); toast('Sinal confirmado. Horário garantido.'); carregar(); } }, 'Sinal recebido'),
            h('button', { class: 'pri', onclick: () => concluir(a) }, 'Atender'),
            h('button', { class: 'sec', onclick: async () => { await rpc('agd_marcar_falta', { p_ag: a.id }); carregar(); } }, 'Faltou'),
            h('button', { class: 'dan', onclick: async () => { if (!confirmar('Cancelar? O cliente é avisado e a vaga vai para a lista de espera.')) return; await rpc('agd_cancelar', { p_ag: a.id }); carregar(); } }, 'Cancelar'))));
      });
    }
    dia.onchange = carregar; carregar();
  }

  // atendimento: foto antes/depois, "não postar", valor e forma de pagamento
  function concluir(a) {
    limpa();
    const antes = h('input', { type: 'file', accept: 'image/*' }), depois = h('input', { type: 'file', accept: 'image/*' });
    const nao = h('input', { type: 'checkbox', style: 'width:auto' }), valor = h('input', { inputmode: 'decimal', value: String(a.valor).replace('.', ',') });
    const forma = h('select', null, ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro', 'Pacote / assinatura'].map((f) => h('option', null, f)));
    const obs = h('textarea', { rows: 2 });
    $app.append(h('h2', null, `Atendimento · ${a.agd_clientes?.nome}`), h('p', { class: 'mu' }, `${a.agd_servicos?.nome} · ${dataHora(a.inicio)}`),
      h('div', { class: 'card' }, campo('Foto antes', antes), campo('Foto depois', depois),
        h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--tx);margin-top:10px' }, nao, 'Não postar (a cliente não autorizou)'),
        h('p', { class: 'mu' }, st.neg.postar_auto ? 'Sem marcar, a foto do depois vai para a fila de postagem com a marca do negócio.' : 'As fotos ficam guardadas no app; nada é postado.'),
        h('div', { class: 'row' }, campo('Valor cobrado', valor), campo('Pagamento', forma)), campo('Observação', obs),
        h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'sec', onclick: () => ir('hoje') }, 'Voltar'),
          h('button', { class: 'pri', onclick: async () => {
            const sobe = async (inp, tipo) => {
              const f = inp.files && inp.files[0]; if (!f) return null;
              if (f.size > 5 * 1024 * 1024) { toast('Foto maior que 5 MB.'); throw new Error('grande'); }
              const ext = (f.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
              const p = `${st.neg.id}/${a.id}/${tipo}-${Date.now()}.${ext}`;
              const r = await SB.storage.from('agd-fotos').upload(p, f, { contentType: f.type, upsert: false });
              if (r.error) { erro(r.error); throw r.error; } return p;
            };
            const fa = await sobe(antes, 'antes'), fd = await sobe(depois, 'depois');
            await rpc('agd_concluir', { p_ag: a.id, p_valor: +valor.value.replace(',', '.'), p_forma: forma.value, p_nao_postar: nao.checked, p_foto_antes: fa, p_foto_depois: fd, p_obs: obs.value || null });
            toast('Atendimento concluído.'); ir('hoje');
          } }, 'Concluir'))));
  }

  async function telaClientes() {
    const clis = await sel(SB.from('agd_clientes').select('id,nome,telefone,email,user_id').eq('negocio_id', st.neg.id).order('nome'));
    const nm = h('input'), tel = h('input', { inputmode: 'tel' }), em = h('input', { type: 'email', placeholder: 'para ela(e) agendar pelo app (opcional)' });
    $app.append(h('h2', null, 'Clientes'), h('div', { class: 'card' }, h('h3', null, 'Cadastrar cliente'), campo('Nome', nm), campo('WhatsApp', tel), campo('E-mail', em),
      h('button', { class: 'pri', style: 'margin-top:10px', onclick: async () => { await rpc('agd_cadastrar_cliente', { p_negocio: st.neg.id, p_nome: nm.value, p_telefone: so(tel.value) || null, p_email: em.value || null }); toast(em.value ? 'Cliente cadastrado e convidado.' : 'Cliente cadastrado.'); ir('clientes'); } }, 'Salvar')));
    clis.forEach((c) => $app.append(h('div', { class: 'card' }, h('b', null, c.nome), ' ', c.user_id ? h('span', { class: 'pill ok' }, 'usa o app') : c.email ? h('span', { class: 'pill' }, 'convidado') : null, h('div', { class: 'mu' }, [c.telefone, c.email].filter(Boolean).join(' · ')))));
  }

  // ---------- gestão ----------
  async function telaServicos() {
    const servs = await sel(SB.from('agd_servicos').select('*').eq('negocio_id', st.neg.id).order('nome'));
    $app.append(h('h2', null, 'Serviços'), h('p', { class: 'mu' }, 'O tempo de cada serviço define os horários que a cliente vê.'));
    const form = (s) => {
      const nm = h('input', { value: s ? s.nome : '' }), du = h('input', { inputmode: 'numeric', value: s ? s.duracao_min : '30' }), pr = h('input', { inputmode: 'decimal', value: s ? String(s.preco).replace('.', ',') : '' });
      const at = h('input', { type: 'checkbox', style: 'width:auto', checked: s ? s.ativo : true });
      return h('div', { class: 'card' }, campo('Serviço', nm), h('div', { class: 'row' }, campo('Duração (min)', du), campo('Preço', pr)),
        h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--tx)' }, at, 'Ativo'),
        h('button', { class: s ? 'sec' : 'pri', style: 'margin-top:8px', onclick: async () => { await rpc('agd_salvar_servico', { p_negocio: st.neg.id, p_id: s ? s.id : null, p_nome: nm.value, p_duracao: +du.value, p_preco: +pr.value.replace(',', '.'), p_ativo: at.checked }); toast('Salvo.'); ir('servicos'); } }, s ? 'Salvar' : 'Adicionar serviço'));
    };
    $app.append(form(null)); servs.forEach((s) => $app.append(form(s)));
  }

  async function telaEquipe() {
    const profs = await sel(SB.rpc('agd_equipe_detalhe', { p_negocio: st.neg.id }).then((r) => r.error ? SB.from('agd_profissionais').select('id,nome,user_id,ativo').eq('negocio_id', st.neg.id) : r));
    const servs = await sel(SB.from('agd_servicos').select('id,nome').eq('negocio_id', st.neg.id).eq('ativo', true));
    $app.append(h('h2', null, termo().profs));
    const form = (p) => {
      const nm = h('input', { value: p ? p.nome : '' });
      const vi = h('select', null, Object.entries(VINCULO).map(([k, v]) => h('option', { value: k, selected: p && p.vinculo === k }, v)));
      const pc = h('input', { inputmode: 'decimal', value: p && p.pct_salao != null ? p.pct_salao : '50' }), al = h('input', { inputmode: 'decimal', value: p && p.aluguel_mensal != null ? p.aluguel_mensal : '0' });
      const dr = h('input', { inputmode: 'numeric', value: p && p.dia_repasse ? p.dia_repasse : '5' });
      const em = h('input', { type: 'email', placeholder: 'e-mail para dar acesso ao app' });
      return h('div', { class: 'card' }, campo('Nome', nm), campo('Vínculo', vi), h('div', { class: 'row' }, campo('% que fica com o salão', pc), campo('Aluguel mensal (R$)', al), campo('Dia do repasse', dr)),
        h('p', { class: 'mu' }, 'Parceiro: contrato escrito com o percentual retido pelo salão (Lei 13.352/2016).'),
        h('button', { class: 'pri', style: 'margin-top:8px', onclick: async () => {
          const id = await rpc('agd_salvar_profissional', { p_negocio: st.neg.id, p_id: p ? p.id : null, p_nome: nm.value, p_vinculo: vi.value, p_pct_salao: +String(pc.value).replace(',', '.'), p_aluguel: +String(al.value).replace(',', '.'), p_dia_repasse: +dr.value, p_servicos: null, p_ativo: true });
          if (em.value) toast(await rpc('agd_convidar_equipe', { p_negocio: st.neg.id, p_email: em.value, p_papel: 'profissional', p_prof: id }));
          else toast('Salvo.'); ir('equipe');
        } }, p ? 'Salvar' : 'Adicionar'), campo('Dar acesso ao app', em), p && horarios(p));
    };
    $app.append(form(null)); profs.forEach((p) => $app.append(form(p)));
  }
  function horarios(p) {
    const box = h('div', { style: 'margin-top:10px' }, h('h3', null, 'Horários da semana'));
    const linhas = DIAS.map((d, i) => { const a = h('input', { type: 'time', value: i === 0 ? '' : '09:00' }), b = h('input', { type: 'time', value: i === 0 ? '' : '18:00' }); box.append(h('div', { class: 'row' }, h('span', { style: 'flex:0 0 40px' }, d), a, b)); return [i, a, b]; });
    SB.from('agd_horarios').select('*').eq('prof_id', p.id).then((r) => { if (r.data && r.data.length) { linhas.forEach(([, a, b]) => { a.value = ''; b.value = ''; }); r.data.forEach((x) => { const l = linhas[x.dia_semana]; l[1].value = x.inicio.slice(0, 5); l[2].value = x.fim.slice(0, 5); }); } });
    box.append(h('button', { class: 'sec', style: 'margin-top:8px', onclick: async () => {
      const hs = linhas.filter(([, a, b]) => a.value && b.value && a.value < b.value).map(([i, a, b]) => ({ dia: i, inicio: a.value, fim: b.value }));
      await rpc('agd_salvar_horarios', { p_prof: p.id, p_horarios: hs }); toast('Horários salvos.');
    } }, 'Salvar horários'), h('p', { class: 'mu' }, 'Deixe em branco os dias de folga.'));
    return box;
  }

  async function telaRepasse() {
    const mes = h('input', { type: 'month', value: mesISO().slice(0, 7) }), box = h('div');
    $app.append(h('h2', null, 'Repasse do mês'), mes, box);
    async function carregar() {
      box.textContent = '';
      const r = await sel(SB.rpc('agd_repasse', { p_negocio: st.neg.id, p_mes: mes.value + '-01' }));
      if (!r.length) return box.append(h('p', { class: 'mu' }, 'Sem atendimentos concluídos.'));
      r.forEach((x) => box.append(h('div', { class: 'card' }, h('b', null, x.profissional), ' ', h('span', { class: 'pill' }, VINCULO[x.vinculo] || x.vinculo),
        h('div', null, `${x.atendimentos} atendimentos · faturou ${brl(x.faturamento)}`),
        h('div', null, `Salão fica com ${brl(x.salao_fica)} · profissional recebe `, h('b', null, brl(x.profissional_recebe))),
        h('div', { class: 'mu' }, `Repasse no dia ${x.dia_repasse}`))));
    }
    mes.onchange = carregar; carregar();
  }

  // marca do negócio + brinde do C-0778 (manual e história da marca, assinado pela A8)
  // ---------- avisos: confirmação e lembrete enviados pelo WhatsApp da equipe (sem custo, sem robô) ----------
  async function telaAvisos() {
    const lista = h('div');
    $app.append(h('h2', null, 'Avisos para enviar'),
      h('p', { class: 'mu' }, 'Confirmações e lembretes que já estão na hora. Toque em "Enviar no WhatsApp": a mensagem abre pronta no seu WhatsApp, é só mandar.'), lista);
    async function carregar() {
      lista.textContent = '';
      const r = await SB.rpc('agd_avisos_equipe', { p_negocio: st.neg.id });
      if (r.error) return erro(r.error);
      const av = r.data || [];
      if (!av.length) return lista.append(h('p', { class: 'mu' }, 'Nada para enviar agora. 👍'));
      av.forEach((v) => {
        const tel = so(v.telefone); const num = tel.length <= 11 ? '55' + tel : tel;
        lista.append(h('div', { class: 'card' }, h('b', null, v.cliente || 'Cliente'), ' ', h('span', { class: 'pill' }, v.tipo),
          h('p', { style: 'margin:8px 0' }, v.texto),
          h('div', { class: 'row' },
            tel ? h('a', { class: 'pri', style: 'text-align:center;padding:11px;border-radius:10px;font-weight:600;text-decoration:none', target: '_blank', rel: 'noopener',
              href: `https://wa.me/${num}?text=${encodeURIComponent(v.texto)}`, onclick: () => setTimeout(async () => { await rpc('agd_aviso_marcar', { p_id: v.id, p_enviado: true }); carregar(); }, 800) }, 'Enviar no WhatsApp')
              : h('span', { class: 'mu' }, 'Cliente sem telefone'),
            h('button', { class: 'sec', onclick: async () => { await rpc('agd_aviso_marcar', { p_id: v.id, p_enviado: false }); carregar(); } }, 'Descartar'))));
      });
    }
    carregar();
  }

  // ---------- página online + sinal por Pix ----------
  function telaOnline() {
    const n = st.neg;
    const ativo = h('input', { type: 'checkbox', style: 'width:auto', checked: !!n.agenda_online });
    const sugestao = String(n.nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    const slug = h('input', { value: n.slug || sugestao, placeholder: 'studio-da-ana' });
    const pct = h('select', null, [0, 10, 20, 30, 50, 100].map((v) => h('option', { value: v, selected: (n.sinal_pct || 0) === v }, v ? `${v}% do valor` : 'Não cobrar sinal')));
    const chave = h('input', { value: n.pix_chave || '', placeholder: 'CPF, CNPJ, e-mail, celular ou chave aleatória' });
    const pnome = h('input', { value: n.pix_nome || '', maxlength: 25, placeholder: 'Nome do recebedor (como no banco)' });
    const pcid = h('input', { value: n.pix_cidade || n.cidade || '', maxlength: 15, placeholder: 'Cidade' });
    const link = () => `${location.origin}/app/agenda/marcar/?n=${encodeURIComponent(slug.value.trim().toLowerCase())}`;
    const verLink = h('p', { class: 'mu', style: 'word-break:break-all' });
    const atualiza = () => { verLink.textContent = link(); }; slug.oninput = atualiza; atualiza();
    $app.append(h('h2', null, 'Agenda online'),
      h('p', { class: 'mu' }, 'A cliente marca sozinha por um link, sem baixar app e sem criar conta. Coloque o link na bio do Instagram e no WhatsApp.'),
      h('div', { class: 'card' },
        h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--tx)' }, ativo, 'Ligar agendamento online'),
        campo('Endereço da sua página (só letras minúsculas, números e hífen)', slug), verLink,
        h('div', { class: 'row' },
          h('button', { class: 'sec', onclick: async () => { try { await navigator.clipboard.writeText(link()); toast('Link copiado.'); } catch (e) { toast(link()); } } }, 'Copiar link'),
          h('a', { class: 'sec', style: 'text-align:center;padding:11px;border-radius:10px;font-weight:600;text-decoration:none;color:var(--tx)', href: link(), target: '_blank', rel: 'noopener', onclick: (e) => { e.currentTarget.href = link(); } }, 'Ver página'))),
      h('div', { class: 'card' }, h('h3', null, 'Sinal para garantir o horário'),
        h('p', { class: 'mu' }, 'Diminui falta. A cliente paga pelo Pix na hora; se não pagar em 1 hora, o horário volta a ficar livre sozinho. Quando o dinheiro cair, toque em "Sinal recebido" na Agenda.'),
        campo('Quanto cobrar', pct), campo('Chave Pix', chave), h('div', { class: 'row' }, campo('Nome do recebedor', pnome), campo('Cidade', pcid))),
      h('button', { class: 'pri', style: 'width:100%', onclick: async () => {
        await rpc('agd_salvar_online', { p_negocio: n.id, p_ativo: ativo.checked, p_slug: slug.value, p_sinal_pct: +pct.value, p_pix_chave: chave.value, p_pix_nome: pnome.value, p_pix_cidade: pcid.value });
        Object.assign(n, { agenda_online: ativo.checked, slug: slug.value.trim().toLowerCase(), sinal_pct: +pct.value, pix_chave: chave.value.trim(), pix_nome: pnome.value.trim().toUpperCase(), pix_cidade: pcid.value.trim().toUpperCase() });
        toast(ativo.checked ? 'Agenda online ligada. Copie o link e divulgue.' : 'Salvo.');
      } }, 'Salvar'));
  }

  function telaMarca() {
    const n = st.neg;
    const logo = h('input', { value: n.logo_url || '', placeholder: 'https://… link do logo' }), capa = h('input', { value: n.capa_url || '', placeholder: 'https://… link da capa' });
    const c1 = h('input', { type: 'color', value: n.cor_primaria || APP.cor }), c2 = h('input', { type: 'color', value: n.cor_secundaria || '#0C0C0E' });
    const hist = h('textarea', { rows: 4, placeholder: 'Como começou, o que te move, o que a cliente sente aqui.' }); hist.value = n.historia || '';
    const post = h('input', { type: 'checkbox', style: 'width:auto', checked: n.postar_auto });
    $app.append(h('h2', null, 'Marca do negócio'), h('div', { class: 'card' }, campo('Logo', logo), campo('Capa', capa), h('div', { class: 'row' }, campo('Cor principal', c1), campo('Cor de apoio', c2)), campo('História da marca', hist),
      h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--tx);margin-top:8px' }, post, 'Postar antes e depois automaticamente (quem marcar "não postar" fica de fora)'),
      h('button', { class: 'pri', style: 'margin-top:10px', onclick: async () => {
        await rpc('agd_salvar_negocio', { p_negocio: n.id, p_dados: { logo_url: logo.value.trim(), capa_url: capa.value.trim(), cor_primaria: c1.value, cor_secundaria: c2.value, historia: hist.value, postar_auto: post.checked } });
        Object.assign(n, { logo_url: logo.value.trim() || null, capa_url: capa.value.trim() || null, cor_primaria: c1.value.toUpperCase(), cor_secundaria: c2.value.toUpperCase(), historia: hist.value, postar_auto: post.checked });
        vestirMarca(n); toast('Marca aplicada no app.');
      } }, 'Salvar marca')), manual(n));
  }
  function manual(n) {
    const p = (n.cor_primaria || APP.cor), s = (n.cor_secundaria || '#0C0C0E');
    const txt = (c) => (window.A8WhiteLabel ? A8WhiteLabel.textoSobre(c) : '#000');
    const tom = { barbearia: 'Direto, parceiro e confiante.', salao: 'Acolhedor, cuidadoso e atual.', manicure: 'Leve, detalhista e próximo.', estetica: 'Técnico, seguro e gentil.' }[n.nicho] || 'Claro, próximo e profissional.';
    const wa = 'https://wa.me/5516996381102?text=' + encodeURIComponent(`Quero registrar a marca ${n.nome} (A8 Marcas)`);
    return h('div', { class: 'manual', style: 'margin-top:16px' },
      h('div', { class: 'mu', style: 'color:#666' }, 'Presente A8 Company'), h('h1', null, 'Manual da marca'), h('h2', { style: 'margin-top:0' }, n.nome),
      n.logo_url && h('img', { src: n.logo_url, alt: 'Logo', style: 'max-height:90px;margin:10px 0' }),
      h('h3', null, 'Cores'),
      h('div', null, h('span', { class: 'cor', style: `background:${p}` }), h('span', { class: 'cor', style: `background:${s}` })),
      h('p', null, `Principal ${p.toUpperCase()} (texto em ${txt(p) === '#000000' ? 'preto' : 'branco'} por cima) · Apoio ${s.toUpperCase()}`),
      h('h3', null, 'Tom de voz'), h('p', null, tom),
      h('h3', null, 'Uso do logo'), h('p', null, 'Sempre com espaço ao redor, sobre fundo liso; não distorcer nem mudar as cores.'),
      h('h3', null, 'Nossa história'), h('p', null, n.historia || 'Escreva a sua história na aba Marca: ela aparece aqui e na sua página.'),
      h('p', { style: 'margin-top:18px;font-size:12px;color:#666' }, 'Feito pela A8 Company · a8company.com.br'),
      h('div', { class: 'row noprint', style: 'margin-top:10px' }, h('button', { class: 'sec', style: 'background:#eee;color:#111', onclick: () => print() }, 'Salvar em PDF'),
        h('a', { href: wa, target: '_blank', rel: 'noopener', class: 'pri', style: 'text-align:center;padding:11px;border-radius:10px;font-weight:600;background:#111;color:#fff;text-decoration:none' }, 'Proteger minha marca no INPI (A8 Marcas)')));
  }

  SB.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
  iniciar().catch(erro);
})();
