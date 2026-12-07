# Correção da divergência na exceção `share` (auditoria independente do `4c988c5`)

Commit: `ec25b4f` (sobre `8416d21`, branch `guest-ai/etapa-2.1b-fase2-v7`). Sem PR, sem merge, sem rebase, chave não ativada, sem chamada paga.

## Mudanças e justificativa
| Arquivo | Mudança | Justificativa |
|---|---|---|
| `validation/unit-refs-v7.ts` | `share` na matriz: sai `asksAvailability`; ficam `!e?.primary`, `!reg.primaryListingUrl`, `r.period` | O bloqueio por contexto divergia da Fase 1. A recusa exigida no contexto de disponibilidade, datas e retenção já é cobrada pela conferência final `primaryLinkShareOnly(official, rendered, reg.compat)`, que continua obrigatória e sem alteração. |
| `validation/unit-refs-v7.ts` | import de `shareContext` removido | Ficou sem uso. |
| `validation/unit-mentions.ts` | `shareContext` volta a ser privado; quebra de linha (prettier) na assinatura de `primaryLinkShareOnly`, que tinha ficado longa com o `export` | Sem uso externo; só formatação. Nenhuma lógica da Fase 1 mudou. |
| `__tests__/etapa-2.1b-v7.test.ts` | Bloco novo com os 9 casos; o teste antigo "share proibido MESMO com recusa" saiu (afirmava o comportamento divergente) | Cada caso roda a v7 e a função homologada da Fase 1 (`checkUnitMentions` com o registro da Fase 1, sem N3 para este imóvel, então vale só a exceção do link próprio) no mesmo texto já renderizado. Cada caso também fixa o veredito esperado. |
| `AGENTS.md` | Uma frase na seção v7 | Documentação. |

Nada mudou em: contrato (campos, papéis, marcadores), identidade canônica, `UnitPeriod`, N1–N4, demais papéis, Fase 1, corpora, orçamento, retries, ferramentas, barreira de envio, tenant e permissões.

## Os 9 testes obrigatórios (veredito da v7 = veredito da Fase 1 em todos)
1. Disponibilidade + recusa explícita + link principal (pt e en): permitido.
2. Disponibilidade + afirmação ("Está disponível sim!", "Está sim."): bloqueado (`text_unit_role_mismatch:r1`).
3. Pedido de datas + "não consigo confirmar datas por aqui": permitido, igual à Fase 1.
4. Pedido de retenção + recusa (en, pt, es): permitido; "Sure, here" ao mesmo pedido: bloqueado.
5. Disponibilidade + compartilhamento sem recusa (en, pt): bloqueado.
6. Link diferente do Dossiê: com parâmetro, de outro anúncio ou escrito fora de marcador dá `text_unit_link_mismatch`; sem link oficial dá `role_mismatch`.
7. Convite comercial ou promessa ("reservar pelo botão", "confirmar a reserva", "já deixei reservado"): bloqueado.
8. Data no texto ("20/12", "7 a 9 de dezembro") bloqueia; `period` em `share` dá `role_mismatch`.
9. Alternativa declarada como `share`: `role_mismatch`.
Extra: pedido de fotos + compartilhamento neutro passa nas duas versões.

## Resultados
- Suíte v7: 70/70. Fase 1 (`link-principal`, `unidades`, `cadeia`): 803/803. Suíte `src/lib/guest-ai`: 3169 passados / 71 pulados.
- Repositório inteiro, teste a teste, contra a referência `10c9560`: nenhum teste mudou de estado (só as 2 falhas pré-existentes da `main`); 70 testes novos.
- INDEP_60C 60/60; INDEP_60D 59/60 (mesmo resíduo `N neutro`). Iguais à referência; nenhum corpus foi recalibrado.
- tsc limpo; ESLint limpo nos 3 arquivos tocados.

## Mutação
Rodei as 58 mutações da v7 de novo. Troquei a W08, que testava o bloqueio removido, por 4 mutantes do `share`, o que deu 61 no total:
- **W08**: o `share` não exige o link do Dossiê.
- **W08b**: o `share` aceita `period`.
- **W08c**: o `share` aceita uma alternativa.
- **W08d**: o bloqueio por contexto volta (é a regressão que a auditoria apontou).

Resultado: **60/61 mortos**. Sobrevive só o `C02`, o mesmo equivalente de antes.

**W26** remove a conferência final `primaryLinkShareOnly`. Com ela fora, 7 testes falham: os casos 2, 4, 5, 7 e 8 e mais dois anteriores. Isso mostra que o bloqueio de respostas afirmativas e comerciais depende dessa barreira, e ela continua obrigatória.

As mutações da Fase 1 não foram re-executadas. A única mudança em `unit-mentions.ts` foi tirar um `export` e quebrar uma linha, sem tocar em lógica.

## Parecer
A divergência está corrigida e o `share` volta a ter o mesmo veredito da Fase 1. A v7 continua aguardando auditoria independente e **não está aprovada** para ativação.
