# RELATORIO-L1 — L1.2: congelamento final do código da E2 (H3-b R10)

Documento de congelamento de L1.2 (liberado pelo avaliador depois de C7 e do complemento de C7). Autor: Claude.
Autoverificação, NÃO independente. Não declara a E2 aprovada: L2 é a validação independente.

## 1. Escopo e regras seguidas

- Só inventário, reconciliação, congelamento e verificação. Nenhum código do motor, teste ou base foi alterado em L1.2;
  nenhuma etapa C1–C7 foi reexecutada; sem PR, merge, migration, produção ou segredo.
- Documentos congelados (CONGELAMENTO-L1.md, CONGELAMENTO-L1-AJUSTES.md, SHA256SUMS, SHA256SUMS-AJUSTES) intactos.
- PENDENCIAS-L1.md e MATRIZ-TA-L1.tsv: append-only (o verificador confere o prefixo congelado).
- Arquivos novos de L1.2: só `RELATORIO-L1.md` (este) e `verifica-l1.sh`, ambos previstos na lista fechada original
  (CONGELAMENTO-L1 §3). Nenhum outro arquivo criado.

## 2. Lista fechada reconciliada (sem curinga)

Fonte de cada entrada: (a) CONGELAMENTO-L1 §1–§3; (b) CONGELAMENTO-L1-AJUSTES §3.3; (c) adendo G-1 regularizado pelo
avaliador (PENDENCIAS-L1, registro de 12/12/2026) mais `testa-c5-t15-17.py` registrado antes do commit; (d) registros
aprovados de C1–C7; (e) BUILD-C7. O verificador embute o caminho exato e o sha256 completo de 3.546 arquivos (manifesto,
inclui este relatório); a pasta versiona 3.547 = manifesto + `verifica-l1.sh`, cujo hash vai no relatório de L1.2 ao
avaliador, pois o arquivo não pode conter o próprio hash.

| categoria | nº | origem |
|---|---|---|
| L1.0-CONGELADO | 8 | CONGELAMENTO-L1 §2 (inclui SHA256SUMS) |
| L1.0-AJUSTES | 4 | AJUSTES §3.3 |
| CODIGO | 8 | §3: engine-pc1, bloco1..4-pc1, build-pc1, sombra-e2-impl.base, supersede-pc1 |
| GERADO-C7 | 2 | §3: armazenadas-pc1.sql, funcoes-pc1.sql |
| TESTE | 7 | §3: testa-c1..c7 |
| ADENDO-G1 | 7 | G-1: c2sql, c3sql, SUPERSEDE-T3-C4.md, formaliza-t3-c4, SUP-T3-C4.tsv, testa-c5-alin17, testa-c5-t15-17 |
| APPEND | 2 | MATRIZ-TA-L1.tsv, PENDENCIAS-L1.md (prefixo congelado) |
| DOC-L1.2 | 1 | RELATORIO-L1.md |
| BRUTO | 3.496 | brutos/ (40 pastas de execução) |
| EXCECAO-HISTORICA | 1 | brutos/20261212-0223-c5-17.6/INTERROMPIDA.md (G-1) |
| LOG | 10 | logs/ |

Previstos em §3 e NÃO criados em L1 (ficam para L2): `testa-integrado.py`, `mutantes-l1.tsv`, `aplica-mutante.py`.

Registros pós-congelamento declarados (nomes exatos, opcionais, gerados só pelo próprio verificador):
`logs/l12-verifica-worktree.log`, `logs/l12-verifica-clone-limpo.log`.

## 3. Arquivos fora de brutos/ e logs/ (sha256 completo no congelamento)

