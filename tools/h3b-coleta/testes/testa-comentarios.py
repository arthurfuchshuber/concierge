# Revisão 9.2: nenhum conteúdo de comentário sai do motor de proteção, nos 4 blocos. Valores-canário inventados.
# Uso: PGHOST=... PGPORT=... python3 -I -B testa-comentarios.py [banco]   (PostgreSQL 16; só SELECT de textos fixos)
import os, subprocess, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
MARCA = '-- ===== MOTOR DE PROTEÇÃO'
CASOS = {
    'linha': "create function f() returns int language sql as $function$\n  -- zebra CANARIO1\n  select 1\n$function$",
    'linha_crlf': "select 1 -- zebra CANARIO2\r\nfrom t -- CANARIO3",
    'bloco': "select /* zebra CANARIO4 */ 1",
    'aninhado': "select /* a /* b */ CANARIO5 */ 1 /* CANARIO6",
    'literal': "select 'x--y' as a, 1 -- CANARIO7",
    'simples': "select id from public.properties where ativo",
}


def main():
    banco = sys.argv[1] if len(sys.argv) > 1 else 'postgres'
    textos = list(CASOS.values()) + ['select 1 -- CANARIO8', 'a /* CANARIO9 */']
    linhas = []
    for i, v in enumerate(textos, 1):
        obj = f"jsonb_build_object('definicao', $caso${v}$caso$, 'qual', $caso${v}$caso$)"
        linhas.append((i, obj))

    def base(n):   # o bloco 2 devolve um objeto por linha; os blocos 1, 3 e 4, uma lista de objetos
        corpo = ' union all '.join(f"select '{i}'::text as id, 'T'::text as consulta, 'teste'::text as descricao, "
                                   f"{o if n == 2 else 'jsonb_build_array(' + o + ')'} as resultado" for i, o in linhas)
        return f'with recursive b0 as ({corpo}),\n'
    falhas = 0
    for n in (1, 2, 3, 4):
        bloco = open(os.path.join(AQUI, '..', 'h3b-coleta', f'bloco{n}.sql'), encoding='utf-8', newline='').read()
        for scs in ('on', 'off'):
            r = subprocess.run(['psql', '-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', banco], text=True, capture_output=True,
                               input=base(n) + bloco[bloco.index(MARCA):], env=dict(os.environ, PGOPTIONS=f'-c standard_conforming_strings={scs}'))
            bom = r.returncode == 0 and 'CANARIO' not in r.stdout and 'from public.properties where ativo' in r.stdout
            falhas += not bom
            print(f'bloco{n} scs={scs}: {"OK" if bom else "FALHOU"}', r.stderr[:600] if r.returncode else '')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
