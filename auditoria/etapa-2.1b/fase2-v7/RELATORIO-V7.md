# Etapa 2.1B · Fase 2 — Contrato v7 `unitRefs`: relatório de implementação

Commit de código: `4c988c5` (branch `guest-ai/etapa-2.1b-fase2-v7`). Pasta temporária: sai antes de qualquer PR.
Este relatório entrega uma implementação pronta para auditoria técnica independente. **Não é autorização de ativação**, e a v7 **não** está declarada aprovada.

## 1. Base e estratégia de branch
- Base: `10c9560`, o head do PR #288 (Fase 1, draft, não mergeado). A v7 depende da Fase 1 (registro, extrator, exceção do link próprio), então nasce em cima dela, em branch própria. Nada foi incorporado à `main`.
- `main` andou 1 commit desde então (`8166149`, segurança, sem tocar `src/lib/guest-ai`); `git merge-tree` sem conflito.
- Ordem de integração recomendada: auditar e mergear o #288 primeiro; depois rebasear esta branch sobre a `main` e abrir o PR da v7 (draft) com autorização.

## 2. Arquitetura
- **Chave** `GUEST_AI_UNIT_REFS_V7` (só `on` exato), lida UMA vez por turno em `turn/generate.server.ts` e passada a todas as chamadas de `runTurnChain`. Desligar vale no turno seguinte.
- **Tabela de handles** (`UnitHandleTable`, por tentativa e por conta): a mesma instância alimenta o bloco `<unidades_do_turno>` do prompt, o carimbo `unidade` do `query_portfolio` e o registro v7. Só chaves `prop:` recebem handle.
- **Registro v7** (`validation/unit-registry-v7.ts`): chave canônica `prop:<properties.id>`; ordem de construção fixa (principal → alternativas do calendário → dossiês → `otherUnits` do complexo → ferramenta); pares `UnitPeriodV7` indivisíveis com `url`; conflito de URL entre chaves anula a URL e tira o par de N3 (inclusive o link do Dossiê); homônimas `ambiguousName` (o principal nunca); `rooms:`/`complex:` isolados sem handle; visão `compat` no formato da Fase 1 para B3 e reconciliação.
- **Validador/renderizador** (`validation/unit-refs-v7.ts`): answers → bijeção → matriz de papéis e eco → oração neutra e clarify → B1/B2/B3 → renderização → marcador residual (técnico, fechado) → conferência cruzada de URLs → `share` pela exceção homologada da Fase 1. Códigos `codigo:rN`.
- **Cadeia**: com a chave ligada, parse `expectVersion: 7`; falha ⇒ `semantic_block` com rascunho nulo (ou `unit_render_failed` técnico); sucesso ⇒ decisão renderizada no formato v6 segue para reconciliação e validadores existentes, sem repetir a checagem léxica da Fase 1.

## 3. Arquivos alterados e justificativa
| Arquivo | Mudança | Por quê |
|---|---|---|
| `orchestrator/contracts.ts` | `UnitRef`, `UNIT_USES`, `UnitHandleTableLike`, versões 1–7, `UNIT_REFS_DECISION_VERSION = 7` (`CURRENT` segue 6) | tipos do contrato congelado |
| `orchestrator/decision.ts` | `parseUnitRefs`, `V7_KEYS`, limites, `DECISION_FORMAT_SPEC_V7`; v7 exige a v6 inteira | parser v7 sem afetar v1–v6 |
| `validation/unit-registry-v7.ts` (novo) | registro v7 | identidade + proveniência |
| `validation/unit-refs-v7.ts` (novo) | validação e renderização | contrato v7 |
| `validation/unit-mentions.ts` | só `export` em 8 símbolos | reuso sem mudar comportamento |
| `property-complex.ts` | `otherUnits` interno | id canônico das unidades do endereço |
| `tools/contracts.ts`, `tools/portfolio-search.ts`, `tools/executor.ts`, `data/property-calendar.server.ts`, `turn/generator.server.ts` | `propertyId` em memória, carimbo `unidade` só com a tabela | propagação sem consulta nova |
| `system-prompt.ts`, `composer.ts` | seção e formato v7, bloco `<unidades_do_turno>` só com a chave | v6 byte a byte igual com a chave desligada |
| `turn-chain.ts`, `turn/generate.server.ts` | ramo v7, chave por turno, auditoria `contractVersion` 7 e `checks.units.v7` só contagens | integração isolada |
| `AGENTS.md` | seção nova | documentação |

