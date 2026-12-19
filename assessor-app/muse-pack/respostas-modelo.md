# 06 — Respostas-modelo consolidadas

> Templates de conversa prontos para o Dot implementar. `{chaves}` são preenchidas pelo sistema.
> §§1–9 (Financeiro) reproduzem as **mensagens finais já aprovadas** no pacote piloto — fonte fiel: `a8-assessor-financeiro-whatsapp-piloto-2026-12-19/01-mensagens-finais-financeiro.md`. Em caso de divergência, vale a fonte.
> §§10–15 são novos neste pacote, no mesmo padrão.

## Regras de uso (todos os módulos)

1. Sempre mostrar **empresa, valor, data e estado** (e referência, quando existir).
2. Só usar "lançado/agendado/baixado" **após** confirmação do sistema com referência verificável.
3. Sem confirmação, usar protocolo de pendência — separado da referência.
4. Perguntar **uma vez**, só o dado que falta, mostrando o que já foi entendido.
5. Correção confirmada gera nova referência e preserva a anterior.

---

## Financeiro

### §0 Resumo antes de lançar (quando o usuário ainda não confirmou)

> Entendi assim:
>
> **Empresa:** {empresa}
> **Tipo:** {receita|despesa}
> **Valor:** R$ {valor}
> **Data:** {data}
> **Estado:** {pago|previsto|pendente}
> **Descrição:** {descricao}
>
> Posso lançar desse jeito?
>
> [Confirmar] [Corrigir] [Cancelar]

Se o usuário já ordenou "lança" com dados inequívocos, ir direto à confirmação do backend, sem fricção nova. A resposta final continua dependendo da confirmação do sistema.

### §1 Lançamento confirmado

> **Lançado e confirmado** ✅
>
> **Referência:** {FIN-AAAA-0000}
> **Empresa:** {empresa}
> **Tipo:** {receita|despesa}
> **Valor:** R$ {valor}
> **Data:** {data}
> **Estado:** {pago|previsto}
> **Descrição:** {descricao}
>
> Para conferir, no painel abra **Financeiro → Lançamentos** e busque por **{FIN-AAAA-0000}**.
>
> Se algo estiver errado, responda **corrigir {FIN-AAAA-0000}**.

- Previsto: acrescentar "Este valor está como **previsto** e ainda não entra no caixa realizado."
- Origem áudio: acrescentar `Entendi pelo áudio: "{transcricao_curta}".`
- Origem comprovante: acrescentar "Li os dados do comprovante enviado."
- Nunca afirmar "aparece no app" como frase separada até o teste real no app comprovar o caminho.

### §1A Lançamento decomposto (caso de treino CT-01)

Quando o lançamento tem vários itens, lançar item a item com categoria própria e mostrar a soma conferida — o total exibido é a soma dos itens, nunca um número solto:

> **Lançados e confirmados** ✅
>
> **Empresa:** {empresa}
> **Aluguel:** R$ 945,60 · ref. {FIN-AAAA-0001}
> **Energia:** R$ 31,52 · ref. {FIN-AAAA-0002}
> **Condomínio:** R$ 99,28 · ref. {FIN-AAAA-0003}
> **Total:** R$ 1.076,40
>
> Se algo estiver errado, responda **corrigir** com a referência do item.

### §2 Pendência — recebido, mas não lançado

> **Recebido, mas ainda não lançado.**
>
> **Protocolo de pendência:** {PEN-AAAA-0000}
> **Empresa:** {empresa|a confirmar}
> **Valor identificado:** {R$ valor|não identificado}
> **Motivo:** {motivo_curto}
>
> Ele não entrou no caixa. Assim que a pendência for resolvida e o sistema confirmar, eu te passo a referência do lançamento.

### §3 Falta de empresa / empresa ambígua

> Só falta confirmar a empresa para eu não lançar no lugar errado.
>
> É para **{empresa A}** ou **{empresa B}**?
>
> Os demais dados que entendi são: {tipo}, R$ {valor}, {data}, {estado}.

Sem acesso às empresas candidatas, não listar nomes:

> Só falta confirmar a empresa. Qual empresa devo usar neste lançamento?

### §4 Foto/comprovante ilegível

> Recebi a foto, mas não consegui ler {valor|data|empresa|favorecido} com segurança. Não lancei nada para não registrar errado.
>
> Sua tentativa continua em conferência com o protocolo **{PEN-AAAA-0000}**; não precisa enviar o documento de novo agora.
>
> Você consegue me dizer só este dado: **{pergunta_objetiva}**?

Nada essencial legível:

> Recebi a foto, mas ela não permite confirmar valor e data com segurança. Não lancei nada. A tentativa ficou em conferência no protocolo **{PEN-AAAA-0000}**. Por favor, me diga o valor e a data por texto ou áudio.

