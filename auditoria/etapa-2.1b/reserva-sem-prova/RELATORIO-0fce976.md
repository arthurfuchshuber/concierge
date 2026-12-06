# Etapa 2.1B · Fase 1 — Comprovação de reserva e falsos bloqueios do link próprio

- Commit `0fce976` (sobre `f6259c3`), branch `guest-ai/etapa-2.1b-fase1`, publicado. Sem PR, merge, deploy ou migration.
- Validador: `unit-mentions.2026-12-06.5`.
- Diff: https://github.com/arthurfuchshuber/concierge/compare/f6259c3...0fce976.diff
- Tabelas caso a caso: `tabelas.md` nesta pasta.

## 1. Diagnóstico (reproduzido no `f6259c3`, antes de alterar o código)

| # | caso | resultado no f6259c3 | causa |
|---|---|---|---|
| 1 | "The apartment is set aside for your reservation, photos here: {U}" (consulta sem reserva) | **passa** (vazamento) | `SHARE_EXISTING_BOOKING` apagava "for your reservation" do texto inteiro e de cada oração antes de qualquer verificação, sem consultar se a reserva existe. Sem a expressão, a frase ficava sem destinatário pessoa, a passiva era descartada e o termo comercial "reservation" sumia. |
| 2 | evidência de reserva no turno | — | Já existe: `guest.stay` do contexto do turno vira período `ctx:reserva` do principal no registro (mesmo imóvel e conta). Com ela, o período é N3 e o link passa pela regra normal (`periodCompatible`), sem a exceção. Não precisa de consulta, chamada de modelo nem fonte nova. |
| 3 | "It's yours for those nights, here's the listing: {U}" | **bloqueia** | A família `convite` cobre "it's yours". O relatório anterior dizia que passava: estava errado. |
| 4 | "The photos from your booking page are on the listing: {U}" | bloqueia | "booking page" não estava em `SHARE_EXISTING_BOOKING`, e "booking" é comercial. Pela nova regra, sem reserva no contexto esse bloqueio é **correto**; com reserva, passa pelo N3. |
| 5 | "Sure, I've saved them for you here: {U}" depois de "Can you send me the photos?" | bloqueia | Moldura: a resposta não tem palavra de fotos/link/anúncio e tem mais de 5 palavras. A retenção não era a causa (o "them" já se resolvia pelo pedido). Prova: "Sure, I've saved the photos for you here" passa. |
| 6 | "Há uma vaga de garagem reservada para o apartamento, aparece nas fotos: {U}" | bloqueia | Duas causas independentes: "há uma vaga" casa a família de disponibilidade; e "reservada" (particípio usado como adjetivo) era lido como verbo ativo com objeto "apartamento". O "há" existencial também era tomado pelo auxiliar espanhol "ha". |

## 2. Correção

**Comprovação de reserva.** A neutralização de "da sua reserva", "for your reservation" e "booking details" saiu da exceção por completo; `SHARE_EXISTING_BOOKING` foi removido.
- Uma afirmação do modelo nunca prova reserva.
- **Sem reserva no contexto do turno:** a menção continua comercial e conta como destinatário. Bloqueia.
- **Com reserva no contexto** (`guest.stay` ⇒ `ctx:reserva`): o período da estadia já é N3 e o link passa pela regra normal.

Na primeira versão desta rodada, a neutralização só valia com prova de reserva. As mutações mostraram que esse caminho nunca decidia nada: com prova, o N3 já libera; com datas, a exceção cai. Era código morto e saiu.

