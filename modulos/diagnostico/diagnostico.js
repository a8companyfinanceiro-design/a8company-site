/* Módulo A8 Diagnóstico v1 — reaproveitável em qualquer site/sistema do grupo.
   Uso: <div id="a8-diag"></div><script src=".../diagnostico.js"></script>
        <script>A8Diagnostico.montar('#a8-diag',{marca:'A8 Company',whatsapp:'55...',pilares:[...],aoConcluir:fn})</script>
   Sem dado pessoal gravado no navegador. aoConcluir(resultado) é o gancho para CRM/API quando liberado. */
(function(){
var PADRAO={marca:'A8 Company',whatsapp:'',cor:'#39ff6a',
 opcoes:[['Não existe',0],['Existe, mas depende de mim',4],['Funciona com processo',7],['Funciona e é medido por número',10]],
 pilares:[
  ['gestao','Gestão','Metas, rotina de reunião e indicadores da empresa'],
  ['marketing','Marketing','Geração de clientes previsível (anúncio, redes, Google)'],
  ['comercial','Comercial','Atendimento rápido, funil de vendas e follow-up'],
  ['financeiro','Financeiro','Contas, fluxo de caixa e lucro por mês'],
  ['contabil','Contábil','Impostos e documentos em dia com o contador'],
  ['juridico','Jurídico','Contratos, termos e LGPD'],
  ['rh','RH','Contratação, ponto, treinamento e equipe'],
  ['tecnologia','Tecnologia','Sistemas, automação e dados integrados']]};
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function montar(sel,cfg){
 var c=Object.assign({},PADRAO,cfg||{}),el=document.querySelector(sel),notas={},i=0;
 var css='.a8d{max-width:640px;margin:0 auto;font-family:Inter,system-ui,sans-serif;color:#eee}.a8d .bar{height:6px;background:#222;border-radius:9px;margin-bottom:22px}.a8d .bar i{display:block;height:100%;background:'+c.cor+';border-radius:9px;transition:width .3s}.a8d h3{font:800 24px Montserrat,sans-serif;margin:4px 0}.a8d p{color:#aaa}.a8d button.o{display:block;width:100%;text-align:left;padding:14px 16px;margin:8px 0;border:1px solid #333;border-radius:12px;background:#15161a;color:#eee;font-size:15px;cursor:pointer}.a8d button.o:hover{border-color:'+c.cor+'}.a8d .lin{display:flex;align-items:center;gap:10px;margin:6px 0}.a8d .lin span{width:100px;font-size:14px}.a8d .lin b{flex:1;height:10px;background:#222;border-radius:9px;overflow:hidden}.a8d .lin b i{display:block;height:100%}.a8d .cta{display:inline-block;margin-top:18px;padding:14px 22px;border-radius:30px;background:'+c.cor+';color:#000;font-weight:700;text-decoration:none}.a8d .k{color:'+c.cor+';font-size:12px;letter-spacing:2px;text-transform:uppercase}';
 var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
 function passo(){
  if(i>=c.pilares.length)return fim();
  var p=c.pilares[i];
  el.innerHTML='<div class="a8d"><div class="bar"><i style="width:'+(i/c.pilares.length*100)+'%"></i></div><div class="k">Pilar '+(i+1)+' de '+c.pilares.length+'</div><h3>'+esc(p[1])+'</h3><p>'+esc(p[2])+'. Como está hoje na sua empresa?</p>'+c.opcoes.map(function(o,j){return '<button class="o" data-j="'+j+'">'+esc(o[0])+'</button>'}).join('')+'</div>';
  el.querySelectorAll('button.o').forEach(function(b){b.onclick=function(){notas[p[0]]=c.opcoes[+b.dataset.j][1];i++;passo()}});
 }
 function fim(){
  var tot=0,fraco=null;c.pilares.forEach(function(p){tot+=notas[p[0]];if(!fraco||notas[p[0]]<notas[fraco[0]])fraco=p});
  var media=Math.round(tot/c.pilares.length*10)/10;
  var nivel=media<4?'Empresa dependente do dono':media<7?'Empresa em estruturação':'Empresa pronta para escalar';
  var res={marca:c.marca,nota:media,nivel:nivel,pilar_fraco:fraco[1],notas:notas};
  var txt='Fiz o Diagnóstico '+c.marca+': nota '+media+'/10 ('+nivel+'). Pilar mais fraco: '+fraco[1]+'. Notas: '+c.pilares.map(function(p){return p[1]+' '+notas[p[0]]}).join(', ')+'. Quero o Raio-X completo.';
  el.innerHTML='<div class="a8d"><div class="k">Seu resultado</div><h3>Nota '+media+'/10 · '+esc(nivel)+'</h3><p>O pilar que mais trava o crescimento hoje é <b style="color:#fff">'+esc(fraco[1])+'</b>.</p>'+c.pilares.map(function(p){var n=notas[p[0]];return '<div class="lin"><span>'+esc(p[1])+'</span><b><i style="width:'+n*10+'%;background:'+(n<4?'#ff5a5a':n<7?'#ffc24a':c.cor)+'"></i></b><small>'+n+'</small></div>'}).join('')+'<p style="margin-top:16px">Receba o Raio-X completo, com o plano dos próximos 90 dias, falando com a equipe '+esc(c.marca)+'.</p>'+(c.whatsapp?'<a class="cta" target="_blank" rel="noopener" href="https://wa.me/'+c.whatsapp+'?text='+encodeURIComponent(txt)+'">Receber meu Raio-X no WhatsApp →</a>':'')+'</div>';
  if(typeof c.aoConcluir==='function'){try{c.aoConcluir(res)}catch(e){}}
  if(window.dataLayer)window.dataLayer.push({event:'a8_diagnostico_concluido',nota:media,pilar_fraco:fraco[0]});
  if(window.fbq)window.fbq('track','Lead',{content_name:'Diagnostico '+c.marca});
 }
 passo();
}
window.A8Diagnostico={montar:montar,padrao:PADRAO,versao:'1.0'};
})();
