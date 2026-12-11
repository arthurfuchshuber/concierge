# Congelamento da revisão corretiva consolidada da Revisão 2 (antes de qualquer execução)

`casos-aceitacao-pc1.tsv`: 30 casos PA01–PA30 de aceitação da PC-1 revisada (PC-1r, regras PC1-R1 a PC1-R7 do
documento REVISAO2-CONSOLIDADA.md), com o texto exato esperado na saída da etapa PC-1. Escritos e congelados ANTES
do modelo de referência `pc1r_ref.py` existir. Valem igual nas sessões standard_conforming_strings on e off (a PC-1r
usa sempre as duas leituras da E1).

Independência: casos, regra e modelo de referência são do mesmo autor. 12 casos têm equivalente já exercitado (CM da
revisão 2 ou sondas Q da auditoria de 10/12); os demais são novos, escritos com conhecimento prévio. Nada é cego.
Estes casos são o critério de aceitação de uma FUTURA implementação; rodar o modelo de referência neles é conferência
de consistência do desenho, não teste de implementação.
