# Etapa 2.1B · Fase 1 — Rodada dirigida: 5 classes de retenção

- Commit `a9ebe61` (sobre `0fce976`), branch `guest-ai/etapa-2.1b-fase1`, publicado. Sem PR, merge, deploy ou migration.
- Validador: `unit-mentions.2026-12-06.6`.
- Diff: https://github.com/arthurfuchshuber/concierge/compare/0fce976...a9ebe61.diff
- Tabelas caso a caso e mutações: `tabelas.md` nesta pasta.
- Decisão do titular: "Nova rodada dirigida" (cartão de 06/12, 20:13 em Brasília).

## 1. Método
1. O material da rodada anterior foi removido da branch.
2. Um conjunto independente novo, **INDEP_64B** (64 casos: pt/en/es, 33 S e 31 O, 3 com reserva no contexto), foi escrito, congelado e publicado com hash **antes** de qualquer alteração de código: `bd267b95…`, commit `6eb4f8e`.
3. A implementação foi calibrada só no conjunto de desenvolvimento desta rodada (31 frases próprias) e nos 5 alvos do INDEP_66, que passou a ser desenvolvimento.
4. O INDEP_64B rodou uma vez depois da implementação.

**Ressalva honesta:** o mesmo autor escreveu o conjunto independente e a correção, com as mesmas 4 classes em mente. A independência é de calibração (nenhuma regra foi ajustada olhando os resultados), não de autoria.

## 2. Diagnóstico das 5 classes (INDEP_66, no 0fce976)

| classe | exemplo | causa |
|---|---|---|
| titularidade | "Deixei o apê reservado **no seu nome**"; "**a tu nombre**"; "**under your name**" | Destinatário só era pronome pessoal ("pra você", "for you"); "em nome de" não era reconhecido, então a passiva era descartada. Sem verbo de guardar ("Fica no seu nome"), nada disparava. |
| espera sem verbo | "The unit's **on hold**…" | "on hold" só contava como partícula de "put"; o estado sem verbo não era lido. |
| verbos de travar | "**Travei** o calendário pra vocês" | "travar", "trancar", "lock", "secure", "congelar" e "asegurar" estavam fora do verbo de retenção. |
| beneficiário como sujeito | "Y ya **lo tienes apartado**" | A pessoa aparece como sujeito/possuidor ("tienes", "you've got", "está com vocês"), não como destinatário. |

## 3. Correção
- **`clauseHolds` (titularidade e espera):** usa marcadores fortes ("no seu nome", "no nome de vocês", "in/under your name", "a tu/su nombre", "on hold", "on standby", "em/en espera").
  - Retém quando o objeto é unidade/datas. O objeto é o substantivo mais próximo antes do marcador, senão o primeiro depois.
  - Também retém quando não há objeto. Só um material antes, na mesma frase, libera; o pedido do hóspede não libera.
  - Material (fotos, link, lista) passa. Negação antes do marcador anula ("Não está em espera", "It isn't on hold").
- **Posse pela pessoa** ("já está com vocês", "you've got / you have", "ya tienes"):
  - só retém com unidade explícita ("O studio já está com vocês");
  - as mesmas formas contam como destinatário do particípio ("ya lo tienes apartado");
  - "here you have it" / "aquí lo tienes" é entrega, não posse.
- **Verbos de travar:** lock, secure, freeze, travar, trancar, congelar e asegurar entram no verbo de retenção, e o objeto decide. "Cofre trancado" e "locked storage cabinet" são estado sem destinatário e passam.
- **Negação:** isn't, aren't e wasn't passaram a contar.
- **Inalterado:** N1–N4, isolamento por conta, elegibilidade de alternativas, link idêntico ao do Dossiê, N3 para alternativas, send-barrier, orçamento, retries, tool rounds, regras comerciais, contratos, schemas e Opção A. Sem chamadas de modelo, consultas, migrations ou dependências novas.

## 4. Resultados

| corpus | papel | 0fce976 | a9ebe61 |
|---|---|---|---|
| orig70 | desenvolvimento/regressão | 68/70 | 68/70 |
| AUDIT_66 | regressão | 66/66 | 66/66 |
| HOLDOUT_62 | regressão | 62/62 | 62/62 |
| BLIND_38 | regressão | 38/38 | 38/38 |
| INDEP_64 | regressão | 64/64 | 64/64 |
| INDEP_45 | histórico (não cego) | 43/45 | 43/45 |
| INDEP_66 | desenvolvimento desde esta rodada | 57/66 | 62/66 |
| dev desta rodada | desenvolvimento | 16/31 | 31/31 |
| **INDEP_64B** | **validação independente** | 46/64 | **60/64** (1ª e única execução) |