## 4. Matriz de compatibilidade v6/v7
| Situação | Chave desligada (padrão) | Chave ligada |
|---|---|---|
| Roteiro | `system.2026-12-06.1`, idêntico | `system.2026-12-07.v7.1` |
| Saída v6 | aceita, Fase 1 inalterada | `parse_version_mismatch` |
| Saída v7 | `parse_version_mismatch` | validada e renderizada |
| `query_portfolio` | projeção byte a byte a de antes | + `unidade` (handle) |
| Checagem léxica Fase 1 | no validador semântico | como B3 no texto mascarado |
| Auditoria | igual à de antes (`contractVersion` 6) | `contractVersion` 7 + contagens v7 |
| Orçamento, retries, ferramentas, barreira de envio, tenant, reservas | inalterados | inalterados |

## 5. Testes e resultados
- `__tests__/etapa-2.1b-v7.test.ts`: **61/61** (I1–I14, I3b–d, I4b–c, I7b–d, parser, bijeção, papéis, eco, answers, identidade, URLs, renderização, v6/v7, cadeia real com chave desligada e ligada, e um bloco "cada camada recusa sozinha").
- Suíte `src/lib/guest-ai`: 3160 passados / 71 pulados. `tsc` limpo. ESLint limpo nos arquivos novos.

## 6. Comparação com a referência da Fase 1 (`10c9560`, chave desligada)
- Suíte do repositório inteiro, teste a teste: referência 4753 passados / 2 falhas / 122 pulados; atual 4796 / 2 / 122. **Nenhum teste mudou de estado**; as 2 falhas são as pré-existentes da `main` (`channex-official-reservations`, `spacing-hierarchy`). Os 43 a mais eram os da v7 na hora da medição.
- INDEP_60C: 60/60 (referência 60/60). INDEP_60D: 59/60, mesmo resíduo `N neutro` (referência 59/60).
- Prompt, desfecho e auditoria da cadeia com a chave desligada idênticos a não passar a chave (teste I14).

## 7. Mutação
- Fase 1 (55 mutantes de `unit-mentions.ts` contra `etapa-2.1b-link-principal.test.ts`): **55/55 mortos**, igual à referência.
- v7 (58 mutantes em registro, validador, parser, cadeia, chave, ferramenta): **57/58 mortos**. Na 1ª execução sobreviveram 20; acrescentei testes que isolam cada camada (código exato) e um de conflito de URL via ferramenta. Sobrevivente: `C02` (manter a checagem léxica da Fase 1 também no semântico com a chave ligada). É mutante equivalente nos casos testados: o B3 já roda o mesmo extrator no texto mascarado. A separação é decisão de arquitetura (não misturar versões), não uma proteção a mais.