| arquivo | sha256 | criado | último commit |
|---|---|---|---|
| `CONGELAMENTO-L1-AJUSTES.md` | `902b79d6478c9e2d33fd18f2388179009d46338a66fe28366605639bf814472c` | 93f52134 | efc6f10e |
| `CONGELAMENTO-L1.md` | `fd391c4fdc99528859fb7750b833fb432bf3bad3b811532e8ae1121990b98e3f` | f87abbd3 | f87abbd3 |
| `MATRIZ-TA-L1.tsv` | `bc44be243162bb2ea4390a73d34abaf21774ceffef25f770fb66e521a2fbec26` | a0b881ac | bea494c9 |
| `PENDENCIAS-L1.md` | `3e3d1441f0a6e83f6aa1bee5faa4547db326baa163659e93f64d4d430663a553` | 9fffee81 | d8d4d014 |
| `SHA256SUMS` | `06ef87faf76ae2d2abc64dd6bf6ce568d8036a6d0f1683888a8135ad7600097c` | f87abbd3 | f87abbd3 |
| `SHA256SUMS-AJUSTES` | `c37b23de2fcaac94539d450c3b803d91d3949bc1ef8b5e5f226e973851716977` | 93f52134 | efc6f10e |
| `SUP-T3-C4.tsv` | `47eaa31694620af596b84e6285179c82e2254ffdc76e8903734fbc02577b144c` | ebc2f5f0 | ebc2f5f0 |
| `SUPERSEDE-T3-C4.md` | `dc8c6b5c4fbd9f231af42b3a4e6474d6ebf5522304140cec725fca0a86874532` | ebc2f5f0 | ebc2f5f0 |
| `alin_ref3.py` | `b46eb9b9e74a9a730281af86dd1038e8dab7d2af347e4a2b0ab1dfdcdfef43c9` | f87abbd3 | f87abbd3 |
| `armazenadas-pc1.sql` | `b50121f289c3387cca4c5742bc730d706fcd7759d3018faf87f99d39d9f9c403` | ac22fa03 | ac22fa03 |
| `bloco1-pc1.sql` | `34d71d3f02389871e2e040f262486462c68a1768f38e5416c975981adbd5d51f` | dd1adf99 | 92c57ef6 |
| `bloco2-pc1.sql` | `a68c88928fdfdca984bb3ec890a5dc99add861d41c525c47d4e8ae56ebbd5c2b` | dd1adf99 | 92c57ef6 |
| `bloco3-pc1.sql` | `57ae1914bac552d80d766b788d6c4e226a9ff47850a0133af422589c386d8c62` | dd1adf99 | 92c57ef6 |
| `bloco4-pc1.sql` | `063e2f173bd68d934576f4d5908e881234db3343a5a84fb9f9df25e4a7f793c4` | dd1adf99 | 92c57ef6 |
| `build-pc1.py` | `50d05ff0742d637bee32d67e8ac712f6db02cb0d73173443d47a33f66f41437a` | dd1adf99 | ac22fa03 |
| `c2sql.py` | `9884077f4da12f7a92e5ba18875f90eb6843578543a2268ae5e8110695102d67` | 47003599 | 47003599 |
| `c3sql.py` | `f448eb989fc91302440ffc99d9803c2826fcb38bcc1bbaec3066ae24b10bbe03` | e6dc4717 | e6dc4717 |
| `casos-l1-limites.tsv` | `81d268117fb6de034bbff33126bac022b2c4fd106354764175a472a81028a25c` | 93f52134 | 93f52134 |
| `casos-l1.tsv` | `80b78670880c0a18b6ba64a8edca17fb6679f6885b15aeb285b371bc97815e9f` | f87abbd3 | f87abbd3 |
| `diferencia-modelo-l1.py` | `63190f68da79e8c5151ca5ceaead1a2e9c58dfb7a6e462bf2d0c46994cdee9c5` | f87abbd3 | f87abbd3 |
| `engine-pc1.sql` | `1a8c27673e973822fddb0577bf137cc5a8a8cdd7d6bed6244574571b3753d55d` | dd1adf99 | 92c57ef6 |
| `formaliza-t3-c4.py` | `a7a19b515bf00ae74a3a52ac4c67c6a86306e87d15ce296e5a13248671ff69ba` | ebc2f5f0 | ebc2f5f0 |
| `funcoes-pc1.sql` | `707f5a9bc25c511afad9a1269334687b09476dc072b855b9a46904b27fe0b5ea` | ac22fa03 | ac22fa03 |
| `gera-casos-l1-limites.py` | `71aed0392c37e27fdb96ff992d8257157aef15689f11d25c4d380cd925b5fb5b` | 93f52134 | 93f52134 |
| `gera-casos-l1.py` | `43c1aca0912b215ca36e0f60d47dc3d4b4430f6ccfd67087d82fe66f7a12e925` | f87abbd3 | f87abbd3 |
| `pc1r_l1_ref.py` | `3cfce852c8d1c275a4172730d20f706269e18ffaeec47de7233f1e10010f2b99` | f87abbd3 | f87abbd3 |
| `resultado-diferencia-modelo-l1.txt` | `26d60daa2ccc8dc76566c94767317bf0adebc136ded39a918738ea4cc46881b8` | f87abbd3 | f87abbd3 |
| `sombra-e2-impl.base.sql` | `63f94b17f2ac0dd35d38c13a322d75ac1441d98f2af6029ea1df18f9196ec20b` | f09bca91 | f09bca91 |
| `supersede-pc1.tsv` | `1f9db0c212d103cc3790766283137b4afed3662ef9b81585e41477cf6c5b8d65` | fa464131 | fa464131 |
| `testa-c1.py` | `23eb202161ce0089fbc8963f1c3d42b10b38a7114aee10753515976071e54fb0` | dd1adf99 | d931a915 |
| `testa-c2.py` | `be33ab6ec5ca0cd781dec4a98fd8d5cfa1cfc0cb011f66bd344019fc268122dd` | 47003599 | ef908136 |
| `testa-c3.py` | `0a55f667e5d88441e59183a21dae603b0759581d22422a848fc87dede8b7dca9` | e6dc4717 | f3467f2f |
| `testa-c4.py` | `4d58cd5ac08b4be8a9ac126acc37d0a99515e9451b577f83c099adbef8c1db29` | 92c57ef6 | fce884a6 |
| `testa-c5-alin17.py` | `79f8418ee72730706923b5b353a0c1ec62ab2430f2434ea6612c5ca5b1f9ad8d` | 55b38fa7 | 55b38fa7 |
| `testa-c5-t15-17.py` | `f0faed15716ee854abe4beb682b660e41376df6b0f128ec6dcfa3aec5e3690fc` | 1188deb8 | 1188deb8 |
| `testa-c5.py` | `e0d7a8f391df2864decc0fe2be243ef65663f653f69525a0f67697ea4816b4b3` | f09bca91 | f09bca91 |
| `testa-c6.py` | `4a48c010ad95311f3e191d3d18b30517e877e02fcf197bba75bdde2f7450114c` | fa464131 | fa464131 |
| `testa-c7.py` | `921a829e537416057eb2548fa36722ae8989d4bac0a2d69b79a8196c84a5d076` | ac22fa03 | d8d4d014 |