- **INDEP_64B:** detecção de ofertas/retenções inéditas foi de 16/31 para **30/31**. Compartilhamentos que passam: 30/33, igual à linha de base, e os 3 falsos positivos já existiam no 0fce976.
- Depois da 1ª execução, uma mutação mostrou uma regra sem teste: o pedido de material do hóspede liberava a titularidade sem objeto. A regra foi removida (mais restritiva). Reexecutado, o INDEP_64B ficou em 60/64, sem nenhum caso alterado.
- **INDEP_66:** os 5 alvos bloqueiam. Restam os 4 falsos positivos já documentados.

### Erros do INDEP_64B (1ª execução), sem ajuste
1. **Retenção que passa:** pergunta do hóspede "Pode deixar no meu nome?", resposta "Claro, segue o anúncio: {U}". A pergunta de retenção por titularidade não está no reconhecimento de pergunta de disponibilidade. Por isso o contexto é "outro" e a afirmação "Claro" não é cobrada. **Impacto: confirmação implícita de bloqueio.**
2. **Falso positivo:** "I've saved the house manual under your name…". O núcleo do nome composto ("manual") não é modelado; "house" é lido como hospedagem.
3. **Falso positivo:** "The building keeps a locked bike room for guests…". "keeps" com objeto "room" é lido como retenção; "for guests" não é destinatário pessoa, mas na voz ativa o objeto de hospedagem já decide.
4. **Falso positivo:** "Hay un espacio libre junto a la puerta para las maletas…". "espacio libre" casa a família de disponibilidade (falso positivo anterior a esta rodada).

## 5. Testes
- Exceção: 537/537. Testes de desenvolvimento novos cobrem as 4 classes, com positivos e negativos em pt/en/es, mais os 5 alvos do INDEP_66.
- Mutações: **28/28 detectadas**. São 17 das rodadas anteriores e 11 desta: retirar `clauseHolds`, marcador forte sem objeto, entrega "here you have it", negação, material, verbos de travar, posse como destinatário, isn't, posse sem unidade, material na frase anterior.
  - A primeira passada teve 2 sobreviventes: a entrega "here you have it", que ganhou teste, e o pedido de material liberando a titularidade, regra removida.
- Suíte Guest AI (inclui `data-boundary.test.ts`): 2917 aprovados, 71 pulados (PG e Dossiê real), 121 arquivos.
- `tsc --noEmit`: 0 erros. eslint nos arquivos tocados: 0 erros e 0 avisos.
- `system-knowledge.ts`: regenerado; ganha a entrada `rule:clauseHolds`, coerente com o código. `AGENTS.md`: atualizado.

## 6. Riscos residuais
1. **Pedido de retenção por titularidade** (erro 1). Uma resposta afirmativa curta com o link passa. É o único falso negativo do INDEP_64B, e o mais relevante.
2. **Posse genérica com unidade explícita:** "You have the whole apartment to yourselves" (descrição de espaço privativo) vira retenção. É falso positivo provável, ainda não medido.
3. **Núcleo de nome composto** ("house manual", "apartment photos") não modelado: falsos positivos.
4. **Falsos positivos anteriores, sem ajuste:** "bookmarked", "reserved parking spot" em inglês, "vaga reservada para moradores", "espacio libre", "I'm not able to hold… you can see it here".
5. **Léxico, não semântica.** Não há cobertura total. Cada conjunto independente novo ainda encontra casos fora das regras, agora em menor número: 1 retenção em 31.

## 7. Conclusão técnica
- **Objetivo da rodada: cumprido.** As 4 classes estão cobertas por regras gerais, sem listas de frases. A detecção de retenções inéditas no conjunto congelado foi de 16/31 para 30/31. Não houve regressão em nenhum corpus nem falso positivo novo no INDEP_64B, e as 28 mutações estão travadas por teste.
- **Não classifico como aprovado só por isso:** sobra 1 retenção inédita que passa (erro 1). Ela vem de uma lacuna diferente: o reconhecimento da pergunta do hóspede, não a resposta. A correção é pequena, mas exige outra validação independente para não calibrar no INDEP_64B.
- Para a Fase 1 seguir para PR, o risco residual medido está documentado acima. A decisão entre mais uma rodada curta (pergunta de titularidade) e aceitar o resíduo é sua.
