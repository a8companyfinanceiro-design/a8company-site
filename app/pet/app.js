/* A8 Pet — banho e tosa (piloto Petizzo). Usa as funções pet_* do banco A8; as regras de acesso ficam no banco
   (uma loja nunca vê a outra; tutor só cadastra com aceite LGPD). Texto sempre por textContent. */
(function () {
  'use strict';
  const SB = supabase.createClient('https://koxormltidkmdwxgqbsm.supabase.co', 'sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe');
  const TZ = 'America/Sao_Paulo';
  const PAPEL = { dono: 'Dono', gerente: 'Gerente', atendente: 'Atendente', banhista: 'Banhista', tosador: 'Tosador' };
  const FLUXO = ['agendado', 'confirmado', 'chegou', 'banho', 'secagem', 'tosa', 'pronto', 'entregue'];
  const STATUS = { agendado: 'Agendado', confirmado: 'Confirmado', chegou: 'Chegou', banho: 'No banho', secagem: 'Secagem', tosa: 'Tosa', pronto: 'Pronto p/ buscar', entregue: 'Entregue', falta: 'Faltou', cancelado: 'Cancelado' };
  const PORTE = { P: 'Pequeno', M: 'Médio', G: 'Grande', GG: 'Gigante' };
  const st = { user: null, acesso: null, loja: null, dia: null };
  const $app = document.getElementById('app'), $tabs = document.getElementById('tabs'), $sair = document.getElementById('sair');

  function h(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return e;
  }
  const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const hojeISO = (soma = 0) => new Date(Date.now() + soma * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
  const so = (s) => String(s || '').replace(/\D/g, '');
  function toast(msg) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3600); }
  function erro(e) {
    const m = String((e && (e.message || e.error_description)) || e || 'Erro');
    if (m.includes('EMAIL_NAO_LIBERADO')) return toast('Este e-mail ainda não foi convidado. Peça o convite ao pet shop.');
    toast(m.replace(/^.*?ERROR:\s*/, ''));
  }
  async function rpc(nome, args) { const r = await SB.rpc(nome, args); if (r.error) { erro(r.error); throw r.error; } return r.data; }
  const campo = (rot, el) => h('div', null, h('label', null, rot), el);
  const limpa = () => { $app.textContent = ''; };
  const gestor = () => st.loja && ['dono', 'gerente'].includes(st.loja.papel);
  const atende = () => st.loja && ['dono', 'gerente', 'atendente'].includes(st.loja.papel);
  // horário local (São Paulo, UTC-3 sem horário de verão) → ISO
  const isoLocal = (dia, hhmm) => dia + 'T' + hhmm + ':00-03:00';

  async function iniciar() {
    const { data: d } = await SB.auth.getSession();
    st.user = d.session ? d.session.user : null; $sair.hidden = !st.user;
    if (!st.user) return telaLogin();
    st.acesso = await rpc('pet_meu_acesso', {});
    const salvo = (() => { try { return localStorage.getItem('a8pet.loja'); } catch (e) { return null; } })();
    const l = st.acesso.lojas.find((x) => x.id === salvo) || (st.acesso.lojas.length === 1 && !st.acesso.admin ? st.acesso.lojas[0] : null);
    if (l) return abrirLoja(l);
    telaLojas();
  }
  $sair.onclick = async () => { await SB.auth.signOut(); try { localStorage.removeItem('a8pet.loja'); } catch (e) {} location.reload(); };

  function telaLogin() {
    limpa(); $tabs.hidden = true;
    const em = h('input', { type: 'email', autocomplete: 'email', placeholder: 'seu@email.com' });
    const se = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'mínimo 8 caracteres' });
    $app.append(h('h2', null, 'Entrar no A8 Pet'), h('p', { class: 'mu' }, 'Agenda de banho e tosa, tutores e pets do seu pet shop.'),
      h('div', { class: 'card' }, campo('E-mail', em), campo('Senha', se),
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('button', { class: 'pri', onclick: async () => { const r = await SB.auth.signInWithPassword({ email: em.value.trim(), password: se.value }); if (r.error) return erro(r.error.message.includes('Invalid') ? 'E-mail ou senha incorretos.' : r.error); iniciar(); } }, 'Entrar'),
          h('button', { class: 'sec', onclick: async () => {
            if (se.value.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.');
            const r = await SB.auth.signUp({ email: em.value.trim(), password: se.value, options: { emailRedirectTo: location.href } });
            if (r.error) return erro(r.error); toast(r.data.session ? 'Conta criada.' : 'Confira seu e-mail para confirmar a conta.'); if (r.data.session) iniciar();
          } }, 'Primeiro acesso')),
        h('p', { class: 'mu' }, 'Primeiro acesso: use o e-mail em que recebeu o convite.')));
  }

  function telaLojas() {
    limpa(); $tabs.hidden = true;
    $app.append(h('h2', null, 'Seus pet shops'));
    if (!st.acesso.lojas.length) $app.append(h('p', { class: 'mu' }, 'Você ainda não está em nenhum pet shop. Peça o convite ao dono.'));
    st.acesso.lojas.forEach((l) => $app.append(h('div', { class: 'card', style: 'cursor:pointer', onclick: () => abrirLoja(l) }, h('b', null, l.nome), ' ', h('span', { class: 'pill' }, PAPEL[l.papel] || l.papel), h('div', { class: 'mu' }, l.cidade || ''))));
    if (st.acesso.admin) {
      const nome = h('input', { placeholder: 'Ex.: Petizzo' }), cidade = h('input', { placeholder: 'Araraquara' }), email = h('input', { type: 'email', placeholder: 'email do dono' });
      $app.append(h('div', { class: 'card' }, h('h3', null, 'A8 · Abrir pet shop para um cliente'),
        h('p', { class: 'mu' }, 'Cria a loja já com banho e banho e tosa por porte (o dono ajusta os preços) e deixa o convite do dono.'),
        campo('Nome', nome), campo('Cidade', cidade), campo('E-mail do dono', email),
        h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => { const j = await rpc('pet_a8_abrir_loja', { p_nome: nome.value, p_cidade: cidade.value, p_email_dono: email.value }); toast('Loja criada: ' + j.situacao); iniciar(); } }, 'Abrir pet shop')));
    }
  }

  function abrirLoja(l) {
    st.loja = l; st.dia = hojeISO(); try { localStorage.setItem('a8pet.loja', l.id); } catch (e) {}
    document.title = l.nome + ' · A8 Pet';
    const abas = [['agenda', 'Agenda'], ['tutores', 'Tutores e pets']].concat(gestor() ? [['servicos', 'Serviços'], ['equipe', 'Equipe']] : []);
    if (st.acesso.lojas.length > 1 || st.acesso.admin) abas.push(['trocar', 'Trocar']);
    $tabs.textContent = ''; $tabs.hidden = false;
    abas.forEach(([k, t]) => $tabs.append(h('button', { 'data-k': k, onclick: () => (k === 'trocar' ? telaLojas() : ir(k)) }, t)));
    ir('agenda');
  }
  function ir(k) { [...$tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.k === k)); limpa(); ({ agenda: telaAgenda, tutores: telaTutores, servicos: telaServicos, equipe: telaEquipe })[k](); }

  // ---------- agenda do dia ----------
  async function telaAgenda() {
    const dia = h('input', { type: 'date', value: st.dia, onchange: () => { st.dia = dia.value; ir('agenda'); } });
    const ags = await rpc('pet_agenda', { p_loja: st.loja.id, p_dia: st.dia });
    const fat = ags.filter((a) => a.status === 'entregue').reduce((s, a) => s + Number(a.valor || 0), 0);
    $app.append(h('h2', null, 'Agenda de banho e tosa'), campo('Dia', dia),
      h('p', { class: 'mu' }, ags.length + ' pets · entregues ' + ags.filter((a) => a.status === 'entregue').length + ' · ' + brl(fat)));
    if (atende()) $app.append(h('button', { class: 'pri', onclick: () => telaAgendar() }, '+ Marcar banho'));
    if (!ags.length) $app.append(h('div', { class: 'card mu' }, 'Nenhum pet marcado neste dia.'));
    ags.forEach((a) => {
      const i = FLUXO.indexOf(a.status), prox = i >= 0 && i < FLUXO.length - 1 ? FLUXO[i + 1] : null;
      $app.append(h('div', { class: 'card' },
        h('div', { class: 'row' }, h('b', null, hora(a.inicio) + ' · ' + a.pet), h('span', { class: 'pill' + (a.status === 'pronto' ? ' ok' : ''), style: 'flex:0;white-space:nowrap' }, STATUS[a.status] || a.status)),
        h('div', { class: 'mu' }, [a.servico, PORTE[a.porte], 'Tutor: ' + a.tutor, brl(a.valor)].filter(Boolean).join(' · ')),
        a.restricoes ? h('div', { style: 'color:#ffb35c;font-size:13px' }, '⚠ ' + a.restricoes) : null,
        a.obs ? h('div', { class: 'mu' }, 'Obs.: ' + a.obs) : null,
        h('div', { class: 'row', style: 'margin-top:8px' },
          prox ? h('button', { class: 'pri', onclick: async () => { await rpc('pet_status', { p_ag: a.id, p_status: prox }); ir('agenda'); } }, '→ ' + STATUS[prox]) : null,
          a.status === 'pronto' && a.telefone ? h('a', { class: 'pill ok', style: 'flex:0;padding:8px 12px;text-decoration:none', target: '_blank', rel: 'noopener',
            href: 'https://wa.me/55' + so(a.telefone).replace(/^55/, '') + '?text=' + encodeURIComponent('Oi! O ' + a.pet + ' já está prontinho para buscar 🐾') }, 'Avisar tutor') : null,
          ['agendado', 'confirmado'].includes(a.status) ? h('button', { class: 'dan', style: 'flex:0', onclick: async () => { await rpc('pet_status', { p_ag: a.id, p_status: 'falta' }); ir('agenda'); } }, 'Faltou') : null)));
    });
  }

  async function telaAgendar() {
    limpa();
    const [tutores, servs] = await Promise.all([rpc('pet_tutores', { p_loja: st.loja.id, p_busca: null }), rpc('pet_servicos', { p_loja: st.loja.id })]);
    const pets = tutores.flatMap((t) => t.pets.map((p) => ({ ...p, tutor: t.nome })));
    if (!pets.length) { $app.append(h('p', { class: 'mu' }, 'Cadastre o tutor e o pet primeiro.'), h('button', { class: 'pri', onclick: () => ir('tutores') }, 'Ir para tutores')); return; }
    const pet = h('select', null, pets.map((p) => h('option', { value: p.id }, p.nome + ' (' + (PORTE[p.porte] || '-') + ') · ' + p.tutor)));
    const serv = h('select');
    const filtra = () => { const p = pets.find((x) => x.id === pet.value); serv.textContent = ''; servs.filter((s) => s.ativo && (!p || s.porte === p.porte)).forEach((s) => serv.append(h('option', { value: s.id }, s.nome + ' · ' + s.duracao_min + ' min · ' + brl(s.preco)))); if (!serv.options.length) serv.append(h('option', { value: '' }, 'Sem serviço para este porte')); };
    pet.onchange = filtra; filtra();
    const dia = h('input', { type: 'date', value: st.dia }), hr = h('input', { type: 'time', value: '09:00', step: '900' }), obs = h('input', { placeholder: 'Ex.: chegou com nó no pelo' });
    $app.append(h('button', { class: 'sec', onclick: () => ir('agenda') }, '← Agenda'), h('h2', null, 'Marcar banho'),
      h('div', { class: 'card' }, campo('Pet', pet), campo('Serviço (filtrado pelo porte)', serv), h('div', { class: 'row' }, campo('Dia', dia), campo('Hora', hr)), campo('Observação', obs),
        h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
          if (!serv.value) return toast('Cadastre um serviço para esse porte.');
          await rpc('pet_agendar', { p_loja: st.loja.id, p_pet: pet.value, p_servico: serv.value, p_inicio: isoLocal(dia.value, hr.value), p_obs: obs.value });
          st.dia = dia.value; toast('Marcado.'); ir('agenda');
        } }, 'Marcar')));
  }

  // ---------- tutores e pets ----------
  async function telaTutores(busca) {
    const b = h('input', { placeholder: 'Buscar por nome ou telefone', value: busca || '' });
    b.onkeydown = (e) => { if (e.key === 'Enter') { limpa(); telaTutores(b.value); } };
    const tutores = await rpc('pet_tutores', { p_loja: st.loja.id, p_busca: busca || null });
    $app.append(h('h2', null, 'Tutores e pets'), b);
    if (atende()) $app.append(novoTutor());
    tutores.forEach((t) => $app.append(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('b', null, t.nome), h('span', { class: 'mu', style: 'flex:0;white-space:nowrap' }, t.telefone || '')),
      t.pets.length ? t.pets.map((p) => h('div', { class: 'mu' }, '🐾 ' + p.nome + ' · ' + [p.raca, PORTE[p.porte], p.pelagem].filter(Boolean).join(' · ') + (p.restricoes ? ' · ⚠ ' + p.restricoes : ''))) : h('div', { class: 'mu' }, 'Sem pet cadastrado'),
      atende() ? novoPet(t) : null)));
  }
  function novoTutor() {
    const nome = h('input', { placeholder: 'Nome do tutor' }), tel = h('input', { inputmode: 'tel', placeholder: '16 99999-9999' });
    const lgpd = h('input', { type: 'checkbox', style: 'width:auto' }), foto = h('input', { type: 'checkbox', style: 'width:auto' });
    return h('details', { class: 'card' }, h('summary', { style: 'cursor:pointer;font-weight:600' }, '+ Novo tutor'),
      campo('Nome', nome), campo('WhatsApp', tel),
      h('label', { style: 'display:flex;gap:8px;color:var(--tx)' }, lgpd, 'O tutor autorizou guardar os dados dele e do pet para o atendimento (LGPD).'),
      h('label', { style: 'display:flex;gap:8px;color:var(--tx)' }, foto, 'Autorizou usar foto do pet nas redes (opcional).'),
      h('button', { class: 'pri', style: 'margin-top:10px', onclick: async () => {
        if (!lgpd.checked) return toast('Sem o aceite do tutor não dá para cadastrar.');
        await rpc('pet_tutor_salvar', { p_loja: st.loja.id, p_nome: nome.value, p_telefone: so(tel.value), p_aceite_lgpd: true, p_aceite_foto: foto.checked });
        toast('Tutor cadastrado.'); ir('tutores');
      } }, 'Salvar tutor'));
  }
  function novoPet(t) {
    const nome = h('input', { placeholder: 'Nome do pet' }), raca = h('input', { placeholder: 'Raça' }), rest = h('input', { placeholder: 'Alergia, agressivo, idoso…' });
    const esp = h('select', null, h('option', { value: 'cao' }, 'Cão'), h('option', { value: 'gato' }, 'Gato'), h('option', { value: 'outro' }, 'Outro'));
    const porte = h('select', null, Object.entries(PORTE).map(([k, v]) => h('option', { value: k }, v)));
    const pel = h('select', null, h('option', { value: 'curta' }, 'Pelo curto'), h('option', { value: 'media' }, 'Médio'), h('option', { value: 'longa' }, 'Longo'), h('option', { value: 'dupla' }, 'Duplo'));
    return h('details', null, h('summary', { style: 'cursor:pointer;margin-top:8px;color:var(--a8-primaria)' }, '+ Pet'),
      campo('Nome', nome), h('div', { class: 'row' }, campo('Espécie', esp), campo('Porte', porte), campo('Pelagem', pel)), campo('Raça', raca), campo('Cuidados', rest),
      h('button', { class: 'sec', style: 'margin-top:10px', onclick: async () => { await rpc('pet_pet_salvar', { p_tutor: t.id, p_nome: nome.value, p_especie: esp.value, p_raca: raca.value, p_porte: porte.value, p_pelagem: pel.value, p_restricoes: rest.value }); toast('Pet cadastrado.'); ir('tutores'); } }, 'Salvar pet'));
  }

  // ---------- serviços ----------
  async function telaServicos() {
    const servs = await rpc('pet_servicos', { p_loja: st.loja.id });
    $app.append(h('h2', null, 'Serviços e preços'), h('p', { class: 'mu' }, 'Um preço por porte. O agendamento já puxa o serviço do porte do pet.'));
    const linha = (s) => {
      const nome = h('input', { value: s ? s.nome : '', placeholder: 'Banho' }), porte = h('select', null, Object.entries(PORTE).map(([k, v]) => h('option', { value: k, selected: s && s.porte === k }, v)));
      const dur = h('input', { inputmode: 'numeric', value: s ? s.duracao_min : '60' }), preco = h('input', { inputmode: 'decimal', value: s ? s.preco : '' });
      const ativo = h('input', { type: 'checkbox', checked: !s || s.ativo, style: 'width:auto' });
      return h('div', { class: 'card' }, h('div', { class: 'row' }, campo('Serviço', nome), campo('Porte', porte)), h('div', { class: 'row' }, campo('Minutos', dur), campo('Preço (R$)', preco)),
        h('label', { style: 'display:flex;gap:8px;color:var(--tx)' }, ativo, 'Ativo'),
        h('button', { class: s ? 'sec' : 'pri', style: 'margin-top:8px', onclick: async () => {
          await rpc('pet_servico_salvar', { p_loja: st.loja.id, p_id: s ? s.id : null, p_nome: nome.value, p_porte: porte.value, p_duracao: Number(so(dur.value)) || 60, p_preco: Number(String(preco.value).replace(',', '.')) || 0, p_ativo: ativo.checked });
          toast('Salvo.'); ir('servicos');
        } }, s ? 'Salvar' : 'Adicionar serviço'));
    };
    servs.forEach((s) => $app.append(linha(s))); $app.append(h('h3', null, 'Novo serviço'), linha(null));
  }

  // ---------- equipe ----------
  async function telaEquipe() {
    const eq = await rpc('pet_equipe', { p_loja: st.loja.id });
    $app.append(h('h2', null, 'Equipe'));
    eq.membros.forEach((m) => $app.append(h('div', { class: 'card row' }, h('span', null, m.email), h('span', { class: 'pill', style: 'flex:0' }, PAPEL[m.papel] || m.papel))));
    eq.convites.forEach((c) => $app.append(h('div', { class: 'card row mu' }, h('span', null, c.email + ' (aguardando cadastro)'), h('span', { style: 'flex:0' }, PAPEL[c.papel]))));
    const em = h('input', { type: 'email', placeholder: 'email da pessoa' });
    const pp = h('select', null, ['atendente', 'banhista', 'tosador', 'gerente'].concat(st.loja.papel === 'dono' ? ['dono'] : []).map((k) => h('option', { value: k }, PAPEL[k])));
    $app.append(h('div', { class: 'card' }, h('h3', null, 'Convidar'), campo('E-mail', em), campo('Papel', pp),
      h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => { const s = await rpc('pet_convidar', { p_loja: st.loja.id, p_email: em.value, p_papel: pp.value }); toast(s); ir('equipe'); } }, 'Enviar convite')));
  }

  iniciar();
})();
