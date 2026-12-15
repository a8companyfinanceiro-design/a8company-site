/* A8 Assessor — app do cliente (v1.1 · 14/12/2026)
   Módulo "Área do cliente A8": para outro produto da A8, copie esta pasta e troque o bloco CFG.
   Só a chave pública fica aqui. Quem vê o quê é decidido pelas regras do banco (cada pessoa vê só a própria parte).
   Texto sempre por textContent (sem injeção de HTML). Abra com ?demo para mostrar o app com dados de exemplo. */
(function () {
  'use strict';
  const CFG = {
    produto: 'A8 Assessor', modulo: 'assessor', versao: '1.1.0',
    url: 'https://koxormltidkmdwxgqbsm.supabase.co', chave: 'sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe',
    whatsapp: '5516997832588',
    pagina: 'https://a8company.com.br/sistemas/assessor/',
    cadastro: 'https://a8company.com.br/sistemas/assessor/cadastro/',
    termos: 'https://a8company.com.br/sistemas/assessor/termos/',
    privacidade: 'https://a8company.com.br/sistemas/assessor/privacidade/',
    parceria: { percentual: 25, carencia_dias: 7, saque_minimo: 50, dia_pagamento: 10, saque_liberado: false },
    planos: [
      { codigo: 'assessor-pessoal', nome: 'A8 Assessor Pessoal', publico: 'Pessoa física: rotina, agenda e gastos', preco_mensal: 29.9, preco_anual: 299,
        limites: { telefones: 1, comandos_mes: 400, mensagens_dia: 40 }, inclui: ['WhatsApp por texto e áudio', 'Tarefas e lembretes', 'Agenda', 'Controle de gastos e receitas', 'Resumo por pedido'] },
      { codigo: 'assessor-profissional', nome: 'A8 Assessor Profissional', publico: 'Quem quer controlar a vida pessoal e a empresa no mesmo lugar', preco_mensal: 79.9, preco_anual: 799,
        limites: { telefones: 3, comandos_mes: 1200, mensagens_dia: 80 }, inclui: ['Tudo do Pessoal', '2 contas: pessoal e empresa', 'Até 3 números da equipe', 'Contas a pagar e a receber simples', 'Kit de marca grátis'] },
      { codigo: 'assessor-empresario', nome: 'A8 Assessor Empresário', publico: 'Dono de várias empresas', preco_mensal: 199, preco_anual: 1990,
        limites: { telefones: 5, comandos_mes: 5000, mensagens_dia: 200 }, inclui: ['Tudo do Profissional', 'Central de Comandos por empresa', 'Agenda com cor por empresa no Google', 'CEOs de IA por empresa', 'Prioridade no suporte'] }]
  };
  const DEMO = new URLSearchParams(location.search).has('demo');
  const RECUPERA = /type=recovery/.test(location.hash); // chegou pelo link de "Esqueci a senha"
  const SB = DEMO ? clienteDemo() : supabase.createClient(CFG.url, CFG.chave);
  const st = { user: null, dono: false, nome: '', clientes: [], cli: null, acessos: [], hojeAcesso: [], planos: CFG.planos, aba: 'inicio', anual: false, cad: null, cadLiberado: false };
  const $app = document.getElementById('app'), $tabs = document.getElementById('tabs'), $sair = document.getElementById('sair'), $quem = document.getElementById('quem');
  if (DEMO) document.getElementById('faixa').hidden = false;

  // ---------- utilidades ----------
  function h(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return e;
  }
  const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataBR = (d) => { if (!d) return '—'; const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d)); return m ? m[3] + '/' + m[2] + '/' + m[1] : new Date(d).toLocaleDateString('pt-BR'); };   // data sem hora não muda de dia pelo fuso
  const horaBR = (d) => (d ? new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
  const limpa = () => { $app.textContent = ''; };
  const poe = (...nos) => $app.append(...nos.flat().filter((x) => x != null && x !== false));   // põe na tela, pulando o que veio vazio
  function toast(msg) { const t = h('div', { class: 'toast', role: 'status' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3600); }
  const texto = (e) => String((e && (e.message || e.error_description)) || e || 'Não deu certo. Tente de novo.');
  const falta = (r) => r && r.error && (r.error.code === 'PGRST202' || r.error.code === '42883'); // função ainda não liberada no banco
  async function sel(q) { const r = await q; if (r.error) { toast(texto(r.error)); return []; } return r.data || []; }
  const campo = (rot, el) => h('div', null, h('label', null, rot), el);
  const kpi = (valor, rotulo) => h('div', { class: 'kpi' }, h('b', null, valor), h('span', null, rotulo));
  const zap = (msg) => 'https://wa.me/' + CFG.whatsapp + (msg ? '?text=' + encodeURIComponent(msg) : '');
  const inicioDoDia = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const nomePlano = (cod) => { const p = st.planos.find((x) => x.codigo === cod || x.codigo === 'assessor-' + cod); return p ? p.nome : ({ interno: 'Uso interno', cortesia: 'Cortesia', teste: 'Teste grátis' })[cod] || cod || '—'; };
  const PERMISSAO = { agenda_livre: 'Ver horários livres e pedir um horário', melhorias: 'Mandar sugestões de melhoria', lancar: 'Lançar gastos e comprovantes', financeiro: 'Consultar o financeiro', resumo: 'Receber o resumo' };
  const permissao = (p) => { const [k, emp] = String(p).split(':'); return (PERMISSAO[k] || k) + (emp ? ' · ' + emp : ''); };

  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const bissexto = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
  function proxAniv(dia, mes) {   // próxima data do aniversário e quantos dias faltam (29/02 vira 28/02 fora de ano bissexto)
    const hj = inicioDoDia(), em = (a) => new Date(a, mes - 1, mes === 2 && dia === 29 && !bissexto(a) ? 28 : dia);
    let d = em(hj.getFullYear()); if (d < hj) d = em(hj.getFullYear() + 1);
    return { data: d, dias: Math.round((d - hj) / 86400000) };
  }
  const quandoAniv = (n) => (n === 0 ? 'hoje 🎂' : n === 1 ? 'amanhã' : 'em ' + n + ' dias');
  const dataAniv = (c) => String(c.aniversario_dia).padStart(2, '0') + '/' + String(c.aniversario_mes).padStart(2, '0');
  const comAniv = (lista) => lista.filter((x) => x.aniversario_dia).map((x) => Object.assign({ p: proxAniv(x.aniversario_dia, x.aniversario_mes) }, x)).sort((a, b) => a.p.dias - b.p.dias);
  const mascaraCnpj = (c) => (/^[0-9A-Z]{14}$/.test(c) ? c.slice(0, 2) + '.' + c.slice(2, 5) + '.' + c.slice(5, 8) + '/' + c.slice(8, 12) + '-' + c.slice(12) : c);
  const CAMPO = { nome: 'nome', data_nascimento: 'nascimento', email_pessoal: 'e-mail pessoal', nome_fantasia: 'nome fantasia', cnpj: 'CNPJ', email_corporativo: 'e-mail da empresa', foto: 'foto', cpf: 'CPF' };
  function reduzirFoto(f) {   // corta em quadrado e reduz para 512 px; a foto original não sai do aparelho
    return new Promise((ok, erro) => {
      const img = new Image(), url = URL.createObjectURL(f);
      img.onload = () => {
        const l = Math.min(img.naturalWidth, img.naturalHeight), cv = document.createElement('canvas'); cv.width = cv.height = 512;
        cv.getContext('2d').drawImage(img, (img.naturalWidth - l) / 2, (img.naturalHeight - l) / 2, l, l, 0, 0, 512, 512);
        URL.revokeObjectURL(url); cv.toBlob((b) => (b ? ok(b) : erro(new Error('foto'))), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('foto')); };
      img.src = url;
    });
  }

  // ---------- entrada ----------
  async function iniciar() {
    const { data } = await SB.auth.getSession();
    st.user = data.session ? data.session.user : null;
    $sair.hidden = !st.user;
    if (!st.user) return telaEntrar('entrar');
    if (RECUPERA && !st.senhaOk) return telaNovaSenha();
    await carregar();
  }
  $sair.onclick = async () => { await SB.auth.signOut(); location.reload(); };

  function telaEntrar(modo) {
    limpa(); $tabs.hidden = true; $quem.textContent = '';
    const em = h('input', { type: 'email', autocomplete: 'email', placeholder: 'seu@email.com', inputmode: 'email' });
    const se = h('input', { type: 'password', autocomplete: modo === 'entrar' ? 'current-password' : 'new-password', minlength: 8 });
    const acao = async (bt) => {
      const email = em.value.trim().toLowerCase();
      if (!email.includes('@')) return toast('Digite o seu e-mail.');
      if (modo !== 'esqueci' && se.value.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.');
      bt.disabled = true;
      try {
        if (modo === 'entrar') {
          const r = await SB.auth.signInWithPassword({ email, password: se.value });
          if (r.error) return toast(/invalid/i.test(r.error.message) ? 'E-mail ou senha incorretos.' : /confirm/i.test(r.error.message) ? 'Confirme o seu e-mail pelo link que enviamos e tente de novo.' : texto(r.error));
          return iniciar();
        }
        if (modo === 'primeiro') {
          const r = await SB.auth.signUp({ email, password: se.value, options: { emailRedirectTo: location.origin } });
          if (r.error) return toast(/already|registered/i.test(r.error.message) ? 'Este e-mail já tem cadastro. Use Entrar ou Esqueci a senha.' : /database|liberado/i.test(r.error.message) ? 'Este e-mail ainda não está liberado. Fale com quem te convidou ou comece pelo WhatsApp.' : texto(r.error));
          limpa(); poe(h('h1', null, 'Confira o seu e-mail'), h('div', { class: 'card' }, h('p', null, 'Enviamos um link de confirmação para ' + email + '.'), h('p', { class: 'mu' }, 'Abra o link e depois volte aqui para entrar.')), h('button', { class: 'sec', onclick: () => telaEntrar('entrar') }, 'Voltar para Entrar'));
          return;
        }
        const r = await SB.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
        if (r.error) return toast(texto(r.error));
        toast('Se o e-mail tiver cadastro, o link para criar nova senha chega em instantes.');
      } finally { bt.disabled = false; }
    };
    const T = { entrar: ['Entrar', 'Entrar'], primeiro: ['Primeiro acesso', 'Criar minha senha'], esqueci: ['Esqueci a senha', 'Enviar o link'] }[modo];
    poe(
      h('h1', null, modo === 'entrar' ? 'Seu assessor no WhatsApp, agora também em app.' : T[0]),
      h('p', { class: 'mu' }, modo === 'primeiro' ? 'Use o e-mail que foi liberado para você e crie a sua senha.' : modo === 'esqueci' ? 'Enviamos um link para você criar uma senha nova.' : 'Veja o seu plano, os seus números e o que tem para hoje. Cada pessoa vê só a própria parte.'),
      h('div', { class: 'card' }, campo('E-mail', em), modo !== 'esqueci' ? campo(modo === 'primeiro' ? 'Crie uma senha (8 ou mais caracteres)' : 'Senha', se) : null,
        h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'pri', onclick: (ev) => acao(ev.currentTarget) }, T[1]))),
      h('div', { class: 'row' },
        modo !== 'entrar' ? h('button', { class: 'lk', onclick: () => telaEntrar('entrar') }, 'Já tenho senha') : h('button', { class: 'lk', onclick: () => telaEntrar('primeiro') }, 'Primeiro acesso'),
        modo !== 'esqueci' ? h('button', { class: 'lk', onclick: () => telaEntrar('esqueci') }, 'Esqueci a senha') : null),
      h('div', { class: 'card' }, h('h3', null, 'Ainda não usa o A8 Assessor?'), h('p', { class: 'mu' }, '7 dias grátis, com ativação na hora pelo WhatsApp.'),
        h('div', { class: 'row' }, h('a', { class: 'bt sec', href: CFG.cadastro }, 'Começar grátis'), h('a', { class: 'bt sec', href: CFG.pagina }, 'Conhecer'))));
  }

  function telaNovaSenha() {
    limpa(); $tabs.hidden = true;
    const s1 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8 }), s2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8 });
    poe(h('h1', null, 'Criar nova senha'), h('div', { class: 'card' }, campo('Nova senha (8 ou mais caracteres)', s1), campo('Repita a nova senha', s2),
      h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'pri', onclick: async () => { if (await trocarSenha(s1.value, s2.value)) { st.senhaOk = true; history.replaceState(null, '', location.pathname); iniciar(); } } }, 'Salvar a nova senha'))));
  }
  async function trocarSenha(a, b) {
    if (a.length < 8) { toast('A senha precisa ter pelo menos 8 caracteres.'); return false; }
    if (a !== b) { toast('As duas senhas não são iguais.'); return false; }
    const r = await SB.auth.updateUser({ password: a });
    if (r.error) { toast(texto(r.error)); return false; }
    toast('Senha alterada.'); return true;
  }

  async function carregar() {
    limpa(); poe(h('p', { class: 'mu' }, 'Carregando…'));
    const contas = () => SB.from('assessor_clientes').select('id,nome,apelido,plano,modo,ativo,cidade,limite_mensagens_dia,limite_comandos_mes').order('nome');
    const [perfil, clientes, painel, planos, cad] = await Promise.all([
      SB.from('perfis').select('nome,papel').eq('id', st.user.id).maybeSingle(), contas(),
      SB.rpc('assessor_meu_painel'), SB.rpc('a8_planos_do_modulo', { p_modulo: CFG.modulo }), SB.rpc('assessor_meu_perfil')]);
    st.dono = !!(perfil.data && perfil.data.papel === 'dono');
    st.nome = (perfil.data && perfil.data.nome) || '';
    st.clientes = (clientes.data || []).filter((c) => c.ativo);
    st.acessos = (painel.data && painel.data.acessos) || [];
    st.hojeAcesso = (painel.data && painel.data.hoje) || [];
    st.cadLiberado = !falta(cad); st.cad = !cad.error && cad.data ? cad.data : null;
    // quem só tem acesso à empresa de outra pessoa ganha a área pessoal dela, separada da empresa
    if (!st.clientes.length && st.acessos.length && st.cadLiberado) {
      const a = await SB.rpc('assessor_ativar_area_pessoal');
      if (!a.error && a.data) { st.clientes = ((await contas()).data || []).filter((c) => c.ativo); if (st.cad) st.cad.cliente_id = a.data; }
    }
    st.cli = (st.cad && st.clientes.find((c) => c.id === st.cad.cliente_id)) || st.clientes.find((c) => c.modo === 'hub') || st.clientes[0] || null;
    if (Array.isArray(planos.data) && planos.data.length) st.planos = planos.data;
    $quem.textContent = st.user.email || '';
    const abas = [['inicio', 'Início'], ['pessoas', 'Pessoas'], ['plano', 'Planos'], ['parceiro', 'Parceiro'], ['ajustes', 'Ajustes']];
    if (st.dono) abas.splice(4, 0, ['clientes', 'Clientes']);
    $tabs.hidden = false; $tabs.textContent = '';
    abas.forEach(([id, rot]) => $tabs.append(h('button', { 'data-aba': id, onclick: () => abrir(id) }, rot)));
    abrir(st.aba);
  }
  function abrir(id) {
    st.aba = id;
    $tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.aba === id));
    limpa(); poe(h('p', { class: 'mu' }, 'Carregando…')); window.scrollTo(0, 0);
    ({ inicio: telaInicio, pessoas: telaPessoas, plano: telaPlano, parceiro: telaParceiro, ajustes: telaAjustes, clientes: telaClientes })[id]().catch((e) => toast(texto(e)));
  }
  const itemHoje = (i) => h('div', { class: 'lin' }, h('div', null, h('b', null, i.titulo || '(sem título)'), h('p', { class: 'mu' }, (i.tipo || 'item') + (i.quando ? ' · ' + horaBR(i.quando) : ''))),
    h('span', { class: 'pill' + (i.status === 'feito' ? ' ok' : '') }, i.status || 'aberto'));

  // ---------- Início ----------
  async function telaInicio() {
    const c = st.cli, propria = c && (!st.dono || c.modo === 'hub'); // o dono só abre o conteúdo da própria conta
    let fones = [], hoje = [], msgs = 0, anivs = [];
    if (propria) {
      const ini = inicioDoDia(), fim = new Date(ini.getTime() + 86400000);
      const nv = await SB.from('assessor_contatos').select('id,nome,grupos,aniversario_dia,aniversario_mes').eq('cliente_id', c.id).eq('ativo', true).not('aniversario_dia', 'is', null);
      anivs = comAniv(nv.error ? [] : nv.data || []).filter((x) => x.p.dias <= 30).slice(0, 3);
      const [f, i, m] = await Promise.all([
        sel(SB.from('assessor_telefones').select('telefone,nome_pessoa,ativo,ativado_em').eq('cliente_id', c.id)),
        sel(SB.from('assessor_itens').select('tipo,titulo,quando,status').eq('cliente_id', c.id).gte('quando', ini.toISOString()).lt('quando', fim.toISOString()).order('quando')),
        SB.from('assessor_wa_mensagens').select('id', { count: 'exact', head: true }).eq('cliente_id', c.id).gte('criado_em', ini.toISOString())]);
      fones = f; hoje = i.filter((x) => x.status !== 'cancelado'); msgs = m.count || 0;
    }
    limpa();
    const primeiro = (st.nome || (c && (c.apelido || c.nome)) || (st.acessos[0] && st.acessos[0].nome) || '').split(' ')[0];
    poe(h('h1', null, primeiro ? 'Olá, ' + primeiro + '.' : 'Olá.'));
    if (!c && !st.acessos.length) {
      poe(h('div', { class: 'card' }, h('h3', null, 'Sua conta ainda não está ligada a um A8 Assessor.'),
        h('p', { class: 'mu' }, 'Se você já usa o Assessor no WhatsApp, peça para liberarem este e-mail. Se ainda não usa, comece grátis.'),
        h('div', { class: 'row' }, h('a', { class: 'bt pri', href: CFG.cadastro }, 'Começar grátis'), h('button', { class: 'sec', onclick: () => abrir('plano') }, 'Ver os planos'))));
      return;
    }
    if (c) {
      poe(h('p', { class: 'mu' }, c.nome), h('div', { class: 'kpis' }, kpi(nomePlano(c.plano).replace('A8 Assessor ', ''), 'seu plano'),
        propria && fones.length ? kpi(fones.filter((f) => f.ativo).length + ' de ' + fones.length, 'números ativos') : null,
        propria ? kpi(msgs + (c.limite_mensagens_dia ? ' / ' + c.limite_mensagens_dia : ''), 'mensagens hoje') : null,
        propria ? kpi(hoje.length, 'para hoje') : null));
      if (!propria) poe(h('div', { class: 'card' }, h('p', { class: 'mu' }, 'O conteúdo desta conta é do cliente e não aparece aqui. Você vê só o plano e a situação.')));
      if (propria) {
        poe(h('h3', null, 'Para hoje'), h('div', { class: 'card' }, hoje.length ? hoje.map(itemHoje) : h('p', { class: 'mu' }, 'Nada marcado para hoje. Para marcar, é só falar com o Assessor no WhatsApp.')),
          anivs.length ? h('h3', null, 'Próximos aniversários') : null,
          anivs.length ? h('div', { class: 'card' }, anivs.map((a) => h('div', { class: 'lin' },
            h('div', null, h('b', null, a.nome), h('p', { class: 'mu' }, dataAniv(a) + ((a.grupos || []).length ? ' · ' + a.grupos.join(' · ') : ''))),
            h('span', { class: 'pill' + (a.p.dias <= 7 ? ' ok' : '') }, quandoAniv(a.p.dias)))), h('button', { class: 'lk', onclick: () => abrir('pessoas') }, 'Ver todas as pessoas')) : null,
          fones.length ? h('h3', null, 'Números ligados') : null, fones.length ? h('div', { class: 'card' }, fones.map((f) => h('div', { class: 'lin' },
            h('div', null, h('b', null, f.nome_pessoa || 'Sem nome'), h('p', { class: 'mu' }, 'final ' + String(f.telefone || '').replace(/\D/g, '').slice(-4))),
            h('span', { class: 'pill' + (f.ativo ? ' ok' : '') }, f.ativo ? 'ativo' : 'aguardando ativação')))) : null);
        if (st.cad && st.cad.preenchidos < st.cad.total) poe(h('div', { class: 'card dest' },
          h('b', null, 'Seu cadastro está em ' + st.cad.preenchidos + ' de ' + st.cad.total + '.'),
          h('p', { class: 'mu' }, 'Falta: ' + (st.cad.faltam || []).filter((k) => k !== 'nome').map((k) => CAMPO[k] || k).join(', ') + '.'),
          h('button', { class: 'sec', onclick: () => abrir('ajustes') }, 'Completar o cadastro')));
      }
    }
    st.acessos.forEach((a) => poe(h('h3', null, 'Seu acesso em ' + (a.conta || 'empresa')), h('div', { class: 'card' },
      h('div', { class: 'kpis' }, kpi(a.msgs_hoje + (a.limite_msgs_dia ? ' / ' + a.limite_msgs_dia : ''), 'mensagens hoje'), kpi(a.msgs_mes, 'mensagens no mês'), kpi('final ' + a.telefone_final, 'seu número')),
      h('p', { class: 'mu', style: 'margin-top:10px' }, (a.papel || 'Função não informada') + (a.empresa_padrao ? ' · empresa padrão: ' + a.empresa_padrao : '')),
      h('p', null, 'O que você pode fazer:'), (a.permissoes || []).length ? h('ul', null, a.permissoes.map((p) => h('li', null, permissao(p)))) : h('p', { class: 'mu' }, 'Só receber mensagens.'))));
    if (st.acessos.length) poe(h('h3', null, 'Seus compromissos de hoje'), h('div', { class: 'card' }, st.hojeAcesso.length ? st.hojeAcesso.map(itemHoje) : h('p', { class: 'mu' }, 'Nada marcado para hoje.')));
    poe(h('a', { class: 'bt pri', href: zap(), target: '_blank', rel: 'noopener', style: 'width:100%;margin-top:8px' }, 'Abrir o Assessor no WhatsApp'));
  }

  // ---------- Planos ----------
  async function telaPlano() {
    const c = st.cli;
    const assin = c ? await sel(SB.from('a8_assinaturas').select('status,valor_mensal,inicio').eq('assessor_cliente_id', c.id).order('inicio', { ascending: false }).limit(1)) : [];
    limpa();
    poe(h('h1', null, 'Planos e valores'), h('p', { class: 'mu' }, 'Comece pequeno e cresça junto. A troca de plano é confirmada por uma pessoa da A8 e nada é cobrado sem o seu ok.'));
    if (c) poe(h('div', { class: 'card dest' }, h('b', null, 'Seu plano hoje: ' + nomePlano(c.plano)),
      assin[0] ? h('p', { class: 'mu' }, 'Assinatura ' + assin[0].status + ' · ' + brl(assin[0].valor_mensal) + ' por mês · desde ' + dataBR(assin[0].inicio)) : null));
    const troca = h('div', { class: 'row' }, h('button', { class: st.anual ? 'sec' : 'pri', onclick: () => { st.anual = false; telaPlano(); } }, 'Mensal'), h('button', { class: st.anual ? 'pri' : 'sec', onclick: () => { st.anual = true; telaPlano(); } }, 'Anual'));
    poe(troca);
    st.planos.forEach((p) => {
      const atual = c && (c.plano === p.codigo || 'assessor-' + c.plano === p.codigo), L = p.limites || {};
      poe(h('div', { class: 'card' + (atual ? ' dest' : '') },
        h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, p.nome), atual ? h('span', { class: 'pill ok', style: 'flex:0' }, 'seu plano') : null),
        h('p', { class: 'mu' }, p.publico || ''),
        h('div', { class: 'preco' }, st.anual ? brl(p.preco_anual) : brl(p.preco_mensal), h('small', null, st.anual ? ' por ano' : ' por mês')),
        h('ul', null, (p.inclui || []).map((x) => h('li', null, x))),
        h('p', { class: 'mu' }, [L.telefones ? L.telefones + (L.telefones > 1 ? ' números' : ' número') : null, L.comandos_mes ? L.comandos_mes.toLocaleString('pt-BR') + ' comandos por mês' : null, L.mensagens_dia ? L.mensagens_dia + ' mensagens por dia' : null].filter(Boolean).join(' · ')),
        atual ? null : h('a', { class: 'bt pri', href: zap('Quero o plano ' + p.nome + (st.anual ? ' (anual)' : ' (mensal)') + ' no meu A8 Assessor.'), target: '_blank', rel: 'noopener', style: 'width:100%' }, 'Quero este plano')));
    });
  }

  // ---------- Parceiro ----------
  async function telaParceiro() {
    const r = await SB.rpc('assessor_parceiro_resumo');
    const liberado = !falta(r) && !r.error && r.data, d = liberado ? r.data : {}, R = Object.assign({}, CFG.parceria, d.regras || {}), pct = Number(R.percentual), P = d.parceiro, S = d.saldo || {}, I = d.indicacoes || {};
    limpa();
    poe(h('h1', null, 'Seja um Parceiro A8 Assessor'),
      h('p', null, 'Indique o A8 Assessor e ganhe ' + pct + '% do valor que a pessoa indicada paga na assinatura.'),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Como funciona'), h('ul', null,
        h('li', null, 'Você recebe um link só seu e manda para quem quiser.'),
        h('li', null, 'Quando a pessoa assina pelo seu link, a indicação fecha.'),
        h('li', null, 'Você ganha ' + pct + '% do que ela paga' + (R.modo === 'unica' ? ', uma vez.' : ', todo mês, enquanto ela continuar assinante e você também.')),
        h('li', null, 'O ganho primeiro abate a sua mensalidade. O que passar vira crédito, que acumula e pode ser sacado.'))),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Quanto dá'), h('table', null,
        h('tr', null, h('th', null, 'Plano da pessoa indicada'), h('th', { class: 'n' }, 'Ela paga'), h('th', { class: 'n' }, 'Você ganha')),
        st.planos.map((p) => h('tr', null, h('td', null, p.nome.replace('A8 Assessor ', '')), h('td', { class: 'n' }, brl(p.preco_mensal)), h('td', { class: 'n ok' }, brl(Math.round(p.preco_mensal * pct) / 100) + '/mês')))),
        h('p', { class: 'mu' }, 'Exemplo: com 4 indicações ativas do mesmo plano que o seu, a sua mensalidade fica zerada. Da 5ª em diante, vira crédito.')));
    if (!liberado) poe(h('div', { class: 'card dest' }, h('b', null, 'Seu link de parceiro aparece aqui assim que o programa for liberado.'), h('p', { class: 'mu' }, 'Falta pouco: as regras estão em revisão final.')));
    else if (!P) {
      const ok = h('input', { type: 'checkbox', style: 'width:auto;margin-right:8px' });
      poe(h('div', { class: 'card dest' }, h('label', { style: 'font-size:14px;color:#fff' }, ok, 'Li e aceito as regras do programa (versão ' + (R.versao || 'v1') + ').'),
        h('button', { class: 'pri', style: 'width:100%;margin-top:8px', onclick: async (ev) => {
          if (!ok.checked) return toast('Marque que leu e aceita as regras.');
          const bt = ev.currentTarget; bt.disabled = true; const x = await SB.rpc('assessor_parceiro_entrar'); if (x.error) { bt.disabled = false; return toast(texto(x.error)); } telaParceiro(); } }, 'Quero ser parceiro')));
    } else {
      const link = CFG.pagina + '?p=' + P.codigo, msg = 'Uso o A8 Assessor para organizar a agenda, os gastos e a empresa pelo WhatsApp. Teste grátis por 7 dias: ' + link;
      poe(h('div', { class: 'card dest' }, h('p', { class: 'mu' }, 'Seu código'), h('div', { class: 'cod' }, P.codigo), h('p', { class: 'mu', style: 'margin-top:10px' }, 'Seu link'), h('div', { class: 'link' }, link),
        h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', { class: 'pri', onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado.'); } catch (e) { toast('Copie o link acima.'); } } }, 'Copiar o link'),
          h('a', { class: 'bt sec', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, 'Mandar no WhatsApp'))),
        h('div', { class: 'kpis' }, kpi(I.fechada || 0, 'indicações fechadas'), kpi((I.nova || 0) + (I.em_teste || 0), 'em andamento'), kpi(brl(S.disponivel), 'crédito disponível'), kpi(brl(S.a_liberar), 'a liberar'), kpi(brl(S.abatido), 'já abatido'), kpi(brl(S.sacado), 'sacado ou em saque')));
      const pode = R.saque_liberado && Number(S.disponivel) >= Number(R.saque_minimo);
      poe(h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Saque'),
        h('p', { class: 'mu' }, R.saque_liberado ? 'Saque a partir de ' + brl(R.saque_minimo) + ', pago por Pix até o dia ' + R.dia_pagamento + ' do mês seguinte ao pedido.' : 'O saque em dinheiro será liberado depois da validação fiscal. Até lá, o seu crédito segue valendo como desconto na mensalidade.'),
        pode ? h('button', { class: 'pri', onclick: async (ev) => { const bt = ev.currentTarget; bt.disabled = true; const x = await SB.rpc('assessor_parceiro_pedir_saque', { p_valor: Number(S.disponivel) }); if (x.error) { bt.disabled = false; return toast(texto(x.error)); } toast('Pedido de saque registrado.'); telaParceiro(); } }, 'Pedir saque de ' + brl(S.disponivel)) : null));
      if ((d.ultimos || []).length) poe(h('h3', null, 'Últimos lançamentos'), h('div', { class: 'card' }, d.ultimos.map((u) => h('div', { class: 'lin' },
        h('div', null, h('b', null, u.descricao), h('p', { class: 'mu' }, dataBR(u.quando) + (u.liberado ? '' : ' · a liberar'))), h('b', { class: Number(u.valor) > 0 ? 'ok' : '' }, brl(u.valor))))));
    }
    poe(h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Regras em resumo'), h('ul', null,
      h('li', null, 'Vale só indicação direta: uma pessoa indica outra. Não existe ganho sobre indicação de indicação.'),
      h('li', null, 'A pessoa indicada precisa ser cliente nova e não pode ser você mesmo.'),
      h('li', null, 'O crédito libera ' + R.carencia_dias + ' dias depois de cada pagamento confirmado. Se o pagamento for devolvido, o crédito é cancelado.'),
      h('li', null, 'O crédito abate primeiro a sua mensalidade. O saldo que sobrar fica guardado em seu nome.'),
      h('li', null, 'A A8 pode suspender quem usar o programa de forma enganosa ou enviar mensagens em massa sem permissão.'),
      h('li', null, 'Ao divulgar, diga que você é parceiro e ganha pela indicação.'))));
  }

  // ---------- Pessoas: grupos (família, amigos, trabalho) e aniversários ----------
  async function telaPessoas(filtro) {
    const c = st.cli, propria = c && (!st.dono || c.modo === 'hub');
    const r = propria ? await SB.from('assessor_contatos').select('id,nome,papel,grupos,aniversario_dia,aniversario_mes,aniversario_ano,avisar_aniversario').eq('cliente_id', c.id).eq('ativo', true).order('nome') : { data: [] };
    limpa();
    poe(h('h1', null, 'Pessoas e aniversários'));
    if (!propria || r.error) { poe(h('div', { class: 'card' }, h('p', { class: 'mu' }, 'Seus grupos e aniversários aparecem aqui assim que a sua área pessoal for liberada.'))); return; }
    const lista = r.data || [], grupos = [...new Set(lista.flatMap((x) => x.grupos || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const vis = filtro ? lista.filter((x) => (x.grupos || []).includes(filtro)) : lista, com = comAniv(vis), sem = vis.filter((x) => !x.aniversario_dia);
    const linha = (x) => h('div', { class: 'lin' },
      h('div', null, h('b', null, x.nome), h('p', { class: 'mu' }, [(x.grupos || []).join(' · '), (x.papel || '').slice(0, 60)].filter(Boolean).join(' · ') || 'Sem grupo'),
        x.p ? h('p', { class: x.p.dias <= 7 ? 'ok' : 'mu' }, dataAniv(x) + ' · ' + quandoAniv(x.p.dias) + (x.aniversario_ano && x.p.data.getFullYear() > x.aniversario_ano ? ' · faz ' + (x.p.data.getFullYear() - x.aniversario_ano) + ' anos' : '')) : null),
      h('button', { class: 'sec pq', onclick: () => formPessoa(x, filtro) }, x.aniversario_dia ? 'Editar' : 'Pôr aniversário'));
    poe(
      h('p', { class: 'mu' }, 'Monte seus grupos e guarde os aniversários. O Assessor te avisa na segunda, com os aniversários da semana, e de novo no dia. Ele nunca escreve para a pessoa: quem dá os parabéns é você.'),
      h('button', { class: 'pri', style: 'width:100%', onclick: () => formPessoa(null, filtro) }, 'Adicionar pessoa'),
      grupos.length ? h('div', { class: 'chips' }, h('button', { class: 'chip' + (!filtro ? ' on' : ''), onclick: () => telaPessoas() }, 'Todos'),
        grupos.map((g) => h('button', { class: 'chip' + (filtro === g ? ' on' : ''), onclick: () => telaPessoas(g) }, g))) : null,
      h('h3', null, 'Próximos aniversários'), h('div', { class: 'card' }, com.length ? com.map(linha) : h('p', { class: 'mu' }, 'Nenhum aniversário guardado ainda.')),
      sem.length ? h('h3', null, 'Sem aniversário guardado') : null, sem.length ? h('div', { class: 'card' }, sem.map(linha)) : null);
  }

  function formPessoa(x, filtro) {
    limpa(); window.scrollTo(0, 0);
    const GR = ['Família', 'Amigos', 'Trabalho', 'Clientes'], atual = new Set(x ? x.grupos || [] : filtro ? [filtro] : []);
    const nome = h('input', { type: 'text', value: x ? x.nome : '', maxlength: 120, placeholder: 'Nome da pessoa' });
    const caixas = [...GR, ...[...atual].filter((g) => !GR.includes(g))].map((g) => { const cb = h('input', { type: 'checkbox', checked: atual.has(g) }); cb.dataset.g = g; return h('label', { class: 'chk' }, cb, g); });
    const novo = h('input', { type: 'text', maxlength: 30, placeholder: 'Outro grupo (opcional)' });
    const dia = h('input', { type: 'number', min: 1, max: 31, inputmode: 'numeric', placeholder: 'Dia', value: x && x.aniversario_dia ? x.aniversario_dia : null });
    const mes = h('select', null, h('option', { value: '' }, 'Mês'), MESES.map((m, i) => h('option', { value: i + 1, selected: !!x && x.aniversario_mes === i + 1 }, m)));
    const ano = h('input', { type: 'number', min: 1900, max: new Date().getFullYear(), inputmode: 'numeric', placeholder: 'Ano (opcional)', value: x && x.aniversario_ano ? x.aniversario_ano : null });
    const papel = h('input', { type: 'text', maxlength: 200, placeholder: 'Ex.: mãe, sócio, amigo da faculdade', value: x && x.papel ? x.papel : null });
    const avisar = h('input', { type: 'checkbox', checked: !x || x.avisar_aniversario !== false });
    const gravar = async (bt, linha, msg) => {
      bt.disabled = true;
      const r = x ? await SB.from('assessor_contatos').update(linha).eq('id', x.id) : await SB.from('assessor_contatos').insert(Object.assign({ cliente_id: st.cli.id }, linha));
      bt.disabled = false;
      if (r.error) return toast(texto(r.error));
      toast(msg); telaPessoas(filtro);
    };
    const salvar = (bt) => {
      const n = nome.value.trim().replace(/\s+/g, ' ');
      if (n.length < 2) return toast('Digite o nome da pessoa.');
      const gs = caixas.map((l) => l.querySelector('input')).filter((cb) => cb.checked).map((cb) => cb.dataset.g), ng = novo.value.trim().slice(0, 30);
      if (ng && !gs.includes(ng)) gs.push(ng);
      if (gs.length > 6) return toast('No máximo 6 grupos por pessoa.');
      let aniv = { aniversario_dia: null, aniversario_mes: null, aniversario_ano: null };
      if (dia.value || mes.value || ano.value) {
        const d = Number(dia.value), m = Number(mes.value), a = ano.value ? Number(ano.value) : null, max = m === 2 ? 29 : [4, 6, 9, 11].includes(m) ? 30 : 31;
        if (!Number.isInteger(d) || !Number.isInteger(m) || m < 1 || m > 12 || d < 1 || d > max) return toast('Confira o dia e o mês do aniversário.');
        if (a !== null && (!Number.isInteger(a) || a < 1900 || a > new Date().getFullYear())) return toast('Confira o ano.');
        aniv = { aniversario_dia: d, aniversario_mes: m, aniversario_ano: a };
      }
      gravar(bt, Object.assign({ nome: n, grupos: gs, papel: papel.value.trim() || null, avisar_aniversario: avisar.checked, atualizado_em: new Date().toISOString() }, aniv), x ? 'Salvo.' : 'Pessoa adicionada.');
    };
    poe(h('h1', null, x ? 'Editar pessoa' : 'Adicionar pessoa'),
      h('div', { class: 'card' }, campo('Nome', nome), h('label', null, 'Grupos'), h('div', { class: 'chips' }, caixas), novo,
        h('label', null, 'Aniversário'), h('div', { class: 'g3' }, dia, mes, ano), campo('Quem é (opcional)', papel),
        h('label', { class: 'chk', style: 'margin-top:12px' }, avisar, 'Me avisar do aniversário (na segunda e no dia)'),
        h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'pri', onclick: (ev) => salvar(ev.currentTarget) }, 'Salvar'), h('button', { class: 'sec', onclick: () => telaPessoas(filtro) }, 'Voltar'))),
      x ? h('button', { class: 'lk', onclick: (ev) => gravar(ev.currentTarget, { ativo: false, atualizado_em: new Date().toISOString() }, 'Pessoa tirada da lista.') }, 'Tirar esta pessoa da lista') : null);
  }

  // ---------- Meu cadastro (fica em Ajustes) ----------
  function cartaoCadastro() {
    const p = st.cad;
    if (!p) return h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Meu cadastro'),
      h('p', { class: 'mu' }, st.cadLiberado ? 'Seu cadastro aparece aqui quando o seu e-mail for ligado ao seu A8 Assessor.' : 'Seu cadastro aparece aqui assim que for liberado.'));
    const nome = h('input', { type: 'text', value: p.nome, maxlength: 120, autocomplete: 'name' });
    const nasc = h('input', { type: 'date', value: p.data_nascimento, max: new Date().toISOString().slice(0, 10) });
    const ep = h('input', { type: 'email', value: p.email_pessoal, inputmode: 'email', autocomplete: 'email' });
    const semEmp = h('input', { type: 'checkbox', checked: !!p.sem_empresa });
    const fant = h('input', { type: 'text', value: p.nome_fantasia, maxlength: 120, autocomplete: 'organization' });
    const cnpj = h('input', { type: 'text', value: p.cnpj ? mascaraCnpj(p.cnpj) : null, maxlength: 18, placeholder: '00.000.000/0000-00', autocomplete: 'off' });
    const ec = h('input', { type: 'email', value: p.email_corporativo, inputmode: 'email', placeholder: 'Se não tiver, pode repetir o pessoal' });
    const cpf = h('input', { type: 'text', inputmode: 'numeric', maxlength: 14, placeholder: p.tem_cpf ? p.cpf_mascarado + ' (já guardado)' : '000.000.000-00', autocomplete: 'off' });
    const parab = h('input', { type: 'checkbox', checked: p.parabens !== false });
    const empresa = h('div', { hidden: !!p.sem_empresa }, campo('Nome fantasia da empresa', fant), campo('CNPJ', cnpj), campo('E-mail da empresa', ec));
    semEmp.onchange = () => { empresa.hidden = semEmp.checked; };
    const foto = h('div', { class: 'av' }, (p.nome || st.user.email || '?').trim().charAt(0).toUpperCase());
    if (p.foto_path) SB.storage.from('assessor-perfis').createSignedUrl(p.foto_path, 3600).then((r) => { if (r.data && r.data.signedUrl) { foto.textContent = ''; foto.append(h('img', { src: r.data.signedUrl, alt: 'Foto do perfil' })); } }).catch(() => {});
    const enviar = async (d, ok) => {
      const r = await SB.rpc('assessor_salvar_perfil', { p: d });
      if (r.error) { toast(texto(r.error)); return false; }
      st.cad = r.data; const ruim = (r.data.invalidos || [])[0];
      toast(ruim ? ruim.motivo : ok); if (!ruim) telaAjustes();
      return !ruim;
    };
    const arq = h('input', { type: 'file', accept: 'image/*', hidden: true });
    arq.onchange = async () => {
      const f = arq.files && arq.files[0]; if (!f) return;
      try {
        const blob = await reduzirFoto(f), caminho = st.user.id + '/perfil.jpg';
        const up = await SB.storage.from('assessor-perfis').upload(caminho, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '60' });
        if (up.error) return toast(texto(up.error));
        await enviar({ foto_path: caminho }, 'Foto atualizada.');
      } catch (e) { toast('Não consegui usar esta foto. Tente outra.'); }
    };
    const salvar = async (bt) => {
      const d = {}, muda = (k, novo, antigo) => { if ((novo || '') !== (antigo || '')) d[k] = novo; };
      muda('nome', nome.value.trim(), p.nome); muda('data_nascimento', nasc.value, p.data_nascimento); muda('email_pessoal', ep.value.trim(), p.email_pessoal);
      if (semEmp.checked !== !!p.sem_empresa) d.sem_empresa = semEmp.checked;
      if (!semEmp.checked) { muda('nome_fantasia', fant.value.trim(), p.nome_fantasia); muda('cnpj', cnpj.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase(), p.cnpj); muda('email_corporativo', ec.value.trim(), p.email_corporativo); }
      if (cpf.value.trim()) d.cpf = cpf.value;
      if (parab.checked !== (p.parabens !== false)) d.parabens = parab.checked;
      if (!Object.keys(d).length) return toast('Nada novo para salvar.');
      bt.disabled = true; await enviar(d, 'Cadastro salvo.'); bt.disabled = false;
    };
    return h('div', { class: 'card' },
      h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, 'Meu cadastro'), h('span', { class: 'pill' + (p.preenchidos >= p.total ? ' ok' : ''), style: 'flex:0' }, p.preenchidos + ' de ' + p.total)),
      h('div', { class: 'row', style: 'margin-top:12px' }, foto, h('div', null, h('button', { class: 'sec', onclick: () => arq.click() }, p.foto_path ? 'Trocar a foto' : 'Colocar foto'), arq)),
      campo('Nome', nome), campo('Data de nascimento', nasc), campo('E-mail pessoal', ep),
      h('label', { class: 'chk', style: 'margin-top:12px' }, semEmp, 'Não tenho empresa'), empresa,
      campo('CPF', cpf), h('p', { class: 'mu' }, 'O CPF fica guardado em cofre e só é usado para cobrança e contrato. Aqui aparecem só os 2 últimos números.'),
      p.tem_cpf ? h('button', { class: 'lk', onclick: () => enviar({ cpf: '' }, 'CPF apagado.') }, 'Apagar o meu CPF') : null,
      h('label', { class: 'chk', style: 'margin-top:8px' }, parab, 'Quero receber os parabéns do Assessor no meu aniversário'),
      h('button', { class: 'pri', style: 'width:100%;margin-top:14px', onclick: (ev) => salvar(ev.currentTarget) }, 'Salvar o cadastro'));
  }

  // ---------- Ajustes ----------
  async function telaAjustes() {
    limpa();
    const s1 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8 }), s2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8 });
    poe(h('h1', null, 'Ajustes'), cartaoCadastro(),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Sua conta'), h('p', null, st.user.email || ''), st.cli ? h('p', { class: 'mu' }, st.cli.nome + ' · ' + nomePlano(st.cli.plano)) : null),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Alterar a senha'), campo('Nova senha (8 ou mais caracteres)', s1), campo('Repita a nova senha', s2),
        h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => { if (await trocarSenha(s1.value, s2.value)) { s1.value = ''; s2.value = ''; } } }, 'Salvar a nova senha')),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Instalar no celular'),
        h('p', null, h('b', null, 'Android (Chrome): '), 'toque nos 3 pontinhos lá em cima e em "Adicionar à tela inicial" ou "Instalar app".'),
        h('p', null, h('b', null, 'iPhone (Safari): '), 'toque no botão Compartilhar (quadrado com a seta para cima) e em "Adicionar à Tela de Início".')),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Seus dados'), h('p', { class: 'mu' }, 'Seus dados são só seus. Você pode pedir uma cópia ou a exclusão a qualquer momento.'),
        h('div', { class: 'row' }, h('a', { class: 'bt sec', href: CFG.privacidade, target: '_blank', rel: 'noopener' }, 'Privacidade'), h('a', { class: 'bt sec', href: CFG.termos, target: '_blank', rel: 'noopener' }, 'Termos de uso')),
        h('a', { class: 'bt lk', href: zap('Quero pedir uma cópia ou a exclusão dos meus dados do A8 Assessor.'), target: '_blank', rel: 'noopener' }, 'Pedir cópia ou exclusão dos meus dados')),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'Sessão'), h('div', { class: 'row' },
        h('button', { class: 'sec', onclick: async () => { await SB.auth.signOut(); location.reload(); } }, 'Sair deste aparelho'),
        h('button', { class: 'sec', onclick: async () => { await SB.auth.signOut({ scope: 'global' }); location.reload(); } }, 'Sair de todos os aparelhos'))),
      h('p', { class: 'mu', style: 'text-align:center' }, CFG.produto + ' · versão ' + CFG.versao + ' · feito pela A8 Company'));
  }

  // ---------- Clientes (só o dono): só plano, situação e quem já completou o cadastro. Nunca o conteúdo. ----------
  async function telaClientes() {
    let fones = await SB.from('assessor_telefones').select('telefone,nome_pessoa,ativo,email,cliente_id').order('nome_pessoa');
    if (fones.error) fones = await SB.from('assessor_telefones').select('telefone,nome_pessoa,ativo,cliente_id').order('nome_pessoa');
    const [acessos, cads] = await Promise.all([SB.from('assessor_acessos').select('id,nome,papel,telefone,email,ativo,dono_cliente_id').order('nome'), SB.rpc('assessor_cadastros_resumo')]);
    limpa();
    poe(h('h1', null, 'Clientes'), h('p', { class: 'mu' }, 'Aqui você libera o app para cada pessoa, pelo e-mail dela. O conteúdo de cada cliente não aparece.'));
    const final = (t) => 'final ' + String(t || '').replace(/\D/g, '').slice(-4);
    const liberar = async (fn, args, em) => {
      if (!em.includes('@')) return toast('Digite o e-mail.');
      const x = await SB.rpc(fn, args);
      if (falta(x)) return toast('Esta liberação ainda não está ativa no banco.');
      if (x.error) return toast(texto(x.error));
      toast(x.data === 'vinculado' ? 'Acesso liberado para ' + em + '.' : 'Pronto: ' + em + ' já pode fazer o Primeiro acesso.'); telaClientes();
    };
    const campoEmail = (valor, rotulo, acao) => { const em = h('input', { type: 'email', placeholder: 'e-mail da pessoa', inputmode: 'email', value: valor });
      return h('div', { class: 'row', style: 'margin-top:8px' }, em, h('button', { class: 'sec', style: 'flex:0', onclick: () => acao(em.value.trim().toLowerCase()) }, rotulo)); };
    st.clientes.forEach((c) => {
      const meus = (fones.data || []).filter((f) => f.cliente_id === c.id);
      poe(h('div', { class: 'card' }, h('div', { class: 'row' }, h('b', null, c.nome), h('span', { class: 'pill ok', style: 'flex:0' }, nomePlano(c.plano))),
        c.modo === 'hub' ? h('p', { class: 'mu' }, 'Esta é a sua conta. O acesso das outras pessoas é por pessoa (lista abaixo).')
          : meus.length ? meus.map((f) => h('div', { style: 'margin-top:10px' }, h('p', { class: 'mu' }, (f.nome_pessoa || 'Sem nome') + ' · ' + final(f.telefone) + (f.ativo ? '' : ' · aguardando ativação')),
              campoEmail(f.email, f.email ? 'Trocar o e-mail' : 'Liberar o app', (em) => liberar('assessor_telefone_email', { p_telefone: f.telefone, p_email: em }, em))))
          : campoEmail(null, 'Liberar o app', (em) => liberar('assessor_liberar_email', { p_cliente: c.id, p_email: em }, em))));
    });
    const lista = acessos.error ? [] : acessos.data || [];
    poe(h('h3', null, 'Pessoas com acesso à sua conta'));
    if (!lista.length) poe(h('div', { class: 'card' }, h('p', { class: 'mu' }, 'A lista de pessoas com acesso aparece aqui depois da liberação no banco.')));
    lista.forEach((a) => poe(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('div', null, h('b', null, a.nome || 'Sem nome'), h('p', { class: 'mu' }, (a.papel || '') + ' · ' + final(a.telefone))), h('span', { class: 'pill' + (a.ativo ? ' ok' : ''), style: 'flex:0' }, a.ativo ? 'ativo' : 'parado')),
      campoEmail(a.email, a.email ? 'Trocar o e-mail' : 'Liberar o app', (em) => liberar('assessor_acesso_email', { p_acesso: a.id, p_email: em }, em)))));
    if (!cads.error && Array.isArray(cads.data) && cads.data.length) poe(h('h3', null, 'Cadastros'), h('div', { class: 'card' }, cads.data.map((x) => h('div', { class: 'lin' },
      h('div', null, h('b', null, x.nome || 'Sem nome'), h('p', { class: 'mu' }, (x.faltam || []).filter((k) => k !== 'nome').length ? 'Falta: ' + x.faltam.filter((k) => k !== 'nome').map((k) => CAMPO[k] || k).join(', ') : 'Cadastro completo')),
      h('span', { class: 'pill' + (x.preenchidos >= x.total ? ' ok' : '') }, x.preenchidos + ' de ' + x.total)))));
  }

  // ---------- demonstração (dados de exemplo, nada vai ao banco) ----------
  function clienteDemo() {
    const agora = new Date(), dm = (n) => { const d = new Date(agora.getTime() + n * 86400000); return { aniversario_dia: d.getDate(), aniversario_mes: d.getMonth() + 1 }; };
    const nada = { data: null, error: { message: 'Na demonstração nada é gravado.' } };
    const dados = {
      assessor_contatos: [
        Object.assign({ id: 1, nome: 'Dona Helena', papel: 'Mãe', grupos: ['Família'], aniversario_ano: 1961, avisar_aniversario: true }, dm(2)),
        Object.assign({ id: 2, nome: 'Bia Exemplo', papel: 'Amiga da faculdade', grupos: ['Amigos'], aniversario_ano: null, avisar_aniversario: true }, dm(0)),
        Object.assign({ id: 3, nome: 'Rafael Exemplo', papel: 'Sócio na loja', grupos: ['Trabalho', 'Amigos'], aniversario_ano: 1988, avisar_aniversario: true }, dm(19)),
        { id: 4, nome: 'Carlos Exemplo', papel: 'Contador', grupos: ['Trabalho'], aniversario_dia: null, aniversario_mes: null, aniversario_ano: null, avisar_aniversario: true }],
      'rpc:assessor_meu_perfil': { id: 'demo', nome: 'Marina Exemplo', data_nascimento: '1990-03-05', email_pessoal: 'marina@exemplo.com.br', email_corporativo: null, nome_fantasia: 'Loja da Marina',
        cnpj: null, sem_empresa: false, foto_path: null, parabens: true, telefone_final: '0001', cliente_id: 'demo', tem_cpf: false, cpf_mascarado: null, faltam: ['cnpj', 'email_corporativo', 'foto', 'cpf'], total: 7, preenchidos: 3 },
      perfis: [{ nome: 'Marina Exemplo', papel: null }],
      assessor_clientes: [{ id: 'demo', nome: 'Marina Exemplo', apelido: 'Marina', plano: 'assessor-profissional', modo: 'basico', ativo: true, limite_mensagens_dia: 80 }],
      assessor_telefones: [{ telefone: '5516999990001', nome_pessoa: 'Marina', ativo: true }, { telefone: '5516999990002', nome_pessoa: 'Financeiro da loja', ativo: false }],
      assessor_itens: [{ tipo: 'compromisso', titulo: 'Reunião com o contador', quando: new Date(agora.getTime() + 3600000).toISOString(), status: 'aberto' }, { tipo: 'lembrete', titulo: 'Pagar o boleto do aluguel', quando: new Date(agora.getTime() + 7200000).toISOString(), status: 'aberto' }],
      a8_assinaturas: [{ status: 'ativa', valor_mensal: 79.9, inicio: '2026-11-03' }],
      'rpc:assessor_parceiro_resumo': { regras: { percentual: 25, modo: 'recorrente', carencia_dias: 7, saque_minimo: 50, dia_pagamento: 10, versao: 'v1', saque_liberado: false }, parceiro: { codigo: 'DEMO2026' },
        indicacoes: { nova: 1, em_teste: 2, fechada: 5, cancelada: 0 }, saldo: { a_liberar: 19.98, disponivel: 37.4, abatido: 79.9, sacado: 0 },
        ultimos: [{ quando: agora.toISOString(), tipo: 'comissao', valor: 19.98, descricao: 'Indicação paga: 25% de R$ 79,90', liberado: false }, { quando: agora.toISOString(), tipo: 'abatimento', valor: -79.9, descricao: 'Desconto na mensalidade', liberado: true }] }
    };
    const consulta = (linhas) => { const res = { data: linhas, error: null, count: 12 }, q = {};
      ['select', 'eq', 'gte', 'lt', 'order', 'limit', 'not'].forEach((m) => { q[m] = () => q; });
      q.insert = () => consultaGrava(); q.update = () => consultaGrava();
      q.maybeSingle = () => Promise.resolve({ data: linhas[0] || null, error: null }); q.then = (ok, ko) => Promise.resolve(res).then(ok, ko); return q; };
    const consultaGrava = () => { const q = { eq: () => q, then: (ok, ko) => Promise.resolve(nada).then(ok, ko) }; return q; };
    const semFuncao = { data: null, error: { code: 'PGRST202', message: 'demonstração' } };
    return { from: (t) => consulta(dados[t] || []),
      rpc: (f) => Promise.resolve(dados['rpc:' + f] ? { data: dados['rpc:' + f], error: null } : f === 'assessor_salvar_perfil' ? nada : semFuncao),
      storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null }), upload: () => Promise.resolve(nada) }) },
      auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'demo', email: 'marina@exemplo.com.br' } } } }), onAuthStateChange: () => ({}),
        signOut: () => Promise.resolve({}), updateUser: () => Promise.resolve({ error: { message: 'Na demonstração a senha não muda.' } }) } };
  }

  SB.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY' && !st.senhaOk) telaNovaSenha(); else if (ev === 'SIGNED_OUT' && st.user) location.reload(); });
  iniciar().catch((e) => { limpa(); poe(h('div', { class: 'card' }, h('p', { class: 'er' }, 'Não foi possível abrir o app agora.'), h('p', { class: 'mu' }, texto(e)))); });
})();
