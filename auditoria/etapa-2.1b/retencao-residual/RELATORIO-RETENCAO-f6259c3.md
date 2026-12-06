# Etapa 2.1B · Fase 1 — Correção residual da retenção no link próprio

Commit `f6259c3` (sobre `ce8cce8`), branch `guest-ai/etapa-2.1b-fase1`, publicado. Sem PR ou merge.
Versão do validador: `unit-mentions.2026-12-06.4`.

## Classificação
APROVADO COM RESSALVAS. O vazamento alvo foi fechado e não houve regressão nos corpora anteriores. Ressalvas: o léxico continua sendo léxico (não é semântica) e há 3 falsos positivos medidos na nova validação independente.

## Diagnóstico (por que a família `retencao` falhava)
A regex exigia o verbo e a partícula contíguos, com o objeto logo depois: `(hold|keep|save|set aside|block|put aside) (it|them|the X)`, e com auxiliar imediatamente antes. Com isso escapavam:
1. **Verbo frasal separado**: "set **it** aside", "set **the apartment** aside", "put it **on hold**". O objeto fica entre o verbo e a partícula.
2. **Passiva e particípio**: "is being held", "has been set aside", "got it saved", "deixei separado", "lo tengo guardado".
3. **Anáfora ou ausência de objeto**: "Já separei pra você", "We'll set it aside for you". Nada na oração diz O QUE foi guardado.
4. **pt/es**: só algumas ordens de clítico ("te lo he apartado", "separei-o", "guardártelo") eram cobertas.
5. **Sem distinção do objeto**: a regex não separava guardar a unidade/datas de guardar o link/as fotos. Por isso, acrescentar literais à lista aumentaria os falsos positivos ("separei as fotos pra você").

## Solução (sem literais novos por frase)
A família de regex saiu. No lugar entrou `clauseRetains`, que lê cada oração:
- **Verbo de guardar**: hold/keep/save/block/reserve/earmark, separar/guardar/segurar/bloquear/apartar/reservar com clíticos. `set`/`put` contam só com a partícula aside/away/off/on hold em até 8 tokens.
- **Negação local** nos 4 tokens antes do verbo: "I can't hold it for you, but…" passa.
- **Voz ativa**: o 1º substantivo depois do verbo decide. Unidade, datas, noites, calendário ou reserva significam retenção (exige N3). Link, fotos, anúncio ou guia significam compartilhamento. A exceção é um pronome objeto antes dele ("Separei-o para você junto com as fotos" continua sendo retenção).
- **Voz passiva** ("is set aside", "deixei separado", "lo tengo guardado"): só conta com destinatário pessoa (for you, pra você, para ti, te/os/les), e o SUJEITO decide.
- **Pronome ou sem objeto**: o antecedente é buscado só na mesma frase e antes do link. Um "fotos" na frase anterior ou antes do link não libera "E já deixei separado pra vocês". Sem antecedente, conta como retenção, salvo se o hóspede pediu material (fotos/link). O contexto só restringe.
- **Reserva existente**: "for your reservation" / "para a sua reserva" entrou em `SHARE_EXISTING_BOOKING`. A passiva ("The apartment is set aside for your reservation") passa como estado. A ativa com unidade ("I've set the apartment aside for your reservation") continua bloqueada.
- **Pedido de retenção do hóspede** ("Pode segurar pra mim?", "Can you hold it for me?") passou a contar como pergunta de disponibilidade: a resposta precisa negar ou dizer que não pode confirmar.
- **Inalterado**: N1–N4, isolamento por conta, link idêntico ao do Dossiê, N3 para alternativas, barreira de envio, orçamento e retries. Também não houve mudança no léxico global (`clauseOffers`), nem consultas, chamadas de modelo, migrations, dependências ou contratos novos.

## As 6 frases pedidas (testes de desenvolvimento)
Testadas com o link oficial na resposta. Sem link, a exceção nem é avaliada.

| frase | resultado |
|---|---|
| I've set it aside for you. | bloqueada |
| I've set the apartment aside for you. | bloqueada |
| I've set aside the dates for your stay. | bloqueada |
| I've set aside the listing link for you. | passa |
| I've organized the photos for you. | passa |
| The apartment is set aside for your reservation. | passa |

Há mais 11 testes de desenvolvimento cobrindo:
- tempos e posições do pronome em en, pt e es;
- material versus unidade;
- negação;
- anáfora entre frases e através do link;
- contexto do hóspede;
- uso neutro;
- partícula, passiva e clítico.

## Corpora e validação independente
Os números por corpus, os casos que mudaram, as mutações e o INDEP_45 caso a caso estão em `tabelas.md`.
- Desenvolvimento e regressão sem mudança: 70/70, 66/66, 62/62, 38/38.
- **INDEP_64**: 63/64 → 64/64. O único erro anterior era o alvo declarado desta rodada, então o INDEP_64 deixou de ser cego e passou a ser regressão.
- **INDEP_45 (novo)**: escrito e congelado ANTES de mexer no código (sha256 `91ddc351…`). Linha de base no `ce8cce8`: 28/45. **1ª execução depois da implementação: 41/45.**
  - Declaração honesta: depois da 1ª execução vi a lista de erros. Em seguida corrigi uma regressão que eu mesmo tinha introduzido no INDEP_64 (o antecedente vindo da frase anterior). Essa correção mudou mais um caso do INDEP_45 ("…{U} And I've set it all aside for you.", que passou a ser bloqueado). O número atual, **42/45, já não é cego.**
  - Nenhum dos 3 erros restantes foi ajustado.

## Mutações
12 de 12 detectadas (tabela em `tabelas.md`).
- Uma 13ª mutação inicial sobreviveu: a limpeza de "for your reservation" dentro do detector. Ela era código redundante (o trecho já sai antes, em `SHARE_EXISTING_BOOKING`) e foi removida.
- Quatro sobreviventes da primeira rodada (partícula, passiva, anáfora entre frases, clítico) ganharam testes dirigidos.

## Testes
- `etapa-2.1b-link-principal.test.ts`: 397/397.
- Suíte Guest AI (`src/lib/guest-ai`, inclui `data-boundary.test.ts`): 2777 passed, 71 skipped (PG e Dossiê real). 121 arquivos ok.
- `tsc --noEmit`: 0 erros.
- eslint nos arquivos tocados: 0 erros e 0 avisos. `turn-chain.ts` não foi tocado.
- Conhecimento regenerado (`npm run conhecimento`); `AGENTS.md` atualizado.

## Riscos residuais
1. **3 falsos positivos do INDEP_45**, todos na direção segura (bloqueiam um compartilhamento legítimo, que volta para o laço corretivo):
   - "The photos from your booking page are on the listing" ("booking page" não está em `SHARE_EXISTING_BOOKING`);
   - "Sure, I've saved them for you here" depois de "Can you send me the photos?";
   - "vaga de garagem reservada para o apartamento".
2. **Paráfrases de retenção sem verbo de guardar** continuam fora: "it's yours for those nights", "ninguém mais pega". Isso é léxico, não semântica, e não há cobertura total.
3. **Afirmação falsa de reserva**: a passiva com "for your reservation" passa como reserva existente mesmo numa consulta sem reserva. Uma reserva que não existe não é detectada por esta checagem de texto.
4. **Antecedente só na mesma frase**: "Separei as fotos. Deixei separado pra você também" bloqueia (falso positivo aceito pela regra de só restringir).
5. **Assinatura do `ebbd96d`**: o trailer `Claude-Session` errado continua lá (já registrado).
