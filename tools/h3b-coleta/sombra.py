# Monta a consulta de sombra R10 (E1 + E2) de um bloco R9 de coleta, para execução MANUAL pelo operador.
#
# A sombra é um comando SEPARADO: o bloco R9 (h3b-coleta/bloco{n}.sql) não é editado nem conectado a ela. A consulta
# montada = prefixo do bloco R9 até o motor de proteção (só as consultas de catálogo que formam b0) + leitura das folhas
# SQL de b0 + sombra gerada (h3b-r10-e2/sombra-e2-impl.sql, que contém a E1 byte a byte) + consulta final.
# Nada aqui roda sozinho: sem agendamento, sem gatilho, sem uso pelo app ou pelo build. Só imprime SQL.
#
# Uso:
#   python3 -I -B sombra.py monta <1|2|3|4> > /tmp/sombra-bloco<n>.sql          (E1 + E2)
#   python3 -I -B sombra.py monta-e3 <1|2|3|4> > /tmp/sombra-e3-bloco<n>.sql    (E1 + E2 + E3)
#   psql -X -q -A -t -v ON_ERROR_STOP=1 -d <banco> -f /tmp/sombra-bloco<n>.sql
# A saída de "monta" já vem dentro de uma transação READ ONLY com statement_timeout e lock_timeout locais e termina
# com ROLLBACK; qualquer erro (inclusive tempo esgotado) para o psql sem saída parcial da consulta.
import hashlib, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
R9 = os.path.join(AQUI, 'h3b-coleta')
SOMBRA = os.path.join(AQUI, 'h3b-r10-e2', 'sombra-e2-impl.sql')
SOMBRA_E3 = os.path.join(AQUI, 'h3b-r10-e3', 'sombra-e3.sql')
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

# Consulta final do modo e3: decisão combinada da E3 por campo (só observação; nada é aplicado à R9). A projeção montada
# só aparece quando a decisão das regras é MASCARADO; com candidata NULL (coleta integrada, §7.1 do desenho) a decisão
# combinada fica OMITIDO por G8:candidata_ausente e decisao_regras mostra o que as regras R1–R9 decidiriam.
FINAL_E3 = """select c.id, row_to_json(z)::text as detalhe from sb3_campo c
cross join lateral (select c.decisao_e1, c.decisao_regras, c.decisao_e3, c.motivos,
                           -- só o hash da projeção (nunca o texto): a saída da sombra não expõe conteúdo além do da R9
                           case when c.decisao_regras = 'MASCARADO' then
                             encode(sha256(convert_to(c.texto_proj, getdatabaseencoding())), 'hex') end as projecao_sha256) z
order by c.id collate "C"
"""

# Política fixa da transação (únicas configurações que a ferramenta altera, sempre com SET LOCAL):
#   statement_timeout: inteiro em milissegundos, de 1 a 900000 (padrão 900000 = 900 s; só pode ser REDUZIDO, nunca
#                      desligado nem ampliado; o valor é validado como inteiro e escrito pela própria ferramenta);
#   lock_timeout = 5000 ms e jit = off: fixos, sem parâmetro.
# Nenhum texto do chamador é interpolado nas configurações.
TIMEOUT_MAX_MS = 900000
LOCK_TIMEOUT_MS = 5000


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


def sombra_e3():
    return open(SOMBRA_E3, encoding='utf-8').read()


def monta(n, final=FINAL_OPERADOR, sb=None):
    """Consulta pura (sem transação): prefixo R9 + folhas + sombra + consulta final."""
    return prefixo(n) + FOLHAS + (sombra() if sb is None else sb) + '\n' + final + ';\n'


def envolve(consulta, statement_timeout_ms=TIMEOUT_MAX_MS):
    """Transação somente leitura com a política fixa acima e ROLLBACK ao final; ON_ERROR_STOP no psql."""
    if type(statement_timeout_ms) is not int or not 1 <= statement_timeout_ms <= TIMEOUT_MAX_MS:
        raise ValueError(f'statement_timeout_ms deve ser inteiro de 1 a {TIMEOUT_MAX_MS}')
    return ('\\set ON_ERROR_STOP on\n'
            'begin transaction isolation level repeatable read, read only;\n'
            f"set local statement_timeout = {statement_timeout_ms:d};\n"
            f"set local lock_timeout = {LOCK_TIMEOUT_MS:d};\n"
            "set local jit = off;\n"
            + consulta + 'rollback;\n')


def monta_e3(n):
    """Consulta pura do modo e3: prefixo R9 + folhas + sombra E1+E2+E3 + decisão combinada por campo."""
    return monta(n, final=FINAL_E3, sb=sombra_e3())


def main(argv):
    if len(argv) != 3 or argv[1] not in ('monta', 'monta-e3') or argv[2] not in ('1', '2', '3', '4'):
        sys.exit('uso: python3 -I -B sombra.py monta|monta-e3 <1|2|3|4>')
    sys.stdout.write(envolve((monta if argv[1] == 'monta' else monta_e3)(int(argv[2]))))


if __name__ == '__main__':
    main(sys.argv)
