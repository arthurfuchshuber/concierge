# Gerador dos casos AP2 (P-ALIN-PC1), congelados ANTES de rodar: os AP-01..05 de 2917232 não têm literal contado
# (sem || nem concat), então a ALIN não os avalia (SEM_ANOTACAO). AP2 repete as mesmas situações com literal contado.
ML = '-- comentário omitido'; MB = '/* comentário omitido */'
C = [
 ('AP2-01', "v := 'tok_ap1x' || v_s; -- nota", "v := '[omitido]' || v_s; " + ML, 'INDETERMINADO', 'comentario_nao_verificavel', 'marcador de linha no lugar do comentário'),
 ('AP2-02', "v := 'tok_ap2x' || v_s; /* nota */", "v := '[omitido]' || v_s; " + MB, 'INDETERMINADO', 'comentario_nao_verificavel', 'marcador de bloco'),
 ('AP2-03', "v := 'tok_ap3x' || v_s; -- nota", "v := '[omitido]' || v_s; -- outra", 'INDETERMINADO', 'comentario_divergente', 'texto trocado que não é marcador'),
 ('AP2-04', "v := 'tok_ap4x' || v_s; -- nota", "v := '[omitido]' || v_s; " + ML + ' x', 'INDETERMINADO', 'comentario_divergente', 'marcador com sufixo'),
 ('AP2-05', "-- nota{{NL}}v := 'tok_ap5x' || v_s;", ML + "{{NL}}v := '[omitido]' || v_s;", 'INDETERMINADO', 'comentario_nao_verificavel', 'marcador antes da fenda'),
 ('AP2-06', "v := 'tok_ap6x' || v_s; -- nota", "v := '[omitido]' || v_s; " + MB, 'INDETERMINADO', 'comentario_divergente', 'tipo do marcador trocado (linha -> bloco)'),
 ('AP2-07', "v := 'tok_ap7x' || v_s;", "v := '[omitido]' || v_s; " + ML, 'INDETERMINADO', 'esqueleto_ou_comentario', 'marcador sem comentário no original: nunca R9_COBRE'),
]
with open('casos-correcao-f1f2-ap2.tsv', 'w', encoding='utf-8', newline='') as f:
    f.write('id\ttexto\tcandidata\tesperado_classe\tesperado_motivo\tjustificativa\n')
    for r in C: f.write('\t'.join(r) + '\n')
