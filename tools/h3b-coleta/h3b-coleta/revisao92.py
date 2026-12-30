# Revisão 9.2 da coleta R9 (30/12/2026): nenhum conteúdo de comentário sai nos textos exibidos (ACL inalterada).
# Uma substituição, igual nos 4 blocos, no CTE "seguros": depois de toda a máscara, "/*" até o fim do texto vira
# "[omitido]" e "--" até o fim da linha vira "--[omitido]". Não interpreta strings: erra para o lado de remover.
# Aplica-se sobre a revisão 9.1. Uso: python3 -I -B revisao92.py <bloco91.sql>  → imprime o bloco 9.2.
import sys

ANTES = """         case
           when m.modo = 'acl' then m.original
           when m.modo = 'texto' and m.todos_literais and position('''' in m.original) > 0
             then '[omitido: literal em contexto sensível sem leitura segura do SQL]'
           when (select v.vestigio from verificacao v where v.id = m.id and v.caminho = m.caminho
                 order by v.n desc limit 1)
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
"""

DEPOIS = """         case
           when m.modo = 'acl' then m.original
           else regexp_replace(regexp_replace(
             case
               when m.modo = 'texto' and m.todos_literais and position('''' in m.original) > 0
                 then '[omitido: literal em contexto sensível sem leitura segura do SQL]'
               when (select v.vestigio from verificacao v where v.id = m.id and v.caminho = m.caminho
                     order by v.n desc limit 1)
                 then '[omitido: possível segredo não mascarado com segurança]'
               else m.mascarado
             end,
             '/[*].*$', '[omitido]'), '--[^' || chr(10) || chr(13) || ']*', '--[omitido]', 'g')
         end as texto_seguro
"""


def _troca(texto, antes, depois):
    if texto.count(antes) != 1:
        raise ValueError('trecho da revisão 9.2 não encontrado exatamente uma vez')
    return texto.replace(antes, depois)


def aplica(texto):
    return _troca(texto, ANTES, DEPOIS)


def reverte(texto):
    return _troca(texto, DEPOIS, ANTES)


if __name__ == '__main__':
    sys.stdout.write(aplica(open(sys.argv[1], encoding='utf-8').read()))
