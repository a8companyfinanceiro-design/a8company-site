/* A8 Car — gestão de revenda de veículos (white label por cadastro).
   Usa as funções car_* do banco A8. Só a chave pública fica aqui; quem pode o quê é decidido pelas regras do banco
   (o vendedor não vê custo nem preço mínimo; uma revenda nunca vê a outra). Texto sempre por textContent. */
(function () {
  'use strict';
  const SB = supabase.createClient('https://koxormltidkmdwxgqbsm.supabase.co', 'sb_publishable_J7Ps1yZ4BPvFMof7coAAuQ_xO4I5QIe');
  const TZ = 'America/Sao_Paulo';
  const STATUS = { avaliado: 'Avaliado', antifraude_ok: 'Antifraude ok', contrato_assinado: 'Contrato assinado', preparacao: 'Preparação', renave: 'Renave',
    publicado: 'Publicado', em_disputa: 'Em disputa', reservado: 'Reservado', vendido: 'Vendido', transferido: 'Transferido', recusado: 'Recusado', devolvido: 'Devolvido' };
  const PAPEL = { admin_tenant: 'Dono / administrador', gestor_unidade: 'Gestor', vendedor: 'Vendedor' };
  const LEAD = { novo: 'Novo', agendado: 'Avaliação marcada', avaliado: 'Avaliado', convertido: 'Virou carro', perdido: 'Perdido' };
  const PORTAS = ['Consulta de débitos e restrições', 'Roubo e furto', 'Leilão e sinistro', 'Conferência de chassi e motor', 'Documento do dono confere'];
  const DOCS_PROPRIO = [['crlv', 'CRLV'], ['renave_entrada', 'Renave de entrada']];
  const DOCS_CONSIG = [['crlv', 'CRLV'], ['doc_dono', 'Documento do dono'], ['termo_entrega_chaves', 'Termo de entrega das chaves'],
    ['renave_entrada', 'Renave de entrada'], ['conta_repasse', 'Conta para repasse'], ['autorizacao_imagem', 'Autorização de imagem']];
  const st = { user: null, acesso: null, rev: null, aba: null };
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
  const brl = (n) => (n == null ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
  const km = (n) => (n == null ? '' : Number(n).toLocaleString('pt-BR') + ' km');
  const data = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const so = (s) => String(s || '').replace(/\D/g, '');
  function toast(msg) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3600); }
  function erro(e) {
    const m = String((e && (e.message || e.error_description)) || e || 'Erro');
    if (m.includes('EMAIL_NAO_LIBERADO')) return toast('Este e-mail ainda não foi convidado. Peça o convite à revenda.');
    toast(m.replace(/^.*?ERROR:\s*/, ''));
  }
  async function rpc(nome, args) { const r = await SB.rpc(nome, args); if (r.error) { erro(r.error); throw r.error; } return r.data; }
  const campo = (rot, el) => h('div', null, h('label', null, rot), el);
  const limpa = () => { $app.textContent = ''; };
  const gestao = () => st.rev && ['admin_tenant', 'gestor_unidade'].includes(st.rev.papel);
  const dono = () => st.rev && st.rev.papel === 'admin_tenant';

  function vestirMarca(r) {
    const m = r ? Object.assign({ nome_exibicao: r.nome }, r.marca || {}) : { nome_exibicao: 'A8 Car' };
    if (window.A8WhiteLabel) A8WhiteLabel.aplicar(m, document.documentElement, { soA8: true });
    document.title = (r ? r.nome + ' · ' : '') + 'A8 Car';
  }

  // ---------- entrada ----------
  async function iniciar() {
    const { data: d } = await SB.auth.getSession();
    st.user = d.session ? d.session.user : null;
    $sair.hidden = !st.user;
    if (!st.user) return telaLogin();
    st.acesso = await rpc('car_meu_acesso', {});
    const salvo = (() => { try { return localStorage.getItem('a8car.rev'); } catch (e) { return null; } })();
    const lista = st.acesso.revendas;
    const r = lista.find((x) => x.id === salvo) || (lista.length === 1 && !st.acesso.admin ? lista[0] : null);
    if (r) return abrirRevenda(r);
    telaRevendas();
  }
  $sair.onclick = async () => { await SB.auth.signOut(); try { localStorage.removeItem('a8car.rev'); } catch (e) {} location.reload(); };

  function telaLogin() {
    vestirMarca(null); limpa(); $tabs.hidden = true;
    const em = h('input', { type: 'email', autocomplete: 'email', placeholder: 'seu@email.com' });
    const se = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'mínimo 8 caracteres' });
    $app.append(
      h('h2', null, 'Entrar no A8 Car'),
      h('p', { class: 'mu' }, 'Estoque, checklist antifraude, vitrine e leads da sua revenda.'),
      h('div', { class: 'card' }, campo('E-mail', em), campo('Senha', se),
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('button', { class: 'pri', onclick: async () => { const r = await SB.auth.signInWithPassword({ email: em.value.trim(), password: se.value }); if (r.error) return erro(r.error.message.includes('Invalid') ? 'E-mail ou senha incorretos.' : r.error); iniciar(); } }, 'Entrar'),
          h('button', { class: 'sec', onclick: async () => { if (!em.value) return toast('Digite o e-mail.'); const r = await SB.auth.resetPasswordForEmail(em.value.trim(), { redirectTo: location.href }); if (r.error) return erro(r.error); toast('Enviamos o link para criar nova senha.'); } }, 'Esqueci a senha'))),
      h('div', { class: 'card' }, h('h3', null, 'Primeiro acesso'),
        h('p', { class: 'mu' }, 'Use o e-mail em que você recebeu o convite. Digite o e-mail e a senha acima e toque em criar conta.'),
        h('button', { class: 'sec', style: 'margin-top:6px', onclick: async () => {
          if (se.value.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.');
          const r = await SB.auth.signUp({ email: em.value.trim(), password: se.value, options: { emailRedirectTo: location.href } });
          if (r.error) return erro(r.error);
          toast(r.data.session ? 'Conta criada.' : 'Confira seu e-mail para confirmar a conta.'); if (r.data.session) iniciar();
        } }, 'Criar minha conta')));
  }

  function telaRevendas() {
    vestirMarca(null); limpa(); $tabs.hidden = true;
    $app.append(h('h2', null, 'Suas revendas'));
    if (!st.acesso.revendas.length) $app.append(h('p', { class: 'mu' }, 'Você ainda não está em nenhuma revenda. Peça o convite ao dono da loja.'));
    st.acesso.revendas.forEach((r) => $app.append(h('div', { class: 'card', style: 'cursor:pointer', onclick: () => abrirRevenda(r) },
      h('b', null, r.nome), ' ', h('span', { class: 'pill' }, PAPEL[r.papel] || r.papel), ' ', r.status === 'teste' ? h('span', { class: 'pill' }, 'teste') : null)));
    if (st.acesso.admin) $app.append(cartaoA8());
  }

  // operador A8: abre uma revenda cliente e manda o convite ao dono
  function cartaoA8() {
    const nome = h('input', { placeholder: 'Ex.: Marques Veículos' }), slug = h('input', { placeholder: 'marques-veiculos' });
    const plano = h('select', null, h('option', { value: 'loja' }, 'Loja (1 unidade)'), h('option', { value: 'rede' }, 'Rede (até 5 unidades)'), h('option', { value: 'franqueadora' }, 'Franqueadora'));
    const email = h('input', { type: 'email', placeholder: 'email do dono' }), cidade = h('input', { placeholder: 'Araraquara' }), uf = h('input', { placeholder: 'SP', maxlength: '2' });
    nome.oninput = () => { slug.value = nome.value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); };
    return h('div', { class: 'card' }, h('h3', null, 'A8 · Abrir revenda para um cliente'),
      h('p', { class: 'mu' }, 'Cria a revenda em modo teste, com a matriz pronta, e deixa o convite para o dono criar a conta.'),
      campo('Nome da revenda', nome), campo('Endereço curto (vitrine)', slug), campo('Plano', plano), campo('E-mail do dono', email),
      h('div', { class: 'row' }, campo('Cidade', cidade), campo('UF', uf)),
      h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
        const j = await rpc('car_abrir_revenda', { p_nome: nome.value.trim(), p_slug: slug.value.trim(), p_plano: plano.value, p_email_dono: email.value.trim(), p_cidade: cidade.value.trim(), p_uf: uf.value.trim() });
        toast('Revenda criada: ' + j.situacao);
      } }, 'Abrir revenda'));
  }

  function abrirRevenda(r) {
    st.rev = r; try { localStorage.setItem('a8car.rev', r.id); } catch (e) {}
    vestirMarca(r);
    const abas = [['estoque', 'Estoque']].concat(gestao() ? [['repasse', 'Repasse']] : [], [['rede', 'Rede'], ['leads', 'Leads'], ['vitrine', 'Vitrine']], gestao() ? [['equipe', 'Equipe']] : []);
    if (st.acesso.revendas.length > 1 || st.acesso.admin) abas.push(['trocar', 'Trocar']);
    $tabs.textContent = ''; $tabs.hidden = false;
    abas.forEach(([k, l]) => $tabs.append(h('button', { 'data-k': k, onclick: () => (k === 'trocar' ? telaRevendas() : ir(k)) }, l)));
    ir('estoque');
  }
  function ir(k) {
    st.aba = k; [...$tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    limpa(); ({ estoque: telaEstoque, repasse: telaRepasse, rede: telaRede, leads: telaLeads, vitrine: telaVitrine, equipe: telaEquipe })[k]();
  }

  // ---------- estoque ----------
  async function telaEstoque() {
    const carros = await rpc('car_estoque', { p_tenant: st.rev.id });
    const pub = carros.filter((c) => c.status === 'publicado').length;
    $app.append(h('div', { class: 'row' }, h('h2', null, 'Estoque'), gestao() ? h('button', { class: 'pri', style: 'flex:0', onclick: () => telaCarro(null) }, '+ Carro') : null),
      h('p', { class: 'mu' }, carros.length + ' carros · ' + pub + ' publicados'));
    if (!carros.length) $app.append(h('div', { class: 'card mu' }, gestao() ? 'Nenhum carro ainda. Toque em "+ Carro" para avaliar o primeiro.' : 'Nenhum carro ainda.'));
    carros.forEach((c) => $app.append(h('div', { class: 'card', style: 'cursor:pointer', onclick: () => telaCarro(c) },
      h('div', { class: 'row' }, h('b', null, c.marca + ' ' + c.modelo + (c.versao ? ' ' + c.versao : '')),
        h('span', { style: 'flex:0;white-space:nowrap', class: 'pill' + (c.status === 'publicado' ? ' ok' : '') }, STATUS[c.status] || c.status)),
      h('div', { class: 'mu' }, [c.ano_modelo, km(c.km), c.cor, c.placa].filter(Boolean).join(' · ')),
      h('div', null, 'Varejo ', h('b', null, brl(c.preco_varejo)), c.preco_minimo != null ? h('span', { class: 'mu' }, ' · mínimo ' + brl(c.preco_minimo)) : null))));
  }

  async function telaCarro(c) {
    limpa();
    const v = (k) => (c && c[k] != null ? String(c[k]) : '');
    const f = {
      origem: h('select', { disabled: !!c }, h('option', { value: 'proprio' }, 'Próprio (a loja comprou)'), h('option', { value: 'consignado' }, 'Consignado (do cliente)')),
      marca: h('input', { value: v('marca'), placeholder: 'Ex.: Volkswagen' }), modelo: h('input', { value: v('modelo'), placeholder: 'Ex.: Gol' }),
      versao: h('input', { value: v('versao'), placeholder: '1.0 MPI' }), ano_modelo: h('input', { inputmode: 'numeric', value: v('ano_modelo') }),
      km: h('input', { inputmode: 'numeric', value: v('km') }), cor: h('input', { value: v('cor') }),
      placa: h('input', { value: v('placa'), maxlength: '8', style: 'text-transform:uppercase' }),
      preco_varejo: h('input', { inputmode: 'numeric', value: v('preco_varejo'), placeholder: 'preço da vitrine' }),
      preco_minimo: h('input', { inputmode: 'numeric', value: v('preco_minimo'), placeholder: 'só a gestão vê' }),
      custo_compra: h('input', { inputmode: 'numeric', value: v('custo_compra'), placeholder: 'só a gestão vê' }),
    };
    if (c) f.origem.value = c.origem;
    $app.append(h('button', { class: 'sec', onclick: () => ir('estoque') }, '← Estoque'),
      h('h2', null, c ? c.marca + ' ' + c.modelo : 'Novo carro'),
      c ? h('p', null, h('span', { class: 'pill' + (c.status === 'publicado' ? ' ok' : '') }, STATUS[c.status] || c.status)) : null,
      h('div', { class: 'card' }, campo('Origem', f.origem),
        h('div', { class: 'row' }, campo('Marca', f.marca), campo('Modelo', f.modelo)),
        h('div', { class: 'row' }, campo('Versão', f.versao), campo('Ano modelo', f.ano_modelo)),
        h('div', { class: 'row' }, campo('KM', f.km), campo('Cor', f.cor), campo('Placa', f.placa)),
        campo('Preço de varejo (R$)', f.preco_varejo),
        gestao() ? h('div', { class: 'row' }, campo('Preço mínimo (R$)', f.preco_minimo), campo('Custo de compra (R$)', f.custo_compra)) : null,
        gestao() ? h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
          const p = {}; for (const [k, el] of Object.entries(f)) p[k] = ['preco_varejo', 'preco_minimo', 'custo_compra', 'km', 'ano_modelo'].includes(k) ? so(el.value) : el.value.trim();
          if (!p.marca || !p.modelo) return toast('Preencha marca e modelo.');
          const id = await rpc('car_carro_salvar', { p_tenant: st.rev.id, p, p_carro: c ? c.id : null });
          toast('Carro salvo.');
          const lista = await rpc('car_estoque', { p_tenant: st.rev.id }); telaCarro(lista.find((x) => x.id === id));
        } }, c ? 'Salvar alterações' : 'Cadastrar carro') : null));
    if (c) $app.append(await blocoFotos(c), await blocoChecklist(c));
  }

  // ---------- fotos (vão para a vitrine) ----------
  async function comprimir(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => err(new Error('Não consegui ler a foto.')); i.src = url; });
      for (const [lado, q] of [[1600, 0.82], [1280, 0.75], [960, 0.7]]) {
        const esc = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * esc); cv.height = Math.round(img.naturalHeight * esc);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', q));
        if (b && b.size < 1000000) return b;
      }
      throw new Error('Foto grande demais.');
    } finally { URL.revokeObjectURL(url); }
  }
  async function blocoFotos(c) {
    const fotos = await rpc('car_fotos', { p_carro: c.id });
    const inp = h('input', { type: 'file', accept: 'image/*', multiple: true });
    const enviar = h('button', { class: 'sec', style: 'margin-top:8px', onclick: async () => {
      if (!inp.files.length) return toast('Escolha as fotos.');
      enviar.disabled = true; let n = 0;
      for (const f of [...inp.files].slice(0, 20)) {
        try {
          const nome = c.id + '/' + Date.now() + '-' + n + '.jpg';
          const up = await SB.storage.from('a8car-fotos').upload(nome, await comprimir(f), { contentType: 'image/jpeg', upsert: false });
          if (up.error) throw up.error;
          await rpc('car_foto_salvar', { p_carro: c.id, p_url: SB.storage.from('a8car-fotos').getPublicUrl(nome).data.publicUrl, p_publica: true });
          n++; enviar.textContent = 'Enviando… ' + n;
        } catch (e) { erro(e); }
      }
      toast(n + ' foto(s) enviada(s).'); const l = await rpc('car_estoque', { p_tenant: st.rev.id }); telaCarro(l.find((x) => x.id === c.id));
    } }, 'Enviar fotos');
    const grade = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px' },
      fotos.map((f, i) => h('div', null,
        h('div', { style: 'height:72px;border-radius:8px;background:#202026 center/cover no-repeat;background-image:url("' + encodeURI(f.caminho) + '")' + (i === 0 ? ';outline:2px solid var(--a8-primaria)' : '') }),
        h('div', { class: 'row', style: 'gap:4px;margin-top:4px' },
          i ? h('button', { class: 'sec', style: 'padding:4px;font-size:11px', onclick: async () => { await rpc('car_foto_capa', { p_foto: f.id }); telaCarro(c); } }, 'Capa') : h('span', { class: 'pill ok', style: 'text-align:center' }, 'capa'),
          h('button', { class: 'dan', style: 'padding:4px;font-size:11px', onclick: async () => { if (!confirmar('Remover esta foto?')) return; await rpc('car_foto_remover', { p_foto: f.id }); telaCarro(c); } }, 'Tirar')))));
    return h('div', null, h('h3', null, 'Fotos (' + fotos.length + ')'),
      h('div', { class: 'card' }, fotos.length ? grade : h('p', { class: 'mu' }, 'Sem fotos. A primeira vira a capa na vitrine. Dica: frente, traseira, laterais, painel, bancos e motor.'),
        h('div', { style: 'margin-top:10px' }, inp), enviar));
  }

  async function blocoChecklist(c) {
    const ck = await rpc('car_checklist', { p_carro: c.id });
    const okPorta = (n) => ck.antifraude.some((a) => a.porta === n && a.resultado === 'ok');
    const docs = c.origem === 'consignado' ? DOCS_CONSIG : DOCS_PROPRIO;
    const marcar = async (item, valor) => { await rpc('car_check_marcar', { p_carro: c.id, p_item: item, p_valor: valor }); toast('Registrado.'); telaCarro(c); };
    const pode = gestao();
    const varejo = h('input', { type: 'checkbox', checked: c.canal_varejo, style: 'width:auto' });
    const atacado = h('input', { type: 'checkbox', checked: c.canal_atacado, style: 'width:auto' });
    const pAtac = h('input', { inputmode: 'numeric', value: c.preco_atacado != null ? String(c.preco_atacado) : '', placeholder: 'preço para lojistas' });
    const faltam = [!(PORTAS.every((_, i) => okPorta(i + 1))) && 'antifraude', ck.laudo !== 'aprovado' && 'laudo', !docs.every(([k]) => ck.documentos.includes(k)) && 'documentos'].filter(Boolean);
    return h('div', null,
      h('h3', null, 'Antifraude — 5 portas'),
      h('div', { class: 'card' }, PORTAS.map((p, i) => h('div', { class: 'row', style: 'margin:6px 0' },
        h('span', null, (i + 1) + '. ' + p),
        okPorta(i + 1) ? h('span', { class: 'pill ok', style: 'flex:0' }, 'ok')
          : pode ? h('div', { class: 'row', style: 'flex:0' },
            h('button', { class: 'sec', onclick: () => marcar('antifraude', (i + 1) + ':ok') }, 'Ok'),
            h('button', { class: 'dan', onclick: () => marcar('antifraude', (i + 1) + ':pendencia') }, 'Pendência')) : h('span', { class: 'pill', style: 'flex:0' }, 'falta')))),
      h('h3', null, 'Laudo cautelar'),
      h('div', { class: 'card row' }, h('span', null, ck.laudo ? 'Parecer: ' + ck.laudo : 'Sem laudo ainda'),
        pode && ck.laudo !== 'aprovado' ? h('button', { class: 'sec', style: 'flex:0', onclick: () => marcar('laudo', 'aprovado') }, 'Laudo aprovado') : null,
        pode && !ck.laudo ? h('button', { class: 'dan', style: 'flex:0', onclick: () => marcar('laudo', 'reprovado') }, 'Reprovado') : null),
      h('h3', null, 'Documentos conferidos'),
      h('div', { class: 'card' }, docs.map(([k, l]) => h('div', { class: 'row', style: 'margin:6px 0' }, h('span', null, l),
        ck.documentos.includes(k) ? h('span', { class: 'pill ok', style: 'flex:0' }, 'conferido')
          : pode ? h('button', { class: 'sec', style: 'flex:0', onclick: () => marcar('documento', k) }, 'Conferi') : h('span', { class: 'pill', style: 'flex:0' }, 'falta')))),
      pode ? h('div', null, h('h3', null, 'Onde vender'),
        h('div', { class: 'card' },
          h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--tx)' }, varejo, 'Varejo — vitrine da loja'),
          h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--tx)' }, atacado, 'Atacado — rede de lojistas'),
          campo('Preço de atacado (R$)', pAtac),
          h('button', { class: 'sec', style: 'margin-top:10px', onclick: async () => {
            await rpc('car_carro_salvar', { p_tenant: st.rev.id, p_carro: c.id, p: { canal_varejo: varejo.checked, canal_atacado: atacado.checked, preco_atacado: so(pAtac.value) } });
            toast('Canais salvos.'); const l = await rpc('car_estoque', { p_tenant: st.rev.id }); telaCarro(l.find((x) => x.id === c.id));
          } }, 'Salvar canais')),
        h('h3', null, 'Andamento'),
        h('div', { class: 'card' },
          faltam.length && !['publicado', 'vendido'].includes(c.status) ? h('p', { class: 'mu' }, 'Para publicar ainda falta: ' + faltam.join(', ') + '. O sistema não deixa publicar sem isso.') : null,
          h('div', { class: 'row' },
            !['publicado', 'vendido'].includes(c.status) ? h('button', { class: 'pri', onclick: async () => { await rpc('car_status', { p_carro: c.id, p_status: 'publicado' }); toast('Publicado!'); ir('estoque'); } }, 'Publicar') : null,
            c.status === 'publicado' && c.canal_atacado ? h('button', { class: 'pri', onclick: () => telaRepasseNovo(c) }, 'Mandar para repasse') : null,
            c.status === 'publicado' ? h('button', { class: 'sec', onclick: async () => { await rpc('car_status', { p_carro: c.id, p_status: 'reservado' }); toast('Reservado.'); ir('estoque'); } }, 'Reservar') : null,
            ['publicado', 'reservado'].includes(c.status) ? h('button', { class: 'sec', onclick: async () => { if (!confirmar('Marcar como vendido?')) return; await rpc('car_status', { p_carro: c.id, p_status: 'vendido' }); toast('Vendido!'); ir('estoque'); } }, 'Vendido') : null,
            c.origem === 'consignado' && !['vendido', 'devolvido'].includes(c.status) ? h('button', { class: 'dan', onclick: async () => { if (!confirmar('Devolver o carro ao dono?')) return; await rpc('car_status', { p_carro: c.id, p_status: 'devolvido' }); ir('estoque'); } }, 'Devolver') : null))) : null);
  }
  // confirmação dentro da página (sem janelas do navegador)
  let _confirmado = null;
  function confirmar(msg) { if (_confirmado === msg) { _confirmado = null; return true; } _confirmado = msg; toast(msg + ' Toque de novo para confirmar.'); setTimeout(() => { if (_confirmado === msg) _confirmado = null; }, 5000); return false; }

  // ---------- repasse entre lojistas (v1) ----------
  const REP = { aberta: 'Aberto', encerrada_vencedor: 'Vendido na rede', encerrada_abaixo_minimo: 'Abaixo do mínimo — decidir',
    aceita_pelo_dono: 'Oferta aceita', recusada_pelo_dono: 'Oferta recusada', sem_lances: 'Sem lances', cancelada: 'Cancelado' };
  const falta = (iso) => { const ms = new Date(iso) - Date.now(); if (ms <= 0) return 'encerrado';
    const hh = Math.floor(ms / 3600000), mm = Math.floor((ms % 3600000) / 60000); return (hh ? hh + 'h ' : '') + mm + 'min'; };

  // rascunho de anúncio feito no próprio aparelho (sem IA paga): o lojista revisa antes de usar
  function rascunhoAnuncio(c) {
    const partes = [c.marca + ' ' + c.modelo + (c.versao ? ' ' + c.versao : ''), c.ano_modelo, c.km != null ? km(c.km) : null, c.cor, c.cambio, c.combustivel].filter(Boolean);
    return partes.join(' · ') + '.\nCarro conferido nas 5 portas do antifraude e com laudo cautelar aprovado. ' +
      'Repasse no estado em que se encontra, com o checklist de avarias e as fotos do anúncio. Documentação em dia para transferência.';
  }

  async function telaRepasseNovo(c) {
    limpa();
    let sug = null;
    try { sug = await rpc('car_repasse_sugestao', { p_carro: c.id }); } catch (e) { sug = null; }
    const horas = h('select', null, [['24', '24 horas (leilão)'], ['12', '12 horas'], ['4', '4 horas'], ['1', '1 hora']].map(([v, t]) => h('option', { value: v }, t)));
    const ini = h('input', { inputmode: 'numeric', placeholder: 'lance inicial', value: sug && sug.sugestao_inicial ? String(sug.sugestao_inicial) : '' });
    const cj = h('input', { inputmode: 'numeric', placeholder: 'opcional', value: '' });
    const texto = h('textarea', { rows: '5' }); texto.value = rascunhoAnuncio(c);
    $app.append(h('button', { class: 'sec', onclick: () => telaCarro(c) }, '← Carro'),
      h('h2', null, 'Mandar para repasse'),
      h('p', { class: 'mu' }, c.marca + ' ' + c.modelo + ' · só lojistas com CNPJ verificado da rede A8 Car veem e dão lance.'),
      h('div', { class: 'card' }, h('h3', null, 'Preço sugerido'),
        sug ? h('div', null,
          h('div', { class: 'row' }, h('span', null, 'FIPE no cadastro'), h('b', { style: 'flex:0;white-space:nowrap' }, brl(sug.fipe))),
          h('div', { class: 'row' }, h('span', null, 'Média da rede (' + (sug.amostras_rede || 0) + ' repasses)'), h('b', { style: 'flex:0;white-space:nowrap' }, brl(sug.media_rede))),
          h('div', { class: 'row' }, h('span', null, 'Seu preço mínimo'), h('b', { style: 'flex:0;white-space:nowrap' }, brl(sug.preco_minimo))),
          h('p', { class: 'mu' }, 'Base: ' + sug.base + '. ' + sug.aviso))
          : h('p', { class: 'mu' }, 'Sem sugestão agora. Defina você o lance inicial.')),
      h('div', { class: 'card' },
        campo('Duração', horas),
        h('div', { class: 'row' }, campo('Lance inicial (R$)', ini), campo('"Compre já" (R$)', cj)),
        h('p', { class: 'mu' }, 'Se ninguém chegar ao seu preço mínimo, você tem 24h para aceitar ou recusar a maior oferta. Cada lance fica registrado para sempre.'),
        campo('Texto do anúncio (rascunho — revise)', texto),
        h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
          const id = await rpc('car_repasse_abrir', { p_carro: c.id, p_horas: Number(horas.value), p_preco_inicial: so(ini.value) ? Number(so(ini.value)) : null,
            p_compre_ja: so(cj.value) ? Number(so(cj.value)) : null, p_incremento: null });
          toast('Repasse aberto na rede.'); if (id) ir('repasse');
        } }, 'Abrir repasse')));
  }

  async function telaRepasse() {
    const lista = await rpc('car_repasse_minhas', { p_tenant: st.rev.id });
    $app.append(h('h2', null, 'Repasse — seus carros na rede'),
      h('p', { class: 'mu' }, 'Para mandar um carro: Estoque › carro publicado no atacado › "Mandar para repasse".'));
    if (!lista.length) $app.append(h('div', { class: 'card mu' }, 'Nenhum repasse ainda.'));
    lista.forEach((r) => {
      const acoes = h('div', { class: 'row', style: 'margin-top:8px' });
      if (r.status === 'encerrada_abaixo_minimo' && r.prazo_dono_ate && new Date(r.prazo_dono_ate) > new Date()) {
        acoes.append(h('button', { class: 'pri', onclick: async () => { await rpc('car_repasse_responder', { p_disputa: r.id, p_aceita: true }); toast('Oferta aceita.'); ir('repasse'); } }, 'Aceitar ' + brl(r.valor_final)),
          h('button', { class: 'dan', onclick: async () => { await rpc('car_repasse_responder', { p_disputa: r.id, p_aceita: false }); toast('Oferta recusada. O carro volta ao estoque.'); ir('repasse'); } }, 'Recusar'));
      }
      if (['encerrada_vencedor', 'aceita_pelo_dono'].includes(r.status) && !r.fechada_em) {
        acoes.append(h('button', { class: 'pri', onclick: async () => {
          if (!confirmar('Fechar o repasse com ' + (r.vencedor || 'o comprador') + ' por ' + brl(r.valor_final) + '?')) return;
          const f = await rpc('car_repasse_fechar', { p_disputa: r.id });
          limpa(); $app.append(h('h2', null, 'Repasse fechado'), h('div', { class: 'card' }, h('p', null, 'Venda registrada no atacado. O que falta:'),
            h('ul', null, (f.pendencias || []).map((x) => h('li', null, x)))), h('button', { class: 'sec', onclick: () => ir('repasse') }, '← Repasse'));
        } }, 'Fechar repasse'));
      }
      acoes.append(h('button', { class: 'sec', onclick: () => telaHistorico(r.id, r.carro) }, 'Lances (' + r.total_lances + ')'));
      $app.append(h('div', { class: 'card' },
        h('div', { class: 'row' }, h('b', null, r.carro + (r.ano ? ' ' + r.ano : '')), h('span', { class: 'pill' + (r.status === 'aberta' ? ' ok' : ''), style: 'flex:0;white-space:nowrap' }, REP[r.status] || r.status)),
        h('div', { class: 'mu' }, r.status === 'aberta' ? 'Termina em ' + falta(r.fim) : 'Encerrou ' + data(r.fim)),
        h('div', null, 'Maior lance ', h('b', null, brl(r.maior_lance)), r.compre_ja ? h('span', { class: 'mu' }, ' · compre já ' + brl(r.compre_ja)) : null,
          r.vencedor ? h('span', { class: 'mu' }, ' · comprador: ' + r.vencedor) : null, r.fechada_em ? h('span', { class: 'pill ok', style: 'margin-left:6px' }, 'fechado') : null),
        acoes));
    });
  }

  async function telaHistorico(id, nome) {
    const hist = await rpc('car_repasse_historico', { p_disputa: id });
    limpa(); $app.append(h('button', { class: 'sec', onclick: () => ir(st.aba === 'rede' ? 'rede' : 'repasse') }, '← Voltar'),
      h('h2', null, 'Lances — ' + nome), h('p', { class: 'mu' }, 'Registro permanente: nenhum lance pode ser alterado ou apagado.'));
    if (!hist.length) $app.append(h('div', { class: 'card mu' }, 'Nenhum lance ainda.'));
    hist.forEach((x) => $app.append(h('div', { class: 'card row' }, h('span', null, x.rotulo), h('b', { style: 'flex:0;white-space:nowrap' }, brl(x.valor)), h('span', { class: 'mu', style: 'flex:0;white-space:nowrap' }, data(x.criado_em)))));
  }

  async function telaRede() {
    const eu = await rpc('car_meu_lojista', {});
    $app.append(h('h2', null, 'Rede de repasse'));
    if (!eu) {
      const cnpj = h('input', { inputmode: 'numeric', placeholder: 'só números' }), razao = h('input', { placeholder: 'razão social', value: st.rev ? st.rev.nome : '' });
      const cid = h('input', { placeholder: 'Araraquara' }), uf = h('input', { placeholder: 'SP', maxlength: '2' });
      return $app.append(h('div', { class: 'card' }, h('h3', null, 'Cadastrar sua loja na rede'),
        h('p', { class: 'mu' }, 'A rede é só entre empresas: entram lojas com CNPJ verificado pela A8. Ao enviar, você aceita o regulamento da rede.'),
        campo('CNPJ', cnpj), campo('Razão social', razao), h('div', { class: 'row' }, campo('Cidade', cid), campo('UF', uf)),
        h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => { await rpc('car_lojista_cadastro', { p_cnpj: so(cnpj.value), p_razao: razao.value.trim(), p_cidade: cid.value.trim(), p_uf: uf.value.trim() }); toast('Cadastro enviado para verificação.'); ir('rede'); } }, 'Enviar cadastro')));
    }
    if (eu.status !== 'aprovado') return $app.append(h('div', { class: 'card' }, h('b', null, eu.razao_social), h('p', { class: 'mu' }, eu.status === 'pendente' ? 'Cadastro em verificação pela A8. Você recebe acesso aos repasses quando o CNPJ for aprovado.' : 'Cadastro bloqueado na rede. Fale com a A8.')));
    const lista = await rpc('car_rede', {});
    $app.append(h('p', { class: 'mu' }, eu.razao_social + ' · ' + lista.length + ' carros em repasse agora'));
    if (!lista.length) $app.append(h('div', { class: 'card mu' }, 'Nenhum carro em repasse agora.'));
    lista.forEach((r) => {
      const v = h('input', { inputmode: 'numeric', placeholder: 'mín. ' + brl(r.proximo_minimo) });
      $app.append(h('div', { class: 'card' },
        r.fotos && r.fotos.length ? h('div', { class: 'capa', style: 'background-image:url("' + encodeURI(r.fotos[0]) + '")' }) : null,
        h('div', { class: 'row' }, h('b', null, r.carro + (r.ano ? ' ' + r.ano : '')), h('span', { class: 'pill ok', style: 'flex:0;white-space:nowrap' }, falta(r.fim))),
        h('div', { class: 'mu' }, [km(r.km), r.cor, r.cambio, r.cidade && r.cidade + '/' + r.uf, r.revenda].filter(Boolean).join(' · ')),
        r.laudo ? h('div', { class: 'mu' }, 'Laudo: ' + r.laudo) : null,
        h('div', null, 'Maior lance ', h('b', null, brl(r.maior_lance)), ' · ' + r.total_lances + ' lances', r.compre_ja ? h('span', null, ' · compre já ', h('b', null, brl(r.compre_ja))) : null),
        r.minha ? h('p', { class: 'mu' }, 'Este carro é da sua revenda.') : h('div', { class: 'row', style: 'margin-top:8px' }, v,
          h('button', { class: 'pri', style: 'flex:0', onclick: async () => {
            const n = Number(so(v.value)); if (!n) return toast('Digite o valor do lance.');
            if (!confirmar('Dar lance de ' + brl(n) + '? Lance não pode ser desfeito.')) return;
            const x = await rpc('car_repasse_lance', { p_disputa: r.id, p_valor: n }); toast(x && x.prorrogada ? 'Lance dado. Prazo prorrogado 2 min.' : 'Lance dado.'); ir('rede');
          } }, 'Dar lance'),
          r.compre_ja ? h('button', { class: 'sec', style: 'flex:0', onclick: async () => {
            if (!confirmar('Comprar já por ' + brl(r.compre_ja) + '? Fecha na hora.')) return;
            await rpc('car_repasse_comprar', { p_disputa: r.id }); toast('Comprado! A revenda vai fechar o repasse com você.'); ir('rede');
          } }, 'Compre já') : null),
        h('button', { class: 'sec', style: 'margin-top:8px', onclick: () => telaHistorico(r.id, r.carro) }, 'Ver lances')));
    });
  }

  // ---------- leads ----------
  async function telaLeads() {
    const leads = await rpc('car_leads', { p_tenant: st.rev.id });
    $app.append(h('h2', null, 'Leads — quem quer vender o carro'),
      h('p', { class: 'mu' }, 'Chegam pelo formulário da vitrine, já com o aceite de contato registrado.'));
    if (!leads.length) $app.append(h('div', { class: 'card mu' }, 'Nenhum lead ainda. Divulgue o link da vitrine.'));
    leads.forEach((l) => {
      const s = h('select', { onchange: async () => { await rpc('car_lead_status', { p_lead: l.id, p_status: s.value }); toast('Atualizado.'); } },
        Object.entries(LEAD).map(([k, t]) => h('option', { value: k, selected: k === l.status }, t)));
      $app.append(h('div', { class: 'card' },
        h('div', { class: 'row' }, h('b', null, l.primeiro_nome || 'Sem nome'), h('span', { class: 'mu', style: 'flex:0;white-space:nowrap' }, data(l.criado_em))),
        h('div', { class: 'mu' }, [l.marca_modelo, l.ano, km(l.km), l.placa].filter(Boolean).join(' · ')),
        h('div', { class: 'row', style: 'margin-top:8px' }, s,
          l.whatsapp ? h('a', { class: 'pill ok', style: 'flex:0;padding:8px 12px;text-decoration:none', target: '_blank', rel: 'noopener', href: 'https://wa.me/55' + so(l.whatsapp).replace(/^55/, '') }, 'WhatsApp') : null)));
    });
  }

  // ---------- vitrine ----------
  function telaVitrine() {
    const url = location.origin + '/app/car/vitrine.html?r=' + encodeURIComponent(st.rev.slug);
    $app.append(h('h2', null, 'Vitrine da revenda'),
      h('div', { class: 'card' }, h('p', null, 'Este é o link público da sua loja. Mostra só os carros publicados no varejo, sem placa e sem preço mínimo, e tem o formulário "quero vender meu carro".'),
        h('input', { value: url, readonly: true, onclick: (e) => e.target.select() }),
        h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', { class: 'pri', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch (e) { toast('Copie o link acima.'); } } }, 'Copiar link'),
          h('a', { class: 'sec', style: 'text-align:center;padding:11px;border-radius:10px;text-decoration:none;color:var(--tx);background:#24242a', href: url, target: '_blank', rel: 'noopener' }, 'Abrir vitrine'))));
  }

  // ---------- equipe ----------
  async function telaEquipe() {
    const eq = await rpc('car_equipe', { p_tenant: st.rev.id });
    $app.append(h('h2', null, 'Equipe'));
    eq.membros.forEach((m) => $app.append(h('div', { class: 'card row' }, h('span', null, m.email), h('span', { class: 'pill', style: 'flex:0;white-space:nowrap' }, PAPEL[m.papel] || m.papel))));
    if (eq.convites.length) { $app.append(h('h3', null, 'Convites aguardando cadastro')); eq.convites.forEach((c) => $app.append(h('div', { class: 'card row mu' }, h('span', null, c.email), h('span', { style: 'flex:0;white-space:nowrap' }, PAPEL[c.papel])))); }
    const em = h('input', { type: 'email', placeholder: 'email da pessoa' });
    const pp = h('select', null, h('option', { value: 'vendedor' }, PAPEL.vendedor), dono() ? h('option', { value: 'gestor_unidade' }, PAPEL.gestor_unidade) : null, dono() ? h('option', { value: 'admin_tenant' }, PAPEL.admin_tenant) : null);
    $app.append(h('div', { class: 'card' }, h('h3', null, 'Convidar'), h('p', { class: 'mu' }, 'A pessoa cria a conta no app com este e-mail. Vendedor não vê custo nem preço mínimo.'),
      campo('E-mail', em), campo('Papel', pp),
      h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => { const s = await rpc('car_convidar', { p_tenant: st.rev.id, p_email: em.value.trim(), p_papel: pp.value }); toast(s); ir('equipe'); } }, 'Enviar convite')));
  }

  SB.auth.onAuthStateChange((ev) => {
    if (ev !== 'PASSWORD_RECOVERY') return;
    limpa(); $tabs.hidden = true;
    const se = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'mínimo 8 caracteres' });
    $app.append(h('h2', null, 'Nova senha'), h('div', { class: 'card' }, campo('Nova senha', se),
      h('button', { class: 'pri', style: 'margin-top:12px', onclick: async () => {
        if (se.value.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.');
        const r = await SB.auth.updateUser({ password: se.value }); if (r.error) return erro(r.error); toast('Senha alterada.'); iniciar();
      } }, 'Salvar senha')));
  });
  iniciar();
})();
