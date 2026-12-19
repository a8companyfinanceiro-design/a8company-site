# Muse Pack — Melhorias do A8 Assessor (2026-12-19)

Pacote de inteligência transferido do Muse para o A8 Assessor, por ordem do Lucas
("traga muitas coisas que o Muse tem e aplique nele, pra que ele melhore").

Origem: pacote `muse-para-assessor-2026-12-19` (workspace do Muse / Hub).
Este diretório fica dentro de `assessor-app/` para viajar junto com o app no deploy.

## Conteúdo

| Arquivo | O que é | Quem integra |
|---|---|---|
| `base-conhecimento.json` | Empresas, pessoas autorizadas, categorias financeiras, regras de negócio (RN-01..12) e guardrails em formato estruturado | ChatGPT (seed/banco), Dot (app) |
| `prompt-sistema-financeiro.md` | Prompt de sistema do módulo Financeiro (WhatsApp) — FIN-SYS v1.0.0 | Dot/ChatGPT |
| `prompt-sistema-agenda.md` | Prompt de sistema do módulo Agenda — AGE-SYS (só confirma após validar ID no Google) | Dot/ChatGPT |
| `prompt-sistema-prazos-guias.md` | Prompt de sistema do módulo Prazos/Guias — PRZ-SYS (alerta 1x, baixa com 2a pessoa + comprovante) | Dot/ChatGPT |
| `respostas-modelo.md` | Respostas-modelo consolidadas: financeiro, agenda, prazos, C-1317, C-1319, voz e limites | Dot (templates), QA |
| `casos-treino-e-regressao.md` | Casos reais anonimizados de treino + índice da suíte de regressão (FIN-QA 24 + T1–T9 + atendimento 42) | ChatGPT (testes), QA |
| `checklist-integracao-dot-chatgpt.md` | O que falta ligar: APIs, memória de conversa, idempotência, eventos e gates | Dot/ChatGPT |

## Regras que atravessam tudo

1. Nunca inventar número, nome, data ou valor. Desconhecido = pendência + pergunta única.
2. Só dizer "lançado/agendado/enviado" depois da confirmação do sistema com referência verificável.
3. Confirmação financeira sensível é uma a uma, com nome + valor — nunca em lote silencioso.
4. Segredo (senha, chave, código, token) nunca é pedido, repetido ou salvo na conversa — só cofre seguro.
5. Estado real é sempre o mais restritivo com evidência; requisito proposto é [VALIDAR], não funcionalidade.

## Integração esperada (Dot/ChatGPT)

- Carregar `base-conhecimento.json` como seed/contexto do Assessor (empresas, autorizações, categorias).
- Usar os prompts `*-sistema-*.md` como prompt de sistema de cada módulo, versionados.
- Usar `respostas-modelo.md` como templates de resposta ao usuário.
- Rodar `casos-treino-e-regressao.md` como suíte de regressão a cada mudança de prompt/regra.
- Seguir o `checklist-integracao-dot-chatgpt.md` para o que depende de API/banco/memória.

> Escopo desta entrega: somente conteúdo do pacote (prompts, base de conhecimento,
> respostas-modelo e casos). Nenhuma migration de banco, nenhum dado real de cliente,
> nenhuma mudança fora do Assessor.