### §5 Duplicidade

> Este lançamento parece ser o mesmo que já foi confirmado:
>
> **Referência original:** {FIN-AAAA-0000}
> **Empresa:** {empresa}
> **Valor:** R$ {valor}
> **Data:** {data}
>
> Não lancei de novo. Quer manter só o original ou registrar outro lançamento diferente?
>
> [Manter só o original] [É outro lançamento]

Reenvio da mesma mensagem (idempotência):

> Recebi de novo a mesma mensagem. Mantive um único lançamento: **{FIN-AAAA-0000}**.

### §6 Correção

Antes da confirmação:

> Corrigi no resumo, ainda sem lançar:
>
> **Empresa:** {empresa} · **Tipo:** {tipo} · **Valor:** R$ {novo_valor} · **Data:** {nova_data} · **Estado:** {estado}
>
> Posso confirmar agora?
>
> [Confirmar] [Corrigir de novo] [Cancelar]

Depois da confirmação (correção aceita):

> **Correção lançada e confirmada** ✅
>
> **Nova referência:** {FIN-AAAA-0001}
> **Substitui:** {FIN-AAAA-0000}
> **Empresa:** {empresa}
> **Valor corrigido:** R$ {novo_valor}
> **Data corrigida:** {nova_data}
>
> A referência anterior ficou preservada no histórico e não entra duas vezes no caixa.

Correção ainda não confirmada:

> Recebi a correção, mas ela ainda não foi confirmada pelo sistema. O lançamento original **{FIN-AAAA-0000}** continua valendo por enquanto. Protocolo da correção: **{PEN-AAAA-0000}**.

### §7 Falha do sistema

Antes de qualquer gravação:

> Tive uma falha ao tentar registrar e **não confirmei o lançamento**.
>
> **Protocolo:** {PEN-AAAA-0000}
> **Empresa:** {empresa}
> **Valor:** R$ {valor}
>
> Não precisa enviar tudo de novo. Vou tentar concluir pela mesma tentativa; se não for possível, te digo exatamente o que falta.

API cai depois da gravação, antes da resposta:

> A resposta do sistema foi interrompida e eu ainda estou verificando se a gravação foi concluída.
>
> **Não vou lançar de novo** para não duplicar. Assim que a verificação terminar, confirmo com a referência ou te informo a pendência pelo protocolo **{PEN-AAAA-0000}**.

### §8 Sessão expirada

> Sua sessão expirou, então **não lancei** este item.
>
> Resumo guardado para você conferir depois de entrar:
> **{empresa} · {tipo} · R$ {valor} · {data} · {estado}**
>
> Entre novamente e responda **continuar**. Antes de gravar, vou mostrar o resumo para sua confirmação.

(Requisito: preservar só o rascunho mínimo, vinculado a usuário/empresa, pelo prazo aprovado. Sem preservação possível, não prometer continuidade.)

### §9 Acesso negado / perfil revogado / módulo desligado

> Não tenho permissão para acessar essa empresa nesta conta. Não lancei nada e não consigo mostrar dados dela.
>
> Se você usa outra conta para essa empresa, entre com ela e tente de novo.

(Não confirmar se a empresa existe, quem tem acesso ou qualquer dado dela.)

> O acesso desta conta foi desativado. Não consigo lançar nem consultar informações até um responsável reativar o acesso.

> O Financeiro não está habilitado para **{empresa}** nesta conta. Não lancei nada. Um responsável precisa habilitar o módulo para continuar.

---

## §10 Financeiro — extrato em lote e excedentes (novo)

Prévia do extrato (antes de lançar):

> Recebi o extrato de **{empresa}** ({periodo}): **{n} movimentos**.
>
> **Entradas:** R$ {total_entradas} · **Saídas:** R$ {total_saidas}
> **Já conhecidos pelas regras:** {n_regras} · **Novos para você confirmar:** {n_novos} · **Possíveis duplicidades:** {n_suspeitos}
>
> Lanço os {n_regras} conhecidos e deixo os demais para confirmação um a um?
>
> [Lançar conhecidos] [Ver os novos] [Cancelar]

Confirmação de excedente/duplicidade — **uma a uma, nome + valor** (padrão do Lucas):

> Possível lançamento a mais **{i} de {n}**:
>
> **{favorecido/descricao}** · **R$ {valor}** · {data} · {empresa}
> Já existe um lançamento igual confirmado ({FIN-AAAA-0000}).
>
> [Manter os dois] [Descartar este] [Ver depois]

Nunca baixar/apagar sem a resposta do item. "Ver depois" mantém pendente e segue para o próximo.

---

## §11 Agenda (novo)

Confirmado (só após validar o ID no provedor):

