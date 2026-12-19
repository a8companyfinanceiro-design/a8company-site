# 08 — Checklist de integração (Dot / ChatGPT)

O que falta **ligar** para os prompts e respostas-modelo deste pacote funcionarem no Assessor real. Nada aqui é "criar do zero": quase tudo já existe em pacote testado localmente — o trabalho é aplicar em staging, ligar o worker/canal e homologar.

## A. Banco e APIs (ChatGPT)

- [ ] Aplicar no **staging Supabase separado** (gate S2), nesta ordem: Teia consolidada (42 migrations) → cluster Fin/CRM/Assessor/Agenda (110000–110700) → cluster Portal (131000–131500). Nada em produção.
- [ ] **Remapear o delta financeiro do Assessor** para entrar na sequência consolidada (pendência nomeada nº 1 da fila de ondas do Dossiê v2) — sem remapear, o Assessor fica fora da fonte única.
- [ ] Usar o **razão financeiro único** `financial_entries` (Heróis). Migrations 0004/0005 do crm-financeiro-mvp **não** aplicar junto do cluster.
- [ ] Confirmar as funções do cluster que o Assessor consome: `assessor_confirm_financial_draft()` (só confirma com entry + referência verificável, idempotente), `assessor_register_receipt()` (revisão + aviso C-1319 1×), `fin_confirm_match()` (conciliação uma a uma), `fin_detect_duplicates()` (sinaliza, nunca apaga), view `fin_realized_totals` (só pago/conciliado soma).
- [ ] Tabelas do Assessor no cluster: `assessor_financial_links`, `assessor_receipt_reviews`, `assessor_review_notifications`, `assessor_memory_rules`, `assessor_video_links` — ligar os fluxos C-1317/C-1319 a elas.
- [ ] Agenda: `agenda_register_event()` / `agenda_mark_synced()` / `agenda_mark_failed()` / `agenda_pending_sync()` — o contrato de banco está pronto e testado (G1–G7); falta o **worker Google real** (Calendar API: criar → obter → validar ID) e o **agendador** (recovery 1 min, reconciliação 15 min) — homologação H1–H6.
- [ ] Definir o **formato da referência exibível da Agenda** (hoje a chave é hash empresa+compromisso; o usuário precisa de uma referência legível no recibo).
- [ ] Chave própria do Muse no Hub: a chave "muse" **já foi criada** no Supabase; falta Lucas colar no cofre pelo navegador dele (a página do cofre é bloqueada no navegador do Muse). Sem isso, sem leitura da Orquestra pelo Muse.

## B. Memória de conversa (Dot + ChatGPT)

- [ ] Estado da tarefa persistido por usuário+empresa: campos já extraídos, perguntas já respondidas, rascunho mínimo de sessão expirada (retenção aprovada) — é o que impede pergunta repetida (CT-04).
- [ ] `assessor_memory_rules`: regra de associação ensinada uma vez (favorecido → categoria/empresa) aplicada ao grupo inteiro; exibir a regra aplicada no recibo.
- [ ] Escopos de memória da Onda 3 (`04-memoria-e-extratos.md`): o que guarda, o que expira (resumo do dia), correção/esquecimento a pedido, e o que **nunca** guarda (senha/código, dado sensível, métrica interna).
- [ ] Consolidação de rajada: janela de agrupamento de mensagens seguidas do mesmo usuário → uma resposta só.
- [ ] Expiração de resumo proativo: entregar só o mais recente; registrar o motivo quando não enviar (silêncio válido).

## C. Idempotência e confiabilidade (ChatGPT)

- [ ] Chave de idempotência em **toda** escrita: mensagem (message_id), webhook duplicado, retry do worker e reenvio do usuário devolvem a **mesma** referência.
- [ ] Retry com limite (3 tentativas no núcleo) → depois `falhou_final` + handoff ao responsável, sem rajada.
- [ ] Reconciliação pós-falha: API cai depois da gravação → reconciliar pela chave, nunca repetir a gravação (FIN-QA-19).
- [ ] Fila sem resposta: varredura de operações em `recebida/aguardando_dados` para cobrança interna de pendências.
- [ ] Auditoria append-only ligada (triggers do cluster já cobrem as tabelas do cluster e o núcleo); log sem segredo e sem dado sensível.
- [ ] Eventos da Teia emitidos pelo Assessor via outbox (ver arquivo `10`): no mínimo `assessor.intent_detected.v1`, `assessor.message_send_requested.v1`, `financial.entry_created.v1`, `approval.*` quando houver aprovação, `audit.external_action_executed.v1` em ação externa.

## D. Canal e app (Dot)

- [ ] WhatsApp real: ligar os templates do arquivo `06` às respostas do canal (botões [Confirmar] [Corrigir] [Cancelar] onde o canal suportar; fallback textual equivalente).
- [ ] OCR real de comprovante e transcrição de áudio ligadas ao fluxo (FIN-QA-02/03/15/24 dependem disso).
- [ ] Painel: buscar lançamento pela referência (Financeiro → Lançamentos) e obrigação pela referência — caminho precisa ser comprovado no app real (FIN-QA-22/23).
- [ ] Handoff humano da Onda 3: gatilhos, pacote de contexto e retorno — SLA `[VALIDAR]`.
- [ ] Consentimento/opt-out e horários de mensagem proativa (Onda 3, `02-consentimento-e-silencio.md`) ligados antes de qualquer proatividade nova.

## E. Homologação e gates (Dot + ChatGPT, coordenação Claude)

- [ ] Rodar a suíte do arquivo `07` em homologação: FIN-QA (24) + T1–T9 aplicáveis (34) + atendimento (42) + VID/REV (12). Status só sobe com evidência do ambiente.
- [ ] Piloto **leitura-primeiro** do Assessor (já desenhado): aprovar com Lucas, medir, depois escrita assistida.
- [ ] Checklist de release QA central (`qa-release-fim-semana-2026-12-19/02-checklist-release.md`): Assessor está no Nível 1 (interno); Nível 2 exige empresa piloto nomeada, baseline, escopo e rollback; Nível 3 (cliente) exige S2 provado em ambiente real + preço/SLA/dono — **nenhum módulo está no Nível 3 hoje**.
- [ ] Preço, SLA e dono humano do Assessor: `[VALIDAR]` com Lucas. Não inventar.

## Ordem sugerida de execução

1. Staging S2 + remapeamento do delta do Assessor (destrava tudo).
2. Worker Google + agendador da Agenda (fecha H1–H6 e o CT-02).
3. Memória de conversa + rajada + expiração (fecha CT-04).
4. OCR/transcrição reais + painel por referência (fecha FIN-QA de canal).
5. Homologação completa da suíte → piloto leitura-primeiro.