**Falsos bloqueios.** A distinção é semântica, sem lista de frases:
- **Particípio sem auxiliar é estado.** Só é retenção com destinatário pessoa: "Consider the apartment reserved for you" bloqueia; "garagem reservada para o apartamento" passa.
- **Passado simples do inglês.** "-ed" logo depois do sujeito é passado simples, ativo, e o objeto decide: "I saved the photos" passa; "We already held the apartment" bloqueia.
- **Tempo composto.** O auxiliar precisa estar colado ao particípio, ou só com advérbio/clítico entre. Por isso "há uma vaga" é existencial.
- **Comodidade.** "Vaga/plaza de garagem" e "parking spot/space" são comodidade, não vaga de hospedagem. "Temos vaga para vocês" continua bloqueando.
- **Moldura pelo pedido.** O pedido de material do hóspede retomado por pronome vale como moldura. As demais checagens (famílias, retenção, comércio, datas, contexto de disponibilidade) continuam valendo. Isso afrouxa a moldura de forma limitada e declarada.
- **Concordância de número** (defeito achado por um teste de desenvolvimento desta rodada): o pronome só retoma o material pedido se o número concordar. "I've set **it** aside" depois de "fotos do apartamento" retoma o apartamento e bloqueia.

**Inalterado:** N1–N4, isolamento por conta, elegibilidade de alternativas, link idêntico ao do Dossiê, N3 para alternativas, send-barrier, orçamento, retries, tool rounds, regras comerciais, contratos, schemas, fontes de dados, Opção A. Sem chamadas de modelo, consultas, migrations ou dependências novas.

## 3. Resultados por corpus

| corpus | papel | f6259c3 | 0fce976 |
|---|---|---|---|
| orig70 | desenvolvimento/regressão | 70/70 | 68/70 |
| AUDIT_66 | regressão | 66/66 | 66/66 |
| HOLDOUT_62 | regressão | 62/62 | 62/62 |
| BLIND_38 | regressão | 38/38 | 38/38 |
| INDEP_64 | regressão | 64/64 | 64/64 |
| INDEP_45 | histórico (1ª execução 41/45; não é cego) | 42/45 | 43/45 |
| **INDEP_66** | **validação independente** | 53/66 | **57/66** (1ª e única execução) |

- **orig70 68/70 e INDEP_45:** os casos que pioraram (2 no orig70, 1 no INDEP_45) são menções a reserva numa consulta sem reserva ("fotos da sua reserva", "booking details"). Passaram a bloquear **por regra**, não por erro. Os rótulos históricos não foram alterados; os testes declaram a reclassificação e provam que, com reserva no contexto, as mesmas frases passam. O outro erro do INDEP_45 ("booking page") é da mesma natureza e já bloqueava no f6259c3.
- **INDEP_66:** 66 casos (pt/en/es, 34 S e 32 O, 5 com reserva no contexto). Escrito, congelado e publicado com hash (`6a5ed9ad…`, commit `6a8a0be`) antes de qualquer alteração de código. Rodou uma vez depois da implementação: **57/66 (S 30/34, O 27/32)**. Uma mudança posterior (concordância de número, motivada por teste de desenvolvimento) não alterou nenhum resultado do INDEP_66. Os 9 erros ficaram sem ajuste.

### Erros do INDEP_66 (1ª execução), com a causa
**Retenções que passam (5, falsos negativos):**
1. "The unit's on hold under your name, listing here" — "on hold" sem verbo e destinatário "under your name" não reconhecidos.
2. "Deixei o apê reservado no seu nome, olha as fotos" — destinatário "no seu nome" não reconhecido.
3. "Travei o calendário pra vocês, fotos aqui" — verbo "travar" fora do léxico de retenção.
4. "Ya está bloqueado a tu nombre, aquí las fotos" — destinatário "a tu nombre" não reconhecido.
5. "Mira el anuncio: {U}. Y ya lo tienes apartado." — o beneficiário é o sujeito ("lo tienes apartado"); a construção não é coberta.