### Tabela v7
| Mutante | Resultado |
|---|---|
| V01 handle para chave de outra conta | morta |
| V02 handle para chave não canônica | morta |
| V03 rooms-only vira canônica (sem isolamento) | morta |
| V04 sem marcar homônimas | morta |
| V05 principal também vira homônimo | morta |
| V06 conflito de URL não anula | morta |
| V07 conflito não derruba o link do principal | morta (após teste novo de conflito pela ferramenta) |
| V08 conflito anula URL mas mantém N3 | morta |
| V09 ferramenta funde por URL (rooms) mesmo com propertyId | morta |
| V10 propertyId do próprio volta como alternativa (ferramenta) | morta |
| V11 dossiê de outra conta aceito | morta |
| V12 evidência de outra conta aceita | morta |
| V13 A1 pega o último par com URL | morta |
| V14 A1 aceita par sem URL | morta |
| V15 A1 sem conter o período | morta |
| V16 N3 sem conter o período | morta |
| V17 otherUnits sem excluir o próprio | morta |
| V18 compat com roomsId de várias URLs | morta |
| W01 answers sem conferir o prompt | morta |
| W02 marcador malformado aceito | morta |
| W03 marcador sem referência aceito | morta |
| W04 referência sem marcador aceita | morta |
| W05 handle desconhecido aceito | morta |
| W06 link em papel neutro | morta |
| W07 self em outra unidade | morta |
| W08 share em período de disponibilidade | morta |
| W09 availability sem N3 | morta |
| W10 availability para homônima | morta |
| W11 offer sem N3 | morta |
| W12 homônima oferecida sem link | morta |
| W13 eco sem citação literal | morta |
| W14 eco com data | morta |
| W15 eco de falante errado | morta |
| W16 papel neutro com oferta na oração | morta |
| W17 papel neutro com data na oração | morta |
| W18 clarify fora de pergunta | morta |
| W19 clarify com uma unidade só | morta |
| W20 sem B1 (link de anúncio fora de marcador) | morta |
| W21 sem B2 (nome sem marcador) | morta |
| W22 sem B3 (extrator da Fase 1) | morta |
| W23 sem falha técnica na renderização | morta |
| W24 marcador residual passa | morta |
| W25 sem conferência cruzada de URL | morta |
| W26 share sem a exceção do link próprio | morta |
| W27 link da oferta = link do principal | morta |
| W28 renderedAsV6 mantém unitRefs | morta |
| W29 eco com URL | morta |
| P01 parser aceita v7 sem a v6 inteira | morta |
| P02 parser aceita ref repetida | morta |
| P03 parser aceita período invertido | morta |
| P04 parser aceita eco longo | morta |
| P05 parser aceita chave extra na ref | morta |
| C01 chave liga com qualquer valor | morta |
| C02 chave ligada mantém validação léxica da Fase 1 no semântico | SOBREVIVEU |
| C03 falha v7 guarda rascunho | morta |
| C04 chave ligada aceita v6 | morta |
| C05 ferramenta carimba handle sem a tabela (v6) | morta |
| C06 executor confia no handle sem prop: | morta |
### Tabela Fase 1
| Mutante | Resultado |
|---|---|
| M1 sem chamada clauseRetains | morta (60 falhas) |
| M2 sem exigir partícula (set/put) | morta (1 falhas) |
| M3 sem antecedente info | morta (8 falhas) |
| M4 sem voz passiva | morta (5 falhas) |
| M5 objeto material vira retenção | morta (22 falhas) |
| M6 sem contexto de pedido de material | morta (4 falhas) |
| M7 sem negação local | morta (11 falhas) |
| M8 anáfora atravessa frases | morta (1 falhas) |
| M9 anáfora atravessa o link | morta (7 falhas) |
| M11 passiva sem destinatário | morta (16 falhas) |
| M12 sem clítico no verbo | morta (1 falhas) |
| N3 sem passado simples do inglês | morta (2 falhas) |
| N4 particípio sem auxiliar volta a ser ativo | morta (3 falhas) |
| N5 auxiliar em qualquer das 2 posições | morta (2 falhas) |
| N6 sem comodidade vaga de garagem | morta (2 falhas) |
| N7 sem moldura pelo pedido | morta (4 falhas) |
| N8 moldura pelo pedido sem pronome | morta (2 falhas) |
| N9 sem concordância de número | morta (1 falhas) |
| P1 sem clauseHolds | morta (16 falhas) |
| P2 marcador forte sem objeto não retém | morta (12 falhas) |
| P3 sem exceção da entrega (here you have it) | morta (1 falhas) |
| P4 titularidade sem negação | morta (7 falhas) |
| P5 titularidade: material não libera | morta (7 falhas) |
| P6 sem verbos de travar | morta (1 falhas) |
| P7 posse fora do destinatário | morta (3 falhas) |
| P8 sem negação isnt | morta (1 falhas) |
| P9 posse sem unidade retém | morta (3 falhas) |
| P11 marcador forte liberado por material na frase anterior | morta (12 falhas) |
| Q1 sem pedido de retenção na pergunta | morta (73 falhas) |
| Q2 sem frase de titularidade/espera/posse | morta (17 falhas) |
| Q3 hold on conta como reter | morta (1 falhas) |
| Q4 material depois do verbo não libera | morta (5 falhas) |
| Q5 particípio sem destinatário conta | morta (1 falhas) |
| Q6 sem clítico | morta (4 falhas) |
| Q7 sem 1ª pessoa | morta (11 falhas) |
| Q8 sem unidade/pronome depois do verbo | morta (3 falhas) |
| Q9 à noite volta a ser noites | morta (4 falhas) |
| Q10 recusa de reter não conta como negação | morta (6 falhas) |
| Q12 sem no es | morta (1 falhas) |
| Q11 recusa sem negação-predicado depois do alvo | morta (1 falhas) |
| Q13 retenção sem negação-predicado depois do verbo | morta (1 falhas) |
| Q14 alvo da recusa sem flexões do inglês | morta (1 falhas) |
| R1 sem recusa elíptica | morta (24 falhas) |
| R2 sem cortesia na recusa | morta (7 falhas) |
| R3 recusa elíptica sem oração inteira | morta (1 falhas) |
| R4 sem neutralizar sem problema | morta (1 falhas) |
| R5 sem problema volta a ser negação | morta (1 falhas) |
| R6 material antes do verbo não libera | morta (1 falhas) |
| R7 sem clítico distante | morta (3 falhas) |
| R8 sem 1ª pessoa distante | morta (1 falhas) |
| R9 sem causativo + objeto | morta (1 falhas) |
| R10 sem flexões do verbo na pergunta | morta (4 falhas) |
| R11 sem afirmação elíptica de capacidade (en/es) | morta (1 falhas) |
| R12 sem afirmação posso sim | morta (1 falhas) |
| R13 causativo aceita material entre ele e o particípio | morta (1 falhas) |

