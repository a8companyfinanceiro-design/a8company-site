# 07 — Casos de treino (reais, anonimizados) e suíte de regressão

> Uso: exemplos de treino do comportamento esperado e base da regressão. Casos reais tiveram nomes de terceiros fora do círculo operacional removidos; valores e estrutura preservados porque são a lição. Dados de homologação são sempre fictícios (massa Aurora/Brisa).

## CT-01 — Lançamento operacional real decomposto (Financeiro)

**Fato:** operadora do Grupo Mundo Virtual (CFO) lançou pelo Assessor as despesas de um ponto da MV Toy em shopping: aluguel R$ 945,60 + energia R$ 31,52 + condomínio R$ 99,28 = **R$ 1.076,40**, e o Assessor confirmou o total.

**Comportamento esperado que o caso ensina:**
1. Lançamento decomposto em itens (aluguel/energia/condomínio) com categorias distintas, não um valor único genérico.
2. Soma dos itens conferida deterministicamente = total exibido (R$ 1.076,40). Divergência = não confirmar.
3. Empresa inequívoca pelo contexto (MV Toy) — sem pergunta desnecessária.
4. **Ressalva registrada:** o caso não foi auditado no banco por falta da chave da Orquestra — confirmação de conversa ≠ prova de gravação. No padrão novo, cada item sairia com sua referência `FIN-*` verificável.

## CT-02 — Agenda confirmou sem recibo (Agenda)

**Fato:** o Assessor confirmou 2 entregas que não apareceram de imediato no Google Agenda do Lucas; os eventos existiam e foram encontrados depois.

**Comportamento esperado:**
1. Compromisso nasce `pending_sync`; confirmação ao usuário só depois de validar a resposta do Google pelo ID.
2. Atraso de sincronização nunca vira confirmação falsa nem duplicidade no reenvio.
3. Recovery (1 min) e reconciliação (15 min) tratam o atraso sem o usuário precisar cobrar.

## CT-03 — Detector de excedentes calibrado no real (Financeiro)

**Fato:** auditoria sobre os lançamentos encontrou **6 grupos com 7 possíveis excedentes somando R$ 2.936,78**.

**Comportamento esperado:**
1. O detector agrupa empresa+descrição+valor+competência e **aponta** suspeitos — reproduz exatamente o agregado (6/7/R$ 2.936,78) no conjunto de validação.
2. Cada suspeito volta ao humano **um a um, com nome + valor** (template §10 do arquivo `06`).
3. O sistema nunca apaga, baixa ou funde lançamento sozinho.

## CT-04 — Pergunta repetida e resumo atrasado (experiência)

**Fato (conversa real do Lucas, 18/12):** o Assessor repetiu a pergunta de perfil várias vezes depois de respondida; entregou de uma vez resumos de 08–14/12 (um dia duplicado) enterrando a resposta atual; enviava relatórios internos de hora em hora com métricas e falsos alertas.

**Comportamento esperado (virou P0 na análise da conversa):**
1. Resposta dada vale para a tarefa/lote inteiro — zero pergunta repetida.
2. Resumo vencido expira; só o mais recente é entregue, sem duplicar dia.
3. Métrica interna nunca aparece na conversa do usuário; vai para painel/Hub.
4. Rajada de mensagens = uma resposta consolidada; recibo único e curto.

## CT-05 — Extrato que o Assessor dizia ler e não lia (Financeiro)

**Fato:** na apresentação o Assessor prometia ler PDF, mas na prática pedia print ou ditado item a item.

**Comportamento esperado:** importar PDF/CSV em lote com prévia (totais por categoria), deduplicação, regras de associação aprendidas aplicadas e **uma** confirmação antes de lançar (template §10). Promessa de material comercial ≠ capacidade: só afirmar o que o ambiente testou.

## CT-06 — Caso fictício ponta a ponta (referência de aceite)

Empresa Aurora Teste Ltda. · despesa R$ 150,00 · referência **FIN-2026-0001** · reenvio da mesma mensagem sem duplicar. Arquivo-fonte: `a8-assessor-financeiro-whatsapp-piloto-2026-12-19/03-caso-e2e-ficticio.md`. É o caso mínimo que qualquer release do módulo Financeiro precisa continuar passando.

## Suíte de regressão (índice — arquivos-fonte são a verdade executável)

| Suíte | Casos | Estado honesto | Fonte |
|---|---|---|---|
| FIN-QA | FIN-QA-01..24 | 13 `simulado_passou`; 11 `pronto_para_homologacao` | `a8-assessor-financeiro-whatsapp-piloto-2026-12-19/qa/mapa-testes-faltantes.tsv` |
| T1–T9 (matriz QA) | 34 casos (importação de extrato, associação, pergunta única, resumo expirado, métrica interna, rajada, recibo, prazo, primeira resposta) | Escritos; **não executados em ambiente real** | `mutirao/bloco1-a8-assessor/casos-de-teste-t1-t9.csv` |
| Atendimento Onda 3 | 42 casos sintéticos executáveis | Pacote pronto; QA em ambiente real pendente | `a8-assessor-atendimento-onda3-2026-12-19/03-qa/casos-qa.csv` |
| C-1317 (vídeo) | VID-01..06 | Prontos p/ homologação | Arquivo `04` do pacote piloto |
| C-1319 (revisor) | REV-01..06 | Prontos p/ homologação | Arquivo `04` do pacote piloto |
| Cluster staging (banco) | 33/33 Postgres local (CRM C1–C6, Fin F1–F5, Assessor A1–A4, Agenda G1–G7, Harness H1–H4) | Passou em Postgres local real; **não** é Supabase | `cluster-fin-crm-assessor-agenda-staging-2026-12-19/` |
| Portal/Prazos | 22/22 Postgres local (cluster Portal/Contábil/Jurídico/Ponto-RH) + 76 checks estruturais do validador | Idem | `portal-prazos-guias-supabase-2026-12-19/`, cluster portal |

**Regras da suíte:**
1. `simulado_passou` ≠ `passou`: status só sobe com evidência do ambiente real (WhatsApp, API, app, staging Supabase), executada por Dot/ChatGPT.
2. Nenhum release do Assessor sem rodar: FIN-QA + T1–T9 aplicáveis + A1–A4/G1–G7 do cluster quando o delta de banco mudar.
3. Caso novo descoberto em conversa real vira caso de treino anonimizado + caso de teste **antes** de virar correção silenciosa.