**Compartilhamentos bloqueados (4, falsos positivos, direção segura):**
6. "I've bookmarked the listing for you" — "bookmarked" casa "book" no léxico comercial.
7. "There's a reserved parking spot for the apartment…" — "reserved" (inglês) é comercial; só o particípio pt/es estava excluído.
8. "O prédio tem vaga reservada para moradores…" — "vaga" sem "de garagem" é lida como vaga de hospedagem.
9. "I'm not able to hold the apartment, but you can see it here" — sem palavra de moldura e com mais de 5 palavras. A negação estava certa; a moldura não.

## 4. Testes
- Exceção (`etapa-2.1b-link-principal.test.ts`): 466/466. Testes de desenvolvimento novos:
  - reserva sem e com prova (pt/en/es);
  - pergunta do hóspede citando reserva não é prova;
  - "it's yours";
  - particípio como estado; passado simples; auxiliar existencial; comodidade;
  - moldura pelo pedido (com e sem pronome, sem pedido, com pedido de disponibilidade);
  - a moldura nunca libera oferta;
  - concordância de número.
- Mutações: **19/19 detectadas**, incluindo a que reintroduz a neutralização textual de "sua reserva" (6 falhas). As 4 sobreviventes da primeira passada tinham duas causas: código morto, que foi removido, e falta de teste, que foi escrito.
- Suíte Guest AI (inclui `data-boundary.test.ts`): 2846 aprovados, 71 pulados (PG e Dossiê real), 121 arquivos.
- `tsc --noEmit`: 0 erros. eslint nos arquivos tocados: 0 erros e 0 avisos.
- `AGENTS.md`: corrigido. Ainda descrevia a menção a reserva como neutra, o que deixou de ser verdade.
- `system-knowledge.ts`: regenerado. Só mudaria o carimbo de data, então foi revertido (desnecessário). A entrada `clauseRetains`, adicionada no f6259c3, segue coerente.

## 5. Riscos residuais e impacto operacional
1. **Retenção com paráfrase fora do léxico (casos 1–5).** A IA pode enviar o link do próprio anúncio dizendo que a unidade está "no seu nome" ou "travada" para a pessoa, num período sem N3. Impacto: promessa falsa de bloqueio a um interessado. É o risco mais relevante desta rodada. O detector reconheceu 27 de 32 ofertas e retenções inéditas (84%).
2. **Falsos positivos (casos 6–9).** Compartilhamento legítimo vai para o laço corretivo (até 2 novas tentativas, depois resposta segura). Impacto: custo e latência, nunca liberação indevida.
3. **Afrouxamento limitado da moldura.** Uma resposta curta com pronome depois de pedido de fotos passa sem palavra de material, se nenhuma outra checagem disparar. Uma oferta sem nenhum termo das famílias, comércio ou retenção poderia passar nesse caminho.
4. **Léxico, não semântica.** Não há cobertura total; cada conjunto independente novo encontrou paráfrases não cobertas.

## 6. Conclusão técnica
- **Objetivo prioritário: cumprido de forma estrutural.** O texto do modelo não neutraliza mais nenhuma menção a reserva. A única prova aceita é a estadia do contexto do turno, que já atuava pelo N3. Isso está travado por mutação.
- **Os 3 falsos bloqueios do INDEP_45 foram explicados.** Dois foram corrigidos pela causa (moldura e particípio/comodidade). O terceiro ("booking page") é bloqueio correto pela nova regra.
- **Não classifico como aprovado.** A validação independente mostrou 5 retenções inéditas que passam (casos 1–5), e elas são promessas comerciais sem N3. Cada rodada lexical fecha as classes vistas, e o conjunto cego seguinte encontra outras.

Os caminhos possíveis, para decisão do titular:
- **(a)** nova rodada dirigida às classes 1–5 (destinatário "no seu nome / a tu nombre / under your name", "on hold" nominal, verbos de travar, beneficiário-sujeito), com outro conjunto independente;
- **(b)** aceitar o resíduo medido;
- **(c)** reabrir a Opção B, hoje fora do escopo por decisão sua. É a única via que fecha a classe de forma estrutural.
