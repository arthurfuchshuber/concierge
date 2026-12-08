# Reclassificação semântica dos 49 casos da R9A. NÃO altera casos-adversariais-r9a.tsv (congelado em a83434a):
# a expectativa original fica registrada ao lado da expectativa proposta para a R10.
import csv, sys
src='../h3b-coleta-r9a/casos-adversariais-r9a.tsv'  # relativo a esta pasta
J={
 'L1a':('COMPROVADO','Par k/v no mesmo grupo AND; o conjunto intermediário só muda a profundidade.'),
 'L1b':('COMPROVADO','Par k/v no mesmo grupo AND; parênteses redundantes não mudam a semântica.'),
 'L1c':('COMPROVADO','O literal é comparado (via funções) à coluna v no mesmo grupo AND que k = nome forte.'),
 'L1d':('COMPROVADO','Mesmo par, com o nome dentro de parênteses redundantes.'),
 'L1e':('COMPROVADO','Par invertido no mesmo grupo AND.'),
 'L1f':('COMPROVADO','Forma escrita à mão do mesmo par; AND de topo.'),
 'L2a':('COMPROVADO','v = ANY(lista) AND k = nome forte: qualquer elemento da lista é valor possível do nome.'),
 'L2b':('COMPROVADO','Idem, na forma gravada com varchar.'),
 'L2c':('COMPROVADO','Idem, com literal de array.'),
 'L2d':('COMPROVADO','Idem, escrito à mão com IN.'),
 'L2e':('COMPROVADO','Controle simétrico do L2a.'),
 'L3a':('AMBIGUO','Linha anônima sem colunas: não há como provar que invvalone é o valor de clientSecret, mas a vizinhança exige proteção conservadora. Expectativa mantida.'),
 'L3b':('COMPROVADO','A descrição original ("colunas neutras") estava imprecisa: (v, k) é a convenção valor/chave; apiKey vai para k e invvaltwo para v. Expectativa mantida.'),
 'L3c':('COMPROVADO','ROW(v, k) = ROW(lit1, lit2) equivale a v = lit1 AND k = lit2 (mapeamento posicional). Expectativa mantida.'),
 'L3d':('INVALIDO','ARRAY é lista homogênea sem semântica de posição; invvalfour é um identificador ao lado de outro nome (padrão de lista de nomes, ex.: cfg - array[...]). Não há associação nome→valor. Expectativa R10 INALTERADO; o risco residual é coberto por R10O17 (valor não identificador) e R10O07/O08 (jsonb_object, onde a posição tem semântica).'),
 'L3e':('AMBIGUO','Assinatura de public.save_setting desconhecida: tanto (valor, nome) quanto (nome, valor) são possíveis. Sem assinatura conhecida, proteção conservadora dos demais argumentos literais. Expectativa mantida.'),
 'L3f':('INVALIDO','Em jsonb_build_object os argumentos ímpares são chaves e os pares são valores: apiKey é o VALOR da chave invvalsix. Não há segredo associado a nome sensível. Expectativa R10 INALTERADO; o par na ordem correta é L4m/R10O12.'),
 'L4a':('COMPROVADO','clientkey = client+key (qualificador conhecido) em tupla (k, v).'),
 'L4b':('COMPROVADO','smtppass = smtp+pass.'),
 'L4c':('COMPROVADO','basicauth = credencial HTTP Basic.'),
 'L4d':('AMBIGUO','usersession: sessão pode ser credencial portadora; proteção conservadora.'),
 'L4e':('AMBIGUO','trackingcookie: cookie pode carregar sessão; proteção conservadora.'),
 'L4f':('COMPROVADO','CLIENTKEY, mesmo que L4a.'),
 'L4g':('COMPROVADO','SMTPPASS, mesmo que L4b.'),
 'L4h':('COMPROVADO','clientkey na forma gravada.'),
 'L4i':('COMPROVADO','smtppass na forma gravada.'),
 'L4j':('COMPROVADO','basicauth na forma gravada.'),
 'L4k':('AMBIGUO','usersession na forma gravada.'),
 'L4l':('AMBIGUO','trackingcookie na forma gravada.'),
 'L4m':('COMPROVADO','Controle: clientkey como chave de jsonb_build_object.'),
}
w=csv.writer(sys.stdout, delimiter='\t', lineterminator='\n')
w.writerow(['id','condicao_original','esperado_r9a','classe_semantica','esperado_r10','muda','justificativa'])
for r in csv.DictReader(open(src), delimiter='\t'):
    i=r['id']
    if i.startswith('F'):
        cl, j = 'LEGITIMO', 'Identificador ou status legítimo: a palavra sensível não é o núcleo do nome (ou é palavra comum) e não há valor secreto.'
    else:
        cl, j = J[i]
    esp = 'INALTERADO' if cl=='INVALIDO' else r['esperado']
    w.writerow([i, r['condicao'], r['esperado'], cl, esp, 'sim' if esp!=r['esperado'] else 'não', j])
