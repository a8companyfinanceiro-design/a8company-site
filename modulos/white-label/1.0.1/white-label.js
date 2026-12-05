/* Módulo A8 White Label v1.0.1 — o app veste a marca do cliente (logo + cores) sozinho.
   Versão central: melhoria feita aqui chega em todo app que usa /latest/.
   Para travar numa versão estável, use /modulos/white-label/1.0.0/white-label.js.

   Uso (qualquer app, sem framework):
     <script src="https://a8company.com.br/modulos/white-label/latest/white-label.js"></script>
     A8WhiteLabel.aplicar({ cor_primaria:'#1E88E5', logo_url:'...', nome_exibicao:'Cliente' }, document.documentElement);
   Com o banco do Hub (mesmo Supabase):
     A8WhiteLabel.carregar(supabase, empresaId).then(m => A8WhiteLabel.aplicar(m));
   Variáveis criadas no alvo: --a8-primaria, --a8-texto-primaria, --a8-secundaria
   e, para apps shadcn: --primary/--primary-foreground/--ring (formato 'hex' ou 'hsl').
   Elementos com [data-a8-logo] recebem o logo; [data-a8-nome] recebem o nome.
   Não grava nada no navegador. */
(function (g) {
  'use strict';
  var VERSAO = '1.0.1';
  var PADRAO = '#4DFF3B';
  var HEX = /^#?([0-9a-f]{6})$/i;

  function hex(h) {
    var m = HEX.exec(String(h == null ? '' : h).trim());
    return m ? '#' + m[1].toUpperCase() : null;
  }
  function luminancia(h) {
    var v = hex(h); if (!v) return 0;
    var c = [1, 3, 5].map(function (i) {
      var x = parseInt(v.slice(i, i + 2), 16) / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function textoSobre(h) {
    var l = luminancia(h);
    return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000000' : '#FFFFFF';
  }
  function corPrincipal(m) {
    m = m || {};
    if (hex(m.cor_primaria)) return hex(m.cor_primaria);
    var cs = m.cores_logo || [];
    for (var i = 0; i < cs.length; i++) if (hex(cs[i])) return hex(cs[i]);
    return PADRAO;
  }
  function hsl(h) {
    var v = hex(h) || PADRAO;
    var r = parseInt(v.slice(1, 3), 16) / 255, gr = parseInt(v.slice(3, 5), 16) / 255, b = parseInt(v.slice(5, 7), 16) / 255;
    var mx = Math.max(r, gr, b), mn = Math.min(r, gr, b), l = (mx + mn) / 2, s = 0, hh = 0, d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      hh = mx === r ? (gr - b) / d + (gr < b ? 6 : 0) : mx === gr ? (b - r) / d + 2 : (r - gr) / d + 4;
      hh *= 60;
    }
    return Math.round(hh) + ' ' + Math.round(s * 100) + '% ' + Math.round(l * 100) + '%';
  }
  function urlSegura(u) {
    if (u == null || String(u).trim() === '') return null; /* 1.0.1: sem logo = sem imagem quebrada */
    try { var x = new URL(String(u), location.href); return x.protocol === 'https:' || x.protocol === 'http:' || x.protocol === 'data:' ? x.href : null; }
    catch (e) { return null; }
  }
  function tema(m, formato) {
    var p = corPrincipal(m), t = textoSobre(p), s = hex(m && m.cor_secundaria) || p;
    var f = formato === 'hsl' ? hsl : function (x) { return x; };
    return {
      '--a8-primaria': p, '--a8-texto-primaria': t, '--a8-secundaria': s,
      '--primary': f(p), '--primary-foreground': f(t), '--ring': f(p)
    };
  }
  function aplicar(m, alvo, opcoes) {
    opcoes = opcoes || {};
    alvo = alvo || document.documentElement;
    if (typeof alvo === 'string') alvo = document.querySelector(alvo);
    if (!alvo) return null;
    var vars = tema(m, opcoes.formato);
    Object.keys(vars).forEach(function (k) {
      if (opcoes.soA8 && k.indexOf('--a8-') !== 0) return;
      alvo.style.setProperty(k, vars[k]);
    });
    var logo = m && urlSegura(m.logo_url);
    alvo.querySelectorAll('[data-a8-logo]').forEach(function (el) {
      if (logo) { el.setAttribute('src', logo); el.removeAttribute('hidden'); } else el.setAttribute('hidden', '');
      if (m && m.nome_exibicao) el.setAttribute('alt', String(m.nome_exibicao));
    });
    alvo.querySelectorAll('[data-a8-nome]').forEach(function (el) {
      if (m && m.nome_exibicao) el.textContent = String(m.nome_exibicao); /* textContent: sem injeção de HTML */
    });
    return vars;
  }
  function carregar(supabase, empresaId) {
    if (!supabase || !empresaId) return Promise.resolve(null);
    return supabase.from('a8_marca')
      .select('nome_exibicao,logo_url,cor_primaria,cor_secundaria,cores_logo')
      .eq('empresa_id', empresaId).maybeSingle()
      .then(function (r) { return r && r.data ? r.data : null; }, function () { return null; });
  }

  g.A8WhiteLabel = { versao: VERSAO, hex: hex, luminancia: luminancia, textoSobre: textoSobre, corPrincipal: corPrincipal, hsl: hsl, tema: tema, aplicar: aplicar, carregar: carregar };
})(typeof window !== 'undefined' ? window : globalThis);