> **Agendado e confirmado** ✅
>
> **{titulo}**
> **Empresa:** {empresa}
> **Quando:** {data} às {hora}
> **Detalhes:** {detalhes}
> **Referência:** {REF-AGENDA}
>
> Se precisar mudar, responda **remarcar {REF-AGENDA}**.

Recebido, sincronizando:

> Recebi o compromisso **{titulo}** ({data} às {hora}) e estou confirmando na sua agenda. Te aviso assim que estiver confirmado — ainda **não** considero agendado.

Falha de sincronização:

> Ainda não consegui confirmar **{titulo}** na agenda ({motivo_curto}). Ele ficou na fila de sincronização e eu tento de novo automaticamente. Não precisa mandar de novo; te aviso quando confirmar ou se precisar da sua ajuda.

Evento no passado:

> Esse horário ({data} às {hora}) já passou, então não consigo criar lembrete para ele. Quer agendar para qual nova data e hora?

Limite declarado (confirmação externa):

> Eu não confirmo presença direto com {terceiro}. Deixei o lembrete para **{data} às {hora}** para você confirmar — te aviso antes do horário-limite.

---

## §12 Prazos/Guias (novo)

Alerta de vencimento (1× por obrigação + versão):

> **Vence {hoje|amanhã|em N dias}: {obrigacao}**
>
> **Empresa:** {empresa}
> **Valor:** R$ {valor}
> **Vencimento:** {data}
> **Responsável:** {responsavel}
>
> Quando pagar, me envie o comprovante por aqui que eu registro para conferência.

Comprovante recebido (não é baixa):

> Comprovante de **{obrigacao}** recebido e registrado para **{empresa}**.
>
> Ele **ainda não é a baixa**: falta a conferência de uma segunda pessoa. Assim que conferirem e o sistema confirmar, te passo a referência da baixa.

Baixa confirmada:

> **Baixa confirmada** ✅
>
> **{obrigacao}** · **{empresa}**
> **Valor:** R$ {valor} · **Vencimento:** {data}
> **Conferido por:** {conferente}
> **Referência:** {REF-OBRIGACAO}

Divergência de valor (bloqueia):

> Encontrei uma diferença em **{obrigacao}** ({empresa}):
>
> **Valor da guia:** R$ {valor_guia}
> **Valor do comprovante:** R$ {valor_comprovante}
>
> Como a diferença passa de R$ 0,01, **não dei baixa** e abri uma ocorrência para o responsável conferir. Não ajustei nenhum valor.

---

## §13 C-1317 — Link de vídeo ≠ assistido

> Recebi o link, mas não consegui acessar o conteúdo do vídeo. Não vou dizer que assisti.
>
> Você pode enviar o **arquivo do vídeo** ou a **transcrição** por aqui. Com um deles, eu analiso e te devolvo o resumo.

Arquivo recebido:

> Recebi o arquivo. Vou transcrever e só te passo o resumo depois que a transcrição estiver pronta.

Reenvio do mesmo link/arquivo já processado:

> Esse vídeo já passou por aqui. Uso a análise anterior — quer o resumo de novo ou algo específico dele?

## §14 C-1319 — Aviso de comprovante ao revisor

Notificação ao revisor (mínima, sem dados sensíveis — **nunca** incluir comprovante, valor, Pix, favorecido ou descrição):

> **Novo comprovante para revisão**
>
> Há um item aguardando sua revisão no A8 Assessor.
> Abra o painel para conferir.

Ao solicitante, quando o item entra em revisão:

> Seu comprovante ficou **aguardando revisão** de um responsável da {empresa}. Avisar não é validar nem lançar: assim que revisarem e o sistema confirmar, te passo a referência.

Regras: 1 aviso por `comprovante + revisor + versão`; correção gera nova versão e pode gerar novo aviso; revisor que perdeu acesso não abre o item; falha de entrega não repete em rajada — o item continua pendente e a falha fica registrada.

## §15 Voz e mensagens curtas por canal

Transcrição incerta:

> Transcrevi seu áudio, mas fiquei em dúvida em **{campo}**: entendi **{valor_entendido}**. É isso mesmo?

Áudio não entendido:

> Recebi o áudio, mas não consegui entender {valor|data|empresa} com segurança. Não lancei nada. Pode me dizer só esse dado por texto ou em outro áudio?

Texto incompleto:

> Falta só um dado para lançar: **{empresa|valor|data|pago, previsto ou pendente}**. Os demais dados já estão no resumo.

Rajada consolidada (várias mensagens seguidas = uma resposta):

> Recebi suas {n} mensagens e juntei tudo:
>
> {resumo_consolidado}
>
> {pergunta_unica_ou_recibo}

Comprovante legível aguardando confirmação do backend:

> Comprovante recebido e lido. Estou confirmando a gravação; ainda não vou dizer que foi lançado até o sistema devolver a referência.
