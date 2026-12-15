# Monta a consulta de sombra R10 (E1 + E2) de um bloco R9 de coleta, para execução MANUAL pelo operador.
#
# A sombra é um comando SEPARADO: o bloco R9 (h3b-coleta/bloco{n}.sql) não é editado nem conectado a ela. A consulta
# montada = prefixo do bloco R9 até o motor de proteção (só as consultas de catálogo que formam b0) + leitura das folhas
# SQL de b0 + sombra gerada (h3b-r10-e2/sombra-e2-impl.sql, que contém a E1 byte a byte) + consulta final.
# Nada aqui roda sozinho: sem agendamento, sem gatilho, sem uso pelo app ou pelo build. Só imprime SQL.
#
# Uso:
#   python3 -I -B sombra.py monta <1|2|3|4> > /tmp/sombra-bloco<n>.sql
#   psql -X -q -A -t -v ON_ERROR_STOP=1 -d <banco> -f /tmp/sombra-bloco<n>.sql
# A saída de "monta" já vem dentro de uma transação READ ONLY com statement_timeout e lock_timeout locais e termina
# com ROLLBACK; qualquer erro (inclusive tempo esgotado) para o psql sem saída parcial da consulta.
import hashlib, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
R9 = os.path.join(AQUI, 'h3b-coleta')
SOMBRA = os.path.join(AQUI, 'h3b-r10-e2', 'sombra-e2-impl.sql')
MARCA_MOTOR = '-- ===== MOTOR DE PROTEÇÃO'

# Leitura das folhas SQL de b0: cópia literal de auditoria/h3b-r10-e1/mede-blocos-e1.py (E1 aprovada, 65cc4213).
FOLHAS = """sb_folhas as (
  select b.id::text as id, array[]::text[] as caminho, b.resultado as valor from b0 b
  union all
  select f.id, f.caminho || c.chave, c.valor
  from sb_folhas f
  cross join lateral (
    select k.key as chave, k.value as valor
    from jsonb_each(case when jsonb_typeof(f.valor) = 'object' then f.valor else '{}'::jsonb end) k
    union all
    select (e.ord - 1)::text, e.val
    from jsonb_array_elements(case when jsonb_typeof(f.valor) = 'array' then f.valor else '[]'::jsonb end) with ordinality as e(val, ord)
  ) c
),
entradas_sombra as (
  select f.id || ':' || array_to_string(f.caminho, '.') as id, f.valor #>> '{}' as texto, null::text as candidata, 'sql'::text as modo_residual
  from sb_folhas f
  where jsonb_typeof(f.valor) = 'string'
    and f.caminho[cardinality(f.caminho)] in ('definicao', 'qual', 'with_check', 'indexdef', 'column_default')
),
"""

# Consulta final do operador: decisão da E1 por campo e anotações da E2 (só observação; nada é aplicado à R9).
FINAL_OPERADOR = """select z.motor, z.id, z.detalhe from (
  select 'E1' as motor, r.id, row_to_json(r)::text as detalhe from sb_resultado r
  union all
  select 'E2', a.id, row_to_json(a)::text from sb2_anot a
) z
order by z.motor, z.id collate "C", z.detalhe collate "C"
"""

# Únicas configurações de sessão que a ferramenta altera, sempre com SET LOCAL (valem só dentro da transação).
CONFIG_LOCAL = (('statement_timeout', '900s'), ('lock_timeout', '5s'), ('jit', 'off'))


def bloco(n):
    if n not in (1, 2, 3, 4):
        raise ValueError('bloco deve ser 1, 2, 3 ou 4')
    return open(os.path.join(R9, f'bloco{n}.sql'), encoding='utf-8').read()


def prefixo(n):
    b = bloco(n)
    if b.count(MARCA_MOTOR) != 1:
        raise ValueError(f'bloco{n}.sql sem marcador único do motor de proteção')
    return b[:b.index(MARCA_MOTOR)]


def sombra():
    return open(SOMBRA, encoding='utf-8').read()


def monta(n, final=FINAL_OPERADOR, sb=None):
    """Consulta pura (sem transação): prefixo R9 + folhas + sombra + consulta final."""
    return prefixo(n) + FOLHAS + (sombra() if sb is None else sb) + '\n' + final + ';\n'


def envolve(consulta, config=CONFIG_LOCAL):
    """Transação somente leitura, configurações locais autorizadas, ROLLBACK ao final; ON_ERROR_STOP no psql."""
    for nome, _ in config:
        if nome not in dict(CONFIG_LOCAL):
            raise ValueError('configuração não autorizada: ' + nome)
    linhas = ['\\set ON_ERROR_STOP on', 'begin transaction isolation level repeatable read, read only;']
    linhas += [f"set local {nome} = '{valor}';" for nome, valor in config]
    return '\n'.join(linhas) + '\n' + consulta + 'rollback;\n'


def main(argv):
    if len(argv) != 3 or argv[1] != 'monta' or argv[2] not in ('1', '2', '3', '4'):
        sys.exit('uso: python3 -I -B sombra.py monta <1|2|3|4>')
    sys.stdout.write(envolve(monta(int(argv[2]))))


if __name__ == '__main__':
    main(sys.argv)
