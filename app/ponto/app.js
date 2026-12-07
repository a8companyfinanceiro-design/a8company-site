/* A8 Ponto — app do funcionário (bater ponto, espelho do mês, ajustes e férias).
   Usa o mesmo banco e as mesmas funções pt_* do Hub; a gestão da equipe continua no Hub.
   Texto sempre por textContent (sem injeção de HTML). */
(function () {
  'use strict';
  const SB = supabase.createClient('https://koxormltidkmdwxgqbsm.supabase.co', 'sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe');
  const TZ = 'America/Sao_Paulo', TERMO_VERSAO = 'v1';
  const st = { user: null, emps: [], m: null };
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
  const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const diaBR = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit' });
  const diaKey = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
  const mesAtual = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7);
  const inicioMes = () => mesAtual() + '-01T00:00:00-03:00';
  const hm = (min) => { const v = Number(min || 0), a = Math.abs(v); return (v < 0 ? '-' : '') + Math.floor(a / 60) + 'h' + String(a % 60).padStart(2, '0'); };
  function toast(msg) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 4000); }
  function erro(e) {
    const m = String((e && (e.message || e.error_description)) || e || 'Erro');
    if (m.includes('EMAIL_NAO_LIBERADO')) return toast('Este e-mail ainda não foi cadastrado pela empresa. Fale com o seu gestor.');
    toast(m.replace(/^.*?ERROR:\s*/, ''));
  }
  async function rpc(nome, args) { const r = await SB.rpc(nome, args); if (r.error) { erro(r.error); throw r.error; } return r.data; }
  const campo = (rot, el) => h('div', null, h('label', null, rot), el);
  const limpa = () => { $app.textContent = ''; };

  async function comprimir(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => err(new Error('Não consegui ler a foto. Tire outra.')); i.src = url; });
      for (const [lado, q] of [[960, 0.8], [720, 0.7], [540, 0.6]]) {
        const esc = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * esc); c.height = Math.round(img.naturalHeight * esc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
        if (b && b.size < 950000) return b;
      }
      throw new Error('A foto ficou grande demais. Tire outra mais de perto.');
    } finally { URL.revokeObjectURL(url); }
  }
  const posicao = () => new Promise((res) => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition(res, () => res(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }); });

  async function iniciar() {
    const { data: d } = await SB.auth.getSession();
    st.user = d.session ? d.session.user : null; $sair.hidden = !st.user;
    if (!st.user) return telaLogin();
    st.emps = (await rpc('pt_minhas_empresas', {})) || [];
    if (!st.emps.length) { limpa(); $tabs.hidden = true; $app.append(h('div', { class: 'card' }, 'Você ainda não está cadastrado em nenhuma empresa do A8 Ponto. Peça ao seu gestor.')); return; }
    const salvo = (() => { try { return localStorage.getItem('a8ponto.emp'); } catch (e) { return null; } })();
    abrir(st.emps.find((x) => x.empresa_id === salvo) || st.emps[0]);
  }
  $sair.onclick = async () => { await SB.auth.signOut(); try { localStorage.removeItem('a8ponto.emp'); } catch (e) {} location.reload(); };

  function telaLogin() {
    limpa(); $tabs.hidden = true;
    const em = h('input', { type: 'email', autocomplete: 'email', placeholder: 'seu@email.com' });
    const se = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'mínimo 8 caracteres' });
    $app.append(h('h2', null, 'A8 Ponto'), h('p', { class: 'mu' }, 'Entre com o e-mail que a empresa cadastrou.'),
      h('div', { class: 'card' }, campo('E-mail', em), campo('Senha', se),
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('button', { class: 'pri', onclick: async () => { const r = await SB.auth.signInWithPassword({ email: em.value.trim(), password: se.value }); if (r.error) return erro(r.error.message.includes('Invalid') ? 'E-mail ou senha incorretos.' : r.error); iniciar(); } }, 'Entrar'),
          h('button', { class: 'sec', onclick: async () => {
            if (se.value.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.');
            const r = await SB.auth.signUp({ email: em.value.trim(), password: se.value, options: { emailRedirectTo: location.href } });
            if (r.error) return erro(r.error); toast(r.data.session ? 'Conta criada.' : 'Confira seu e-mail para confirmar a conta.'); if (r.data.session) iniciar();
          } }, 'Primeiro acesso')),
        h('button', { class: 'sec', style: 'margin-top:8px;width:100%', onclick: async () => { if (!em.value) return toast('Digite o e-mail.'); const r = await SB.auth.resetPasswordForEmail(em.value.trim(), { redirectTo: location.href }); if (r.error) return erro(r.error); toast('Enviamos o link para criar nova senha.'); } }, 'Esqueci a senha')));
  }

  function abrir(m) {
    st.m = m; try { localStorage.setItem('a8ponto.emp', m.empresa_id); } catch (e) {}
    document.title = m.empresa_nome + ' · A8 Ponto';
    if (!m.termo_aceito_em) return telaTermo();
    const abas = [['bater', 'Bater ponto'], ['mes', 'Meu mês'], ['ferias', 'Férias']];
    if (st.emps.length > 1) abas.push(['trocar', 'Empresa']);
    $tabs.textContent = ''; $tabs.hidden = false;
    abas.forEach(([k, t]) => $tabs.append(h('button', { 'data-k': k, onclick: () => (k === 'trocar' ? telaEmpresas() : ir(k)) }, t)));
    ir('bater');
  }
  function ir(k) { [...$tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.k === k)); limpa(); ({ bater: telaBater, mes: telaMes, ferias: telaFerias })[k](); }
  function telaEmpresas() { limpa(); $app.append(h('h2', null, 'Empresas')); st.emps.forEach((e) => $app.append(h('div', { class: 'card', style: 'cursor:pointer', onclick: () => abrir(e) }, h('b', null, e.empresa_nome), ' ', h('span', { class: 'pill' }, e.papel)))); }

  function telaTermo() {
    limpa(); $tabs.hidden = true; const m = st.m;
    const ok = h('input', { type: 'checkbox', style: 'width:auto' });
    $app.append(h('h2', null, 'Termo do ponto eletrônico'), h('div', { class: 'card' },
      h('p', null, 'Para registrar o ponto em ', h('b', null, m.empresa_nome), ', o app guarda: data e hora de cada marcação' + (m.exige_local ? ', sua localização no momento da marcação' : '') + (m.exige_selfie ? ' e uma selfie tirada na hora' : '') + '.'),
      h('p', { class: 'mu' }, 'Esses dados servem só para controle de jornada. Só você e os gestores da empresa veem. Você pode pedir ajuste de qualquer marcação e toda alteração fica registrada.'),
      h('label', { style: 'display:flex;gap:8px;color:var(--tx)' }, ok, 'Li e aceito'),
      h('button', { class: 'pri', style: 'margin-top:12px;width:100%', onclick: async () => { if (!ok.checked) return toast('Marque "Li e aceito".'); await rpc('pt_aceitar_termo', { p_membro: m.membro_id, p_versao: TERMO_VERSAO }); toast('Termo aceito.'); iniciar(); } }, 'Aceitar e continuar')));
  }

  async function telaBater() {
    const m = st.m;
    const r = await SB.from('pt_marcacoes').select('id,registrado_em,dentro_cerca').eq('membro_id', m.membro_id).gte('registrado_em', inicioMes()).order('registrado_em', { ascending: false });
    const marc = r.error ? [] : r.data;
    const hoje = marc.filter((x) => diaKey(x.registrado_em) === diaKey(new Date().toISOString())).reverse();
    const relogio = h('div', { style: 'font-size:40px;font-weight:700;text-align:center' }, hora(new Date().toISOString()));
    const tick = setInterval(() => { if (!document.body.contains(relogio)) return clearInterval(tick); relogio.textContent = hora(new Date().toISOString()); }, 15000);
    const foto = h('input', { type: 'file', accept: 'image/*', capture: 'user' });
    const btn = h('button', { class: 'pri', style: 'width:100%;padding:18px;font-size:18px;margin-top:10px', onclick: async () => {
      btn.disabled = true; btn.textContent = 'Registrando…';
      try {
        let selfie = null;
        if (m.exige_selfie) {
          if (!foto.files[0]) throw new Error('Tire a selfie antes de bater o ponto.');
          selfie = m.empresa_id + '/' + m.membro_id + '/' + Date.now() + '.jpg';
          const up = await SB.storage.from('pt-selfies').upload(selfie, await comprimir(foto.files[0]), { contentType: 'image/jpeg', upsert: false });
          if (up.error) throw up.error;
        }
        const pos = await posicao();
        if (m.exige_local && !pos) throw new Error('Ative a localização do celular para bater o ponto.');
        const d = await rpc('pt_bater_ponto', { p_empresa: m.empresa_id, p_lat: pos ? pos.coords.latitude : null, p_lng: pos ? pos.coords.longitude : null,
          p_precisao: pos ? pos.coords.accuracy : null, p_selfie_path: selfie, p_dispositivo: navigator.userAgent.slice(0, 180) });
        toast('Ponto registrado às ' + hora(d.registrado_em) + (d.dentro_cerca === false ? ' (fora do local cadastrado)' : '') + '.');
        ir('bater');
      } catch (e) { erro(e); btn.disabled = false; btn.textContent = 'Bater ponto'; }
    } }, 'Bater ponto');
    $app.append(h('div', { class: 'card' }, relogio, h('div', { class: 'mu', style: 'text-align:center' }, diaBR(new Date().toISOString()) + ' · ' + m.empresa_nome),
      m.exige_selfie ? campo('Selfie (obrigatória)', foto) : null, btn,
      h('h3', null, 'Hoje'),
      hoje.length ? h('div', { class: 'row', style: 'justify-content:flex-start' }, hoje.map((x) => h('span', { class: 'pill' + (x.dentro_cerca === false ? '' : ' ok'), style: 'flex:0' }, hora(x.registrado_em) + (x.dentro_cerca === false ? ' fora' : '')))) : h('p', { class: 'mu' }, 'Nenhuma marcação hoje.')),
      ajuste(marc));
  }

  function ajuste(marc) {
    const tipo = h('select', null, h('option', { value: 'incluir' }, 'Incluir marcação (esqueci de bater)'), h('option', { value: 'desconsiderar' }, 'Desconsiderar uma marcação'));
    const dia = h('input', { type: 'date' }), hr = h('input', { type: 'time' }), motivo = h('input', { placeholder: 'Ex.: celular sem bateria' });
    const qual = h('select', null, marc.map((x) => h('option', { value: x.id }, diaBR(x.registrado_em) + ' ' + hora(x.registrado_em))));
    const boxInc = h('div', { class: 'row' }, campo('Dia', dia), campo('Hora', hr)), boxDes = campo('Marcação', qual);
    const troca = () => { boxInc.hidden = tipo.value !== 'incluir'; boxDes.hidden = tipo.value === 'incluir'; }; tipo.onchange = troca; troca();
    return h('details', { class: 'card' }, h('summary', { style: 'cursor:pointer;font-weight:600' }, 'Esqueci de bater / pedir ajuste'),
      campo('Tipo', tipo), boxInc, boxDes, campo('Motivo', motivo),
      h('button', { class: 'sec', style: 'margin-top:10px;width:100%', onclick: async () => {
        if (motivo.value.trim().length < 3) return toast('Escreva o motivo.');
        if (tipo.value === 'incluir' && !(dia.value && hr.value)) return toast('Informe dia e hora.');
        await rpc('pt_pedir_ajuste', { p_empresa: st.m.empresa_id, p_tipo: tipo.value, p_data_hora: tipo.value === 'incluir' ? dia.value + 'T' + hr.value + ':00-03:00' : null,
          p_marcacao: tipo.value === 'desconsiderar' ? qual.value : null, p_motivo: motivo.value.trim() });
        toast('Pedido enviado ao gestor.');
      } }, 'Enviar pedido'));
  }

  async function telaMes() {
    const mes = h('input', { type: 'month', value: st.mes || mesAtual(), onchange: () => { st.mes = mes.value; ir('mes'); } });
    const linhas = (await rpc('pt_espelho', { p_empresa: st.m.empresa_id, p_membro: st.m.membro_id, p_mes: mes.value + '-01' })) || [];
    const t = (k) => linhas.reduce((s, l) => s + Number(l[k] || 0), 0);
    const kpi = (rot, v) => h('div', { class: 'card', style: 'margin:0' }, h('div', { class: 'mu' }, rot), h('b', { style: 'font-size:18px' }, v));
    $app.append(h('h2', null, 'Meu mês'), mes,
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0' }, kpi('Trabalhado', hm(t('trabalhado'))), kpi('Previsto', hm(t('previsto'))), kpi('Extras', hm(t('extra') + t('extra100'))), kpi('Faltante', hm(t('faltante')))));
    linhas.forEach((l) => $app.append(h('div', { class: 'card', style: 'padding:10px' },
      h('div', { class: 'row' }, h('b', null, new Date(l.dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })), h('span', { style: 'flex:0;white-space:nowrap' }, hm(l.trabalhado))),
      h('div', { class: 'mu' }, (l.marcacoes || '—') + ' · ' + (l.situacao || '')), l.alerta ? h('span', { class: 'pill' }, l.alerta) : null)));
  }

  async function telaFerias() {
    const r = await SB.from('pt_ferias').select('*').eq('membro_id', st.m.membro_id).order('inicio', { ascending: false });
    const lista = r.error ? [] : r.data;
    const ini = h('input', { type: 'date' }), dias = h('input', { type: 'number', min: '5', max: '30', value: '30' }), obs = h('input', { placeholder: 'opcional' });
    $app.append(h('h2', null, 'Férias'), h('div', { class: 'card' }, h('div', { class: 'row' }, campo('Início', ini), campo('Dias', dias)), campo('Observação', obs),
      h('button', { class: 'pri', style: 'margin-top:12px;width:100%', onclick: async () => { if (!ini.value) return toast('Escolha o início.'); await rpc('pt_pedir_ferias', { p_empresa: st.m.empresa_id, p_inicio: ini.value, p_dias: Number(dias.value) || 30, p_obs: obs.value || null }); toast('Pedido de férias enviado.'); ir('ferias'); } }, 'Pedir férias')));
    if (!lista.length) $app.append(h('p', { class: 'mu' }, 'Nenhum pedido de férias.'));
    lista.forEach((f) => $app.append(h('div', { class: 'card row' }, h('span', null, new Date(f.inicio + 'T12:00:00').toLocaleDateString('pt-BR') + ' · ' + f.dias + ' dias'), h('span', { class: 'pill' + (f.status === 'aprovado' ? ' ok' : ''), style: 'flex:0' }, f.status))));
  }

  iniciar();
})();