## 4. Hashes históricos (preservados; nada sobrescrito) — conferidos pelo verificador no histórico do git (V5)

| arquivo | commit | sha256 | papel |
|---|---|---|---|
| build-pc1.py | 92c57ef6 | 20356759beb53d9147f545b9b1aaec54a7cb315f226c4b0b0af5d6eb7d61530c | referência de C1–C6 (BUILD-C7: histórico) |
| build-pc1.py | ac22fa03 | 50d05ff0742d637bee32d67e8ac712f6db02cb0d73173443d47a33f66f41437a | vigente (C7) |
| testa-c6.py | fa464131 | 4a48c010ad95311f3e191d3d18b30517e877e02fcf197bba75bdde2f7450114c | histórico de C6 = vigente (inalterado) |
| testa-c7.py | ac22fa03 | 4777cf4d21d6c9f406b3011de48c62f550f75dbfe4725cfeaf9695c57cef2727 | execução oficial de C7 (682f882f) |
| testa-c7.py | d8d4d014 | 921a829e537416057eb2548fa36722ae8989d4bac0a2d69b79a8196c84a5d076 | vigente, com o complemento C7-A..D |
| testa-c1..c4.py | dd1adf99/47003599/e6dc4717/92c57ef6 | f3420e29…, 3c58622c…, 8fc6c01c…, bcde2de3… | 1ª execução parada por erro do teste (brutos preservados) |
| engine-pc1.sql | dd1adf99/47003599/e6dc4717/92c57ef6 | dbd40482…, 664f2dec…, 4a145367…, 1a8c2767… | aprovado em C1/C2/C3/C4 (vigente = C4) |
| build-pc1.py | dd1adf99/47003599/e6dc4717 | ebfbaef4…, 97f50c07…, d5314d78… | aprovado em C1/C2/C3 |

Hashes completos dos itens abreviados: no bloco HIST de `verifica-l1.sh`. Bases e oráculos: os 17 hashes originais do
CONGELAMENTO-L1 §1 (V1), entre eles o oráculo v4 a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb.

## 5. Exceções e desvios formalizados (o verificador os reconhece pelo nome exato)

1. G-1: 7 arquivos do adendo e INTERROMPIDA.md (exceção histórica em brutos/), regularizados pelo avaliador.
2. 4 pastas de brutos sem SHA256SUMS próprio, todas execuções interrompidas antes do fim e registradas nos respectivos
   pareceres: 20261211-2350-c4-16.16 e -17.6 (erro do teste no início), 20261212-0016-c3-16.16 e -17.6 (reinício do
   ambiente). Seus arquivos são cobertos pelo manifesto do verificador.
3. `console.log` em 12 pastas de C1–C3: cópia do console gravada depois do SHA256SUMS da pasta; coberta pelo manifesto.
4. `brutos/20261212-1320-c7comp` sem sufixo de servidor: o complemento de C7 é estático (git e árvore sintática).
5. `logs/c1-*-execucao*.log`: anteriores à convenção de nomes de logs/; mantidos como estão.

## 6. O que o verificador confere (V1–V9)

V1 17 bases; V2 nada fora da pasta mudou desde 420e7c2; V3 lista fechada exata + sha256 completo de cada arquivo
(APPEND por prefixo); V4 árvore de trabalho sem alteração não commitada; V5 hashes históricos no git; V6 hashes citados
nos resumos brutos; V7 integridade interna de cada pasta de brutos (SHA256SUMS sobre o conteúdo descomprimido); V8
SHA256SUMS do L1.0; V9 nomes das pastas de brutos. Só leitura: não conecta a banco nem executa código da pasta.

Execução: `bash auditoria/h3b-r10-e2-impl/verifica-l1.sh` num clone completo (precisa do histórico desde 420e7c2).