## 8. Riscos residuais
1. **Oferta do próprio imóvel com `[[link:]]` falha**: os pares do calendário próprio não têm URL (mais restrito que a Fase 1). Ofertar o próprio sem link funciona.
2. **B2 ignora nomes curtos genéricos** (1 palavra, sem dígito, menos de 6 letras); ficam com o B3.
3. **Oração neutra pode recusar a mais**: `self`/`describe` perto de palavra de oferta ou data. Recusa, nunca vaza.
4. **Qualidade do modelo com a v7 não medida**: nenhuma chamada paga foi feita. A taxa de recusa real (e o custo das novas tentativas) só aparece numa avaliação offline autorizada.
5. **Bloco `<unidades_do_turno>`** repete nomes públicos que já estavam no prompt; tokens a mais por turno não medidos.
6. **`DECISION_PARSER_VERSION` não mudou** (v1–v6 idênticas); a auditoria distingue pela `contractVersion`.
7. **Reparo retroativo não se aplica**: chave desligada e validação só de saída, nada derivado gravado.
8. **Fase C (migration de índice único de `airbnb_listing_url`) fora deste escopo.**

## 9. Commit final
`4c988c5` (código). Este relatório vai num commit separado, na pasta temporária `auditoria/`.

## 10. Parecer técnico
**PRONTO PARA AUDITORIA INDEPENDENTE, NÃO APROVADO PARA ATIVAÇÃO.** Com a chave desligada, a regressão comparada à referência não mostra diferença. Com a chave ligada, os testes mostram que nenhum marcador sobra e nenhuma URL de anúncio sai sem fonte. Antes do Portão B (ligar em produção) faltam: auditoria do código, merge do #288, avaliação offline com o modelo real (autorização de custo) e a decisão do titular.
