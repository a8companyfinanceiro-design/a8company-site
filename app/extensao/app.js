/* A8 Extensão — painel do dono: status dos Chromes, faturamento lido e chaves (uma por Chrome).
   Só o dono (perfis.papel = 'dono') vê e emite chaves; as regras ficam no banco. Texto sempre por textContent. */
(function () {
  'use strict';
  const SB = supabase.createClient('https://koxormltidkmdwxgqbsm.supabase.co', 'sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe');
  const TZ = 'America/Sao_Paulo';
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
  const quando = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  function toast(m) { const t = h('div', { class: 'toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); }
  const limpa = () => { $app.textContent = ''; };
  $sair.onclick = async () => { await SB.auth.signOut(); location.reload(); };

  async function iniciar() {
    const { data: d } = await SB.auth.getSession();
    $sair.hidden = !d.session; $tabs.hidden = true;
    if (!d.session) return login();
    painel();
  }
  function login() {
    limpa();
    const em = h('input', { type: 'email', autocomplete: 'email' }), se = h('input', { type: 'password', autocomplete: 'current-password' });
    $app.append(h('h2', null, 'A8 Extensão — painel'), h('div', { class: 'card' }, h('label', null, 'E-mail'), em, h('label', null, 'Senha'), se,
      h('button', { class: 'pri', style: 'margin-top:12px;width:100%', onclick: async () => { const r = await SB.auth.signInWithPassword({ email: em.value.trim(), password: se.value }); if (r.error) return toast('E-mail ou senha incorretos.'); iniciar(); } }, 'Entrar')));
  }

  async function painel() {
    limpa();
    const [c, l, m] = await Promise.all([
      SB.from('ext_chromes').select('id,nome,empresa_slug,ativo,versao,status,ultimo_contato,criado_em').order('nome'),
      SB.from('ext_leituras').select('fonte,dia,nome_portal,valor,qtd,codigo,situacao,recebido_em').neq('fonte', 'comando').order('recebido_em', { ascending: false }).limit(30),
      SB.from('ext_mapa_maquinas').select('*')
    ]);
    if (c.error) { $app.append(h('div', { class: 'card' }, 'Este painel é só do dono.')); return; }
    $app.append(h('h2', null, 'Chromes do grupo'));
    if (!c.data.length) $app.append(h('p', { class: 'mu' }, 'Nenhum Chrome ligado ainda. Gere a chave abaixo e cole nas opções da extensão.'));
    c.data.forEach((x) => {
      const st = x.status || {}, portais = st.portais || [];
      const caidos = portais.filter((p) => p.estado === 'caiu').length;
      const atrasado = !x.ultimo_contato || Date.now() - new Date(x.ultimo_contato) > 40 * 60000;
      const fat = (st.faturamento || {}).vmpay;
      $app.append(h('div', { class: 'card' },
        h('div', { class: 'row' }, h('b', null, x.nome + (x.empresa_slug ? ' · ' + x.empresa_slug : '')),
          h('span', { class: 'pill' + (!x.ativo || atrasado || caidos ? '' : ' ok'), style: 'flex:0;white-space:nowrap' }, !x.ativo ? 'desligado' : atrasado ? 'sem sinal' : caidos ? caidos + ' login(s) caído(s)' : 'tudo ok')),
        h('div', { class: 'mu' }, 'Último sinal ' + quando(x.ultimo_contato) + (x.versao ? ' · v' + x.versao : '')),
        portais.map((p) => h('div', { class: 'mu' }, (p.estado === 'ok' ? '🟢 ' : p.estado === 'caiu' ? '🔴 ' : '⚪ ') + p.nome + (p.autoLogin ? ' ⟳' : ''))),
        fat ? h('div', { class: 'mu' }, 'VM Pay: ' + (fat.erro ? 'erro (' + fat.erro + ')' : fat.dia + ' · gravadas ' + fat.gravados + (fat.sem_mapa ? ' · ' + fat.sem_mapa + ' sem ligação' : ''))) : null,
        x.ativo ? h('button', { class: 'dan', style: 'margin-top:8px', onclick: async () => { if (!confirm('Desligar a chave de ' + x.nome + '?')) return; const r = await SB.rpc('ext_desativar_chave', { p_id: x.id }); if (r.error) return toast(r.error.message); painel(); } }, 'Desligar chave') : null));
    });

    const nome = h('input', { placeholder: 'Ex.: Chrome Mundo Virtual Franchising' }), emp = h('input', { placeholder: 'empresa (ex.: mundovirtual)' });
    const saida = h('div');
    $app.append(h('h3', null, 'Ligar um Chrome novo'), h('div', { class: 'card' },
      h('p', { class: 'mu' }, 'Gera uma chave só para um Chrome. Ela aparece uma única vez: copie e cole em Extensão › Configurar › Chave deste Chrome. Não mande por mensagem.'),
      h('label', null, 'Nome do Chrome'), nome, h('label', null, 'Empresa'), emp,
      h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
        if (nome.value.trim().length < 3) return toast('Dê um nome ao Chrome.');
        const r = await SB.rpc('ext_emitir_chave', { p_nome: nome.value, p_empresa: emp.value });
        if (r.error) return toast(r.error.message);
        const campo = h('input', { value: r.data, readonly: true, onclick: (e) => e.target.select() });
        saida.textContent = '';
        saida.append(h('p', null, 'Chave gerada (só aparece agora):'), campo,
          h('button', { class: 'sec', style: 'margin-top:8px', onclick: async () => { try { await navigator.clipboard.writeText(r.data); toast('Copiada.'); } catch (e) { campo.select(); } } }, 'Copiar'));
        nome.value = ''; emp.value = '';
      } }, 'Gerar chave'), saida));

    // portais de shopping: contrato do portal -> máquinas do app (botão "Preencher semana com o app")
    const ct = await SB.from('ext_contratos').select('*').order('portal');
    $app.append(h('h3', null, 'Contratos dos shoppings'));
    (ct.data || []).forEach((x) => $app.append(h('div', { class: 'card', style: 'padding:10px' }, h('b', null, x.portal.toUpperCase() + ' · contrato ' + x.contrato), x.descricao ? ' · ' + x.descricao : '', h('div', { class: 'mu' }, 'Máquinas: ' + (x.codigos || []).join(', ')))));
    const cp = h('select', null, h('option', { value: 'vsweb' }, 'VS Web (Jaraguá)'), h('option', { value: 'ews' }, 'EWS (Franco da Rocha / Limeira)'), h('option', { value: 'bgf' }, 'BGF (Passeio)'));
    const cn = h('input', { placeholder: 'nº do contrato (ex.: 00491)' }), cdsc = h('input', { placeholder: 'descrição (ex.: MV Box quiosque)' }), ccod = h('input', { placeholder: 'códigos separados por vírgula (ex.: MVT-0006, MVT-0012)' });
    $app.append(h('div', { class: 'card' }, h('label', null, 'Portal'), cp, h('label', null, 'Contrato'), cn, h('label', null, 'Descrição'), cdsc, h('label', null, 'Máquinas do app'), ccod,
      h('button', { class: 'sec', style: 'margin-top:8px', onclick: async () => {
        const cods = ccod.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
        if (!cn.value.trim() || !cods.length) return toast('Informe contrato e máquinas.');
        const r = await SB.from('ext_contratos').upsert({ portal: cp.value, contrato: cn.value.trim(), descricao: cdsc.value.trim() || null, codigos: cods });
        if (r.error) return toast(r.error.message); toast('Contrato ligado.'); painel();
      } }, 'Salvar contrato')));

    const semMapa = (l.data || []).filter((x) => x.situacao === 'sem_mapa');
    $app.append(h('h3', null, 'Faturamento lido (últimas leituras)'));
    if (!(l.data || []).length) $app.append(h('p', { class: 'mu' }, 'Nenhuma leitura ainda.'));
    (l.data || []).slice(0, 15).forEach((x) => $app.append(h('div', { class: 'card row', style: 'padding:10px' },
      h('span', null, x.dia.split('-').reverse().join('/') + ' · ' + x.nome_portal + (x.codigo ? ' → ' + x.codigo : '')),
      h('span', { style: 'flex:0;white-space:nowrap' }, brl(x.valor) + ' '), h('span', { class: 'pill' + (x.situacao === 'gravado' ? ' ok' : ''), style: 'flex:0' }, x.situacao === 'gravado' ? 'gravado' : x.situacao === 'sem_mapa' ? 'sem ligação' : 'recusado'))));
    if (semMapa.length) {
      const nomes = [...new Set(semMapa.map((x) => x.fonte + '|' + x.nome_portal))];
      $app.append(h('h3', null, 'Ligar máquina do portal ao código do app'));
      nomes.forEach((k) => {
        const [fonte, nomePortal] = k.split('|');
        const cod = h('input', { placeholder: 'código no app (ex.: MVT-0034)', style: 'text-transform:uppercase' });
        $app.append(h('div', { class: 'card' }, h('b', null, nomePortal), h('div', { class: 'mu' }, fonte), cod,
          h('button', { class: 'sec', style: 'margin-top:8px', onclick: async () => {
            const v = cod.value.trim().toUpperCase(); if (!v) return toast('Informe o código.');
            const r = await SB.from('ext_mapa_maquinas').insert({ fonte, nome_portal: nomePortal, codigo: v });
            if (r.error) return toast(r.error.message); toast('Ligado. As próximas leituras já gravam no app.'); painel();
          } }, 'Ligar')));
      });
    }
  }
  iniciar();
})();
