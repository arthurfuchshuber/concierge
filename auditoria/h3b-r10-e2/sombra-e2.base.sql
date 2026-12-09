-- ===== SOMBRA R10 · E2: ANOTAÇÕES (decodificação, nomes, papel, posição, dobra, segmentos, alinhamento) =====
-- Acrescentada depois das CTEs da sombra E1 aprovada (65cc421), que não são alteradas. Lê só sb_ent, sb_tok, sb_sig3,
-- sb_dinamico e sb_lim.
-- Produz só sb2_anot(id, componente, alvo, posicao, valor, classe, evidencia). Não toca sb_diag nem sb_resultado.
-- Somente SELECT; sem DDL, extensão ou função criada; léxico em VALUES (gerado de lexico-e2.tsv); todo padrão com barra
-- invertida em E''; sem lower/upper/initcap (dobra de caixa ASCII por translate); chr/convert_from/normalize e casts
-- numéricos só dentro de CASE com guarda sobre o dado; codificação do servidor lida em tempo de execução.
sb2_cfg as (
  select current_setting('server_encoding') as enc
),
sb2_lex(tipo, termo) as (values
@@LEXICO@@
),
-- palavras-chave: símbolo próprio na codificação estrutural (um caractere por token significativo)
sb2_kw(kw, sym) as (values
  ('set', 'S'), ('declare', 'D'), ('select', 'Q'), ('with', 'Q'), ('as', 'a'), ('null', 'Z'), ('true', 'b'),
  ('false', 'b'), ('collate', 'k'), ('variadic', 'w'), ('case', 'c'), ('when', 'c'), ('then', 'c'), ('else', 'c'),
  ('end', 'c'), ('execute', 'e'), ('return', 'e'), ('raise', 'e'), ('perform', 'e'), ('in', 'i'),
  ('from', 'K'), ('where', 'K'), ('and', 'K'), ('or', 'K'), ('not', 'K'), ('on', 'K'), ('is', 'K'), ('order', 'K'),
  ('by', 'K'), ('group', 'K'), ('having', 'K'), ('limit', 'K'), ('offset', 'K'), ('if', 'K'), ('elsif', 'K'),
  ('loop', 'K'), ('while', 'K'), ('for', 'K'), ('foreach', 'K'), ('returns', 'K'), ('returning', 'K'),
  ('into', 'K'), ('values', 'K'), ('update', 'K'), ('insert', 'K'), ('delete', 'K'), ('begin', 'K'), ('using', 'K'),
  ('distinct', 'K'), ('all', 'K'), ('any', 'K'), ('some', 'K'), ('like', 'K'), ('ilike', 'K'), ('similar', 'K'),
  ('between', 'K'), ('exists', 'K'), ('join', 'K'), ('left', 'K'), ('right', 'K'), ('inner', 'K'), ('outer', 'K'),
  ('full', 'K'), ('cross', 'K'), ('union', 'K'), ('intersect', 'K'), ('except', 'K'), ('create', 'K'),
  ('alter', 'K'), ('drop', 'K'), ('grant', 'K'), ('revoke', 'K'), ('table', 'K'), ('language', 'K'),
  ('security', 'K'), ('definer', 'K'), ('stable', 'K'), ('immutable', 'K'), ('volatile', 'K'), ('strict', 'K'),
  ('notice', 'K'), ('exception', 'K'), ('constant', 'K'), ('default', 'K'), ('asc', 'K'), ('desc', 'K'),
  ('nulls', 'K'), ('over', 'K'), ('partition', 'K'), ('window', 'K'), ('filter', 'K'), ('within', 'K'),
  ('lateral', 'K'), ('only', 'K'), ('cascade', 'K'), ('restrict', 'K'), ('cast', 'K'), ('array', 'K'),
  ('interval', 'K'), ('escape', 'K'), ('do', 'K'), ('continue', 'K'), ('exit', 'K'), ('call', 'K')),
-- [S] tokens significativos da E1 com dobra ASCII, palavra-chave e símbolo estrutural
sb2_s0 as (
  -- k (bigint de row_number) vira int com guarda: a E1 limita a 50.000 tokens por entrada
  select s.id, s.modo, s.n, case when s.k between 1 and 2147483647 then s.k::int end as k, s.pos, s.tok, s.tipo,
         s.prof, s.grp, s.seg,
         case when s.tipo = 'identificador'
              then translate(s.tok, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') end as dob
  from sb_sig3 s
),
sb2_s as materialized (
  select s.*,
         case
           when s.tipo = 'identificador' then coalesce(w.sym, 'I')
           when s.tipo in ('ident_aspas', 'ident_unicode') then 'I'
           when s.tipo = 'parametro' then 'p'
           when s.tipo = 'literal' and s.tok ~ '^[BbXx]''' then 'X'
           when s.tipo in ('literal', 'literal_dolar') then 'L'
           when s.tipo = 'numero' then 'N'
           when s.tok = '.' then '.'
           when s.tok in ('(', '[') then '('
           when s.tok in (')', ']') then ')'
           when s.tok = '::' then 'C'
           when s.tok in ('=', '<>', '!=') then '='
           when s.tok in ('<', '<=', '>', '>=') then 'o'
           when s.tok = ':=' then 'A'
           when s.tok = '=>' then 'R'
           when s.tok = '||' then 'P'
           when s.tok = ',' then ','
           when s.tok = ';' then ';'
           when s.tok in ('->', '->>', '#>', '#>>', '?') then 'J'
           else 'x'
         end as sym
  from sb2_s0 s
  left join sb2_kw w on w.kw = s.dob
),
-- cadeia de símbolos por entrada e leitura: o caractere k corresponde ao token significativo k
sb2_str as materialized (
  select s.id, s.modo, string_agg(s.sym, '' order by s.k) as str, max(s.k) as kmax
  from sb2_s s group by s.id, s.modo
),
-- pares de delimitadores (mesma técnica do G7 da E1): fechamento ↔ último abridor do mesmo nível
sb2_par0 as (
  select s.id, s.modo, s.n, s.k, s.tok, s.prof,
         lag(s.k) over (partition by s.id, s.modo, case when s.tok in ('(', '[') then s.prof else s.prof + 1 end
                        order by s.n) as k_ab,
         lag(s.tok) over (partition by s.id, s.modo, case when s.tok in ('(', '[') then s.prof else s.prof + 1 end
                          order by s.n) as tok_ab
  from sb2_s s where s.tok in ('(', '[', ')', ']')
),
-- grupo = (abridor, fechamento); profundidade do conteúdo = prof do abridor; chamador = token antes do abridor
sb2_grp as materialized (
  select p.id, p.modo, p.k_ab, p.k as k_fe, a.prof as d,
         c.k as k_cham, c.sym as sym_cham, c.dob as dob_cham, c.tipo as tipo_cham,
         q.dob as dob_esquema, (q.k is not null) as qualificado
  from sb2_par0 p
  join sb2_s a on a.id = p.id and a.modo = p.modo and a.k = p.k_ab
  left join sb2_s c on c.id = p.id and c.modo = p.modo and c.k = p.k_ab - 1
  left join sb2_s d0 on d0.id = p.id and d0.modo = p.modo and d0.k = p.k_ab - 2 and d0.tok = '.'
  left join sb2_s q on q.id = p.id and q.modo = p.modo and q.k = p.k_ab - 3 and d0.k is not null
  where p.tok in (')', ']') and p.tok_ab in ('(', '[')
),
-- [D] DECODIFICAÇÃO (§2.2). Forma de cada token de texto, corpo sem delimitadores e modo de escape por leitura.
sb2_d0 as (
  select s.id, s.modo, s.k, s.pos, s.tok, s.tipo,
         case
           when s.tipo = 'literal_dolar' then 'DOLAR'
           when s.tipo = 'literal' and s.tok ~ '^[BbXx]''' then 'BIT'
           when s.tipo = 'literal' and s.tok ~ '^[Ee]''' then 'E'
           when s.tipo = 'literal' and s.tok ~ '^[Uu]&''' then 'U'
           when s.tipo = 'literal' and s.tok ~ '^[Nn]''' then 'N'
           when s.tipo = 'literal' then 'S'
           when s.tipo = 'ident_unicode' then 'UI'
           when s.tipo = 'ident_aspas' then 'QI'
           else 'II'
         end as forma,
         (nx.dob = 'uescape') as uescape
  from sb2_s s
  left join sb2_s nx on nx.id = s.id and nx.modo = s.modo and nx.k = s.k + 1
  where s.tipo in ('literal', 'literal_dolar', 'ident_unicode', 'ident_aspas', 'identificador')
),
sb2_d1 as (
  select d.*,
         case d.forma
           when 'DOLAR' then substring(d.tok from E'^\\$[^$]*\\$(.*)\\$[^$]*\\$$')
           when 'E' then substr(d.tok, 3, length(d.tok) - 3)
           when 'N' then substr(d.tok, 3, length(d.tok) - 3)
           when 'S' then substr(d.tok, 2, length(d.tok) - 2)
           when 'U' then substr(d.tok, 4, length(d.tok) - 4)
           when 'UI' then substr(d.tok, 4, length(d.tok) - 4)
           when 'QI' then substr(d.tok, 2, length(d.tok) - 2)
           else d.tok
         end as corpo,
         case
           when d.forma = 'BIT' then 'NAO_TEXTO'
           when d.forma in ('U', 'UI') and d.uescape then 'UESCAPE'
           when d.forma = 'U' and d.modo = 'off' then 'U_SCS_OFF'
           when d.forma in ('U', 'UI') then 'ESC_U'
           when d.forma = 'E' or (d.forma in ('S', 'N') and d.modo = 'off') then 'ESC_E'
           else 'CRU'
         end as esc
  from sb2_d0 d
),
-- pedaços: escape, aspas duplicadas ou trecho sem escape (alternância POSIX = maior casamento)
sb2_d2 as (
  select d.id, d.modo, d.k, m.o as p, m.t[1] as pc, d.esc
  from sb2_d1 d
  cross join lateral regexp_matches(d.corpo,
    E'\\\\(?:[0-7]{1,3}|x[0-9A-Fa-f]{1,2}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)|''''|[^\\\\'']+', 'g')
    with ordinality as m(t, o)
  where d.esc = 'ESC_E'
  union all
  select d.id, d.modo, d.k, m.o, m.t[1], d.esc
  from sb2_d1 d
  cross join lateral regexp_matches(d.corpo,
    case when d.forma = 'U' then E'\\\\\\\\|\\\\\\+[0-9A-Fa-f]{6}|\\\\[0-9A-Fa-f]{4}|\\\\|''''|[^\\\\'']+'
         else E'\\\\\\\\|\\\\\\+[0-9A-Fa-f]{6}|\\\\[0-9A-Fa-f]{4}|\\\\|""|[^\\\\"]+' end, 'g')
    with ordinality as m(t, o)
  where d.esc = 'ESC_U'
),
-- valor de cada pedaço: classe (OCT, HEX, UNI, INC, CHR, BS, INV, QQ, TXT) → tipo t (texto), c (ponto de código),
-- y (byte cru >= 0x80) ou e (erro, com motivo)
sb2_d3 as (
  select x.id, x.modo, x.k, x.p, x.pc, x.cls,
         case
           when x.cls = 'OCT' then case when x.v8 = 0 then 'e' when x.v8 < 128 then 'c' else 'y' end
           when x.cls = 'HEX' then case when x.vh = 0 then 'e' when x.vh < 128 then 'c' else 'y' end
           when x.cls = 'UNI' then case when x.vh = 0 or x.vh > 1114111 then 'e' else 'c' end
           when x.cls in ('INC', 'INV') then 'e'
           else 't'
         end as tp,
         case when x.cls = 'OCT' then x.v8 when x.cls in ('HEX', 'UNI') then x.vh end as v,
         case
           when x.cls = 'OCT' and x.v8 = 0 then 'octal_zero'
           when x.cls = 'HEX' and x.vh = 0 then 'hex_zero'
           when x.cls = 'UNI' and x.vh = 0 then 'unicode_zero'
           when x.cls = 'UNI' and x.vh > 1114111 then 'unicode_fora_do_intervalo'
           when x.cls = 'INC' then 'unicode_incompleto'
           when x.cls = 'INV' then 'escape_unicode_invalido'
         end as erro,
         case x.cls
           when 'CHR' then case substr(x.pc, 2, 1) when 'b' then chr(8) when 'f' then chr(12) when 'n' then chr(10)
                                                when 'r' then chr(13) when 't' then chr(9) else substr(x.pc, 2, 1) end
           when 'BS' then E'\\'
           when 'QQ' then substr(x.pc, 1, 1)
           when 'TXT' then x.pc
         end as txt
  from (
    select y.*,
           -- octal: até 3 dígitos, valor módulo 256 (como o PostgreSQL); aritmética por ascii(), sem cast
           case when y.cls = 'OCT' then
             (case length(y.pc) - 1
                when 1 then ascii(substr(y.pc, 2, 1)) - 48
                when 2 then (ascii(substr(y.pc, 2, 1)) - 48) * 8 + ascii(substr(y.pc, 3, 1)) - 48
                else (ascii(substr(y.pc, 2, 1)) - 48) * 64 + (ascii(substr(y.pc, 3, 1)) - 48) * 8
                     + ascii(substr(y.pc, 4, 1)) - 48 end) % 256 end as v8,
           -- hexadecimal: só sobre 1–8 dígitos já casados; ('x' || lpad(h, 16, '0'))::bit(64)::bigint não estoura
           case when y.cls in ('HEX', 'UNI') and substring(y.pc from '([0-9A-Fa-f]+)$') ~ '^[0-9A-Fa-f]{1,8}$' then
             ('x' || lpad(substring(y.pc from '([0-9A-Fa-f]+)$'), 16, '0'))::bit(64)::bigint
           end as vh
    from (
      select z.*,
             case
               when z.esc = 'ESC_E' then
                 case when z.pc ~ E'^\\\\[0-7]{1,3}$' then 'OCT'
                      when z.pc ~ E'^\\\\x[0-9A-Fa-f]{1,2}$' then 'HEX'
                      when z.pc ~ E'^\\\\u[0-9A-Fa-f]{4}$' or z.pc ~ E'^\\\\U[0-9A-Fa-f]{8}$' then 'UNI'
                      when z.pc in (E'\\u', E'\\U') then 'INC'
                      when z.pc ~ E'^\\\\' then 'CHR'
                      when z.pc = '''''' then 'QQ'
                      else 'TXT' end
               else
                 case when z.pc = E'\\\\' then 'BS'
                      when z.pc ~ E'^\\\\[0-9A-Fa-f]{4}$' or z.pc ~ E'^\\\\\\+[0-9A-Fa-f]{6}$' then 'UNI'
                      when z.pc = E'\\' then 'INV'
                      when z.pc in ('''''', '""') then 'QQ'
                      else 'TXT' end
             end as cls
      from sb2_d2 z
    ) y
  ) x
),
-- pares substitutos: alto (D800–DBFF) seguido imediatamente de baixo (DC00–DFFF) vira um ponto de código
sb2_d4 as (
  select z.*,
         case
           when z.tp = 'c' and z.v between 55296 and 56319 and z.prox_tp = 'c' and z.prox_v between 56320 and 57343
             then 'par_alto'
           when z.tp = 'c' and z.v between 56320 and 57343 and z.ant_tp = 'c' and z.ant_v between 55296 and 56319
             then 'par_baixo'
           when z.tp = 'c' and z.v between 55296 and 57343 then 'substituto_isolado'
         end as subst
  from (
    select d.*, lead(d.tp) over w as prox_tp, lead(d.v) over w as prox_v,
           lag(d.tp) over w as ant_tp, lag(d.v) over w as ant_v
    from sb2_d3 d
    window w as (partition by d.id, d.modo, d.k order by d.p)
  ) z
),
-- bytes crus consecutivos formam uma sequência; só vira texto se for UTF-8 estrito e o servidor for UTF8
sb2_d5 as (
  select d.*, (select c.enc from sb2_cfg c) as enc,
         case when d.tp = 'y' then d.p - row_number() over (partition by d.id, d.modo, d.k, d.tp order by d.p) end as ilha
  from sb2_d4 d
),
sb2_d6 as (
  select d.id, d.modo, d.k, d.ilha, min(d.p) as p0,
         string_agg(lpad(to_hex(d.v), 2, '0'), '' order by d.p) as hx, max(d.enc) as enc
  from sb2_d5 d where d.tp = 'y' group by d.id, d.modo, d.k, d.ilha
),
sb2_d7 as (
  select h.*,
         h.hx ~ ('^(?:[0-7][0-9a-f]|(?:c[2-9a-f]|d[0-9a-f])[89ab][0-9a-f]|e0[ab][0-9a-f][89ab][0-9a-f]'
                 || '|(?:e[1-9a-c]|e[ef])[89ab][0-9a-f][89ab][0-9a-f]|ed[89][0-9a-f][89ab][0-9a-f]'
                 || '|f0[9ab][0-9a-f][89ab][0-9a-f][89ab][0-9a-f]|f[1-3][89ab][0-9a-f][89ab][0-9a-f][89ab][0-9a-f]'
                 || '|f48[0-9a-f][89ab][0-9a-f][89ab][0-9a-f])+$') as utf8_estrito
  from sb2_d6 h
),
sb2_d8 as (
  select d.id, d.modo, d.k, d.p,
         case
           when d.tp = 'e' then d.erro
           when d.subst = 'substituto_isolado' then 'substituto_isolado'
           when d.tp = 'c' and d.subst is null and d.v > 127 and d.enc <> 'UTF8' then 'codificacao_nao_utf8'
           when d.tp = 'c' and d.subst = 'par_alto' and d.enc <> 'UTF8' then 'codificacao_nao_utf8'
           when d.tp = 'y' and d.enc <> 'UTF8' then 'codificacao_nao_utf8'
           when d.tp = 'y' and not h.utf8_estrito then 'utf8_invalido'
         end as erro,
         case
           when d.tp = 't' then d.txt
           when d.subst = 'par_baixo' then ''
           when d.tp = 'c' then
             case when d.subst = 'par_alto' then
                    case when d.enc = 'UTF8' then chr((65536 + (d.v - 55296) * 1024 + (d.prox_v - 56320))::int) end
                  when d.v between 1 and 127
                       or (d.enc = 'UTF8' and d.v between 128 and 1114111 and d.v not between 55296 and 57343)
                    then chr(d.v::int) end
           when d.tp = 'y' then
             case when d.p = h.p0 and d.enc = 'UTF8' and h.utf8_estrito then convert_from(decode(h.hx, 'hex'), 'UTF8')
                  when d.enc = 'UTF8' and h.utf8_estrito then '' end
         end as val
  from sb2_d5 d
  left join sb2_d7 h on h.id = d.id and h.modo = d.modo and h.k = d.k and h.ilha = d.ilha and d.tp = 'y'
),
sb2_d9 as (
  select d.id, d.modo, d.k,
         (array_agg(d.erro order by d.p) filter (where d.erro is not null))[1] as erro,
         string_agg(d.val, '' order by d.p) as val
  from sb2_d8 d group by d.id, d.modo, d.k
),
-- valor por token de texto: decodificavel, valor (nulo se não decodificável), motivo
sb2_dec as materialized (
  select d.id, d.modo, d.k, d.pos, d.tok, d.tipo, d.forma, d.esc,
         case
           when d.esc = 'NAO_TEXTO' then null
           when d.esc in ('UESCAPE', 'U_SCS_OFF') then false
           when d.esc in ('ESC_E', 'ESC_U') then coalesce(x.erro is null, true)
           else true
         end as decodificavel,
         case
           when d.esc = 'NAO_TEXTO' then 'nao_texto'
           when d.esc = 'UESCAPE' then 'uescape'
           when d.esc = 'U_SCS_OFF' then 'u&_com_scs_off'
           else x.erro
         end as motivo,
         case
           when d.esc in ('NAO_TEXTO', 'UESCAPE', 'U_SCS_OFF') then null
           when d.esc in ('ESC_E', 'ESC_U') then case when x.erro is null then coalesce(x.val, '') end
           when d.forma = 'S' or d.forma = 'N' then replace(d.corpo, '''''', '''')
           when d.forma = 'QI' then replace(d.corpo, '""', '"')
           else d.corpo
         end as valor
  from sb2_d1 d
  left join sb2_d9 x on x.id = d.id and x.modo = d.modo and x.k = d.k
),
-- grupo que envolve cada token (abridor do mesmo nível mais recente) e seu chamador
sb2_env as materialized (
  select x.id, x.modo, x.k, x.k_env, g.k_cham, g.sym_cham, g.dob_cham, g.qualificado, g.dob_esquema
  from (
    select s.id, s.modo, s.k,
           case when s.prof > 0 and s.sym <> '(' then
             max(case when s.sym = '(' then s.k end) over (partition by s.id, s.modo, s.prof order by s.k) end as k_env
    from sb2_s s
  ) x
  left join sb2_grp g on g.id = x.id and g.modo = x.modo and g.k_ab = x.k_env
),
-- instrução com comando de papel (CREATE/ALTER ROLE|USER|GROUP), para OPCAO_COMANDO_SENSIVEL
sb2_si as materialized (
  select s.id, s.modo, s.k, lag(s.dob) over w as ant,
         sum(case when s.sym = ';' then 1 else 0 end) over w as instr
  from sb2_s s window w as (partition by s.id, s.modo order by s.k)
),
sb2_cmdrole as (
  select distinct s.id, s.modo, s.instr
  from sb2_si s join sb2_s t on t.id = s.id and t.modo = s.modo and t.k = s.k
  where t.dob in ('role', 'user', 'group') and s.ant in ('create', 'alter')
),
-- [Q] POSIÇÃO (§2.4), por contexto lexical sobre a cadeia de símbolos (janela de 128 tokens de cada lado)
sb2_q0 as (
  select s.id, s.modo, s.k, s.pos, s.tok, s.tipo, s.sym, s.dob,
         substr(t.str, greatest(1, s.k - 128), s.k - greatest(1, s.k - 128)) as esq,
         substr(t.str, s.k + 1, 128) as dir,
         e.k_env, e.sym_cham, e.dob_cham,
         a1.sym as s_ant, a1.dob as d_ant, s.seg,
         (r.instr is not null) as cmd_role
  from sb2_s s
  join sb2_str t on t.id = s.id and t.modo = s.modo
  join sb2_env e on e.id = s.id and e.modo = s.modo and e.k = s.k
  left join sb2_s a1 on a1.id = s.id and a1.modo = s.modo and a1.k = s.k - 1
  join sb2_si si on si.id = s.id and si.modo = s.modo and si.k = s.k
  left join sb2_cmdrole r on r.id = s.id and r.modo = s.modo and r.instr = si.instr
  where s.sym in ('I', 'L') or (s.tipo = 'identificador' and s.sym not in ('I', 'L'))
),
sb2_pos as materialized (
  select q.id, q.modo, q.k, q.pos, q.tok,
         case
           when q.sym not in ('I', 'L') then 'OUTRA'
           when q.sym = 'I' and q.dir ~ E'^\\.' then 'QUALIFICADOR'
           when q.sym = 'I' and q.dir ~ E'^\\(' then 'FUNCAO'
           when q.sym = 'I' and (q.s_ant = 'C' or (q.d_ant = 'as' and q.dob_cham = 'cast')) then 'TIPO'
           when q.sym = 'I' and q.esq ~ '[D;]I[IK]*$' and q.dir ~ E'^(?:\\([N,]*\\))?(?:\\(\\))*A' then 'TIPO'
           when q.tipo = 'identificador' and q.esq !~ E'\\.$'
                and exists (select 1 from sb2_lex l where l.tipo = 'FUNCAO_SEM_PARENTESES' and l.termo = q.dob)
             then 'FUNCAO_SEM_PARENTESES'
           when q.tipo = 'identificador' and q.dob = 'password' and q.cmd_role then 'OPCAO_COMANDO_SENSIVEL'
           when q.sym = 'I' and q.dir ~ E'^(?:\\.I)*=' and q.esq ~ E'S(?:[^;QSKce]*,)?(?:I\\.)*$' then 'ALVO_SET'
           when q.sym = 'I' and q.esq ~ '(?:D|;)$' and q.dir ~ E'^[IK]+(?:\\([N,]*\\))?(?:\\(\\))*A' then 'ALVO_DECLARACAO'
           when q.sym = 'I' and q.dir ~ E'^(?:\\.I)*A' then 'ALVO_ATRIBUICAO'
           when q.sym = 'I' and q.dir ~ '^R' and q.sym_cham = 'I' then 'PARAMETRO_NOMEADO'
           when q.sym = 'L' and q.esq ~ 'J$' then 'CHAVE_JSON'
           when q.sym = 'L' and q.dob_cham in ('jsonb_build_object', 'json_build_object') and q.sym_cham = 'I'
                and q.esq ~ '[(,]$' and q.dir ~ '^[,)]' and q.seg % 2 = 0 then 'ARG_CONSTRUTOR_CHAVE'
           -- valor à direita de SET col = (não é operando de comparação)
           when q.esq ~ E'S(?:[^;QSKce]*,)?(?:I\\.)*I=\\(*(?:I\\.)*$' then 'OUTRA'
           when (q.esq ~ E'(?:^|[KcSDe,;=ARoQi])\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*=')
             or (q.esq ~ E'=\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*(?:$|[KcS,;)=o])') then 'OPERANDO_COMPARACAO'
           when (q.esq ~ E'(?:^|[KcSDe,;=ARoQi])\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*o')
             or (q.esq ~ E'o\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*(?:$|[KcS,;)=o])') then 'OPERANDO_ORDEM'
           when q.esq ~ E'P\\(*(?:I\\.)*$' or q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*P' then 'OPERANDO_CONCAT'
           when q.sym_cham = 'I' then 'ARGUMENTO_FUNCAO'
           when q.esq ~ E'\\.$' then 'MEMBRO_QUALIFICADO'
           else 'OUTRA'
         end as posicao
  from sb2_q0 q
),
-- [P] PAPEL (§2.4): último componente de cada referência (identificador não seguido de '.'), lista exata do v3
sb2_papel as materialized (
  select s.id, s.modo, s.k, s.pos,
         substr(e.texto, z.pos, s.pos + length(s.tok) - z.pos) as referencia,
         case
           when s.tipo = 'ident_unicode' and not d.decodificavel then 'INDETERMINADO'
           else coalesce((select max(case l.tipo when 'PAPEL_CHAVE' then 'CHAVE' when 'PAPEL_VALOR' then 'VALOR'
                                                 else 'CLASSIFICADOR' end)
                            from sb2_lex l where l.tipo like 'PAPEL%'
                              and l.termo = case when s.tipo = 'identificador' then s.dob else d.valor end), 'DESCONHECIDO')
         end as papel,
         s.tipo
  from sb2_s s
  join sb2_q0 q on q.id = s.id and q.modo = s.modo and q.k = s.k
  left join sb2_dec d on d.id = s.id and d.modo = s.modo and d.k = s.k
  join sb2_s z on z.id = s.id and z.modo = s.modo and z.k = s.k - length(substring(q.esq from E'(?:I\\.)*$'))
  join sb_ent e on e.id = s.id
  where s.sym = 'I' and q.dir !~ E'^\\.'
),
-- [F] DOBRA DE CONSTANTES (§2.5, §2.5.1). Avaliação de baixo para cima: a cada passo, os grupos ( ) mais profundos
-- viram um único átomo no lugar do fechamento. Átomos: T texto constante, Z NULL, N não texto, E recusado pelo PG,
-- D não decodificável, V variável, U função sem parênteses, F outra função, H concat fora de pg_catalog,
-- S subconsulta, O lista/linha, R constante não dobrável (motivo em mot), C ::, Y text/varchar, W outro tipo,
-- y tamanho/arranjo de tipo, k COLLATE, q nome da colação, w VARIADIC, P ||; demais símbolos como em sb2_s.
-- Prioridade dos motivos (o de menor ordem vence): erro_pg, variavel, subconsulta, funcao_sem_parenteses,
-- funcao_fora_da_lista, qualificado_fora, variadic, collate, cast_restrito, tipo_nao_texto, nao_decodificavel,
-- nao_expressao.
sb2_mot(rk, mot, atomo) as (values
  (1, 'erro_pg', 'E'), (2, 'variavel', 'V'), (3, 'subconsulta', 'S'), (4, 'funcao_sem_parenteses', 'U'),
  (5, 'funcao_fora_da_lista', 'F'), (6, 'qualificado_fora', 'H'), (7, 'variadic', 'R'), (8, 'collate', 'R'),
  (9, 'cast_restrito', 'R'), (10, 'tipo_nao_texto', 'R'), (11, 'nao_decodificavel', 'R'), (12, 'nao_expressao', 'O')),
-- entradas com || ou chamada de concat/concat_ws/chr/format (as demais não têm dobra a fazer)
sb2_fent as (
  select distinct s.id, s.modo from sb2_s s
  where s.sym = 'P' or (s.sym = 'I' and s.dob in ('concat', 'concat_ws', 'chr', 'format'))
),
-- atributos de cada grupo: chamador é tipo (tamanho/arranjo), início da expressão do grupo (chamador ou abridor)
sb2_gattr as materialized (
  select g.*,
         (c2.sym = 'C' or (c2.dob = 'as' and e.dob_cham = 'cast')) and g.sym_cham = 'I' as cham_tipo,
         case when g.sym_cham = 'I' and g.qualificado then g.k_cham - 2 when g.sym_cham = 'I' then g.k_cham
              else g.k_ab end as k_ini
  from sb2_grp g
  left join sb2_s c2 on c2.id = g.id and c2.modo = g.modo and c2.k = g.k_cham - 1
  left join sb2_env e on e.id = g.id and e.modo = g.modo and e.k = g.k_cham
),
sb2_r0 as (
  select s.id, s.modo, s.k, coalesce(e.k_env, 0) as gk, s.prof as d,
         f.k_ab as fecha, f.d as fecha_d,
         coalesce(c.k_ab, c2.k_ab) as cham, coalesce(c.d, c2.d) as cham_d,
         coalesce(c.cham_tipo, false) as cham_tipo,
         case
           when s.sym = 'L' then case when d.decodificavel then 'T' when d.esc = 'NAO_TEXTO' then 'N'
                                      when d.motivo in ('uescape', 'codificacao_nao_utf8') then 'D' else 'E' end
           when s.sym in ('N', 'b', 'X') then 'N'
           when s.sym = 'p' then 'V'
           when s.sym = 'I' and (a1.sym = 'C' or (a1.dob = 'as' and e.dob_cham = 'cast'))
             then case when s.dob in ('text', 'varchar') then 'Y' else 'W' end
           when s.sym = 'I' and a1.sym = 'k' then 'q'
           when s.sym = 'I' and s.tipo = 'identificador' and coalesce(a1.sym, '') <> '.'
                and coalesce(n1.sym, '') not in ('(', '.')
                and exists (select 1 from sb2_lex l where l.tipo = 'FUNCAO_SEM_PARENTESES' and l.termo = s.dob) then 'U'
           when s.sym = 'I' then 'V'
           else s.sym
         end as atomo,
         case when s.sym = 'L' and d.decodificavel then d.valor when s.sym = 'N' then s.tok end as v
  from sb2_s s
  join sb2_fent fe on fe.id = s.id and fe.modo = s.modo
  join sb2_env e on e.id = s.id and e.modo = s.modo and e.k = s.k
  left join sb2_dec d on d.id = s.id and d.modo = s.modo and d.k = s.k
  left join sb2_s a1 on a1.id = s.id and a1.modo = s.modo and a1.k = s.k - 1
  left join sb2_s n1 on n1.id = s.id and n1.modo = s.modo and n1.k = s.k + 1
  left join sb2_gattr f on f.id = s.id and f.modo = s.modo and f.k_fe = s.k
  -- chamador que faz parte da expressão do grupo: nome de função ou palavra-chave de construção (CAST, ARRAY, EXISTS,
  -- ANY/SOME/ALL, VALUES); operador, vírgula, := ou || antes do parêntese não são chamadores
  left join sb2_gattr c on c.id = s.id and c.modo = s.modo and c.k_cham = s.k
        and (c.sym_cham = 'I' or c.dob_cham in ('cast', 'array', 'exists', 'any', 'some', 'all', 'values'))
  left join sb2_gattr c2 on c2.id = s.id and c2.modo = s.modo and c2.qualificado and c2.sym_cham = 'I'
        and s.k in (c2.k_cham - 1, c2.k_cham - 2)
  where s.sym <> '('
),
sb2_red as materialized (
  with recursive r(it, id, modo, k, gk, d, fecha, fecha_d, cham, cham_d, cham_tipo, atomo, v, mot, linha, anot) as (
    select 0, x.id, x.modo, x.k, x.gk, x.d, x.fecha, x.fecha_d, x.cham, x.cham_d, x.cham_tipo, x.atomo, x.v,
           null::text, 'estado', null::text
    from sb2_r0 x
    union all
    select y.it + 1, y.id, y.modo, y.k, y.gk, y.d, y.fecha, y.fecha_d, y.cham, y.cham_d, y.cham_tipo,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_atomo else y.atomo end,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_v else y.v end,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_mot else y.mot end,
           lo.linha,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_anot end
    from (
      -- L5: resultado do grupo (usado só na linha do fechamento)
      select z.*,
             case
               when z.ga_cham_tipo then 'y'
               when z.e_concat and z.ga_qualificado and z.ga_dob_esquema is distinct from 'pg_catalog' then 'H'
               when z.e_concat then
                 case when z.g_nargs = 0 or (z.ga_dob_cham = 'concat_ws' and z.g_nargs = 1) then 'E'
                      when z.g_rk is not null then (select m.atomo from sb2_mot m where m.rk = z.g_rk)
                      when z.ga_dob_cham = 'concat_ws' and z.g_sep_nulo then 'Z'
                      else 'T' end
               when z.e_chr then
                 case when z.g_cs = 'N' and z.g_cp_ok then 'T' when z.g_cs = 'N' then 'E'
                      when z.g_rk = 2 then 'V' else 'F' end
               when z.ga_sym_cham = 'I' then 'F'
               when z.g_cs ~ '^Q' then 'S'
               when z.ga_dob_cham in ('in', 'values', 'array', 'exists', 'any', 'some', 'all') or z.g_cs ~ ','
                    or z.g_cs = '' then 'O'
               when z.g_rk is not null then (select m.atomo from sb2_mot m where m.rk = z.g_rk)
               when z.g_tem_z then 'Z'
               else 'T'
             end as g_atomo,
             case
               when z.ga_cham_tipo then null
               when z.e_concat and z.ga_qualificado and z.ga_dob_esquema is distinct from 'pg_catalog' then null
               when z.e_concat and z.ga_dob_cham = 'concat' and z.g_nargs > 0 and z.g_rk is null
                 then coalesce(z.g_concat, '')
               when z.e_concat and z.ga_dob_cham = 'concat_ws' and z.g_nargs > 1 and z.g_rk is null and not z.g_sep_nulo
                 then coalesce(z.g_concat_ws, '')
               when z.e_chr then case when z.g_cs = 'N' and z.g_cp_ok then chr(z.g_cp) end
               when z.ga_sym_cham = 'I' or z.g_cs ~ '^Q' or z.g_cs ~ ',' or z.g_cs = '' then null
               when z.ga_dob_cham in ('in', 'values', 'array', 'exists', 'any', 'some', 'all') then null
               when z.g_rk is null and not z.g_tem_z then coalesce(z.g_val, '')
             end as g_v,
             case
               when z.ga_cham_tipo then 'cast_restrito'
               when z.e_concat and z.ga_qualificado and z.ga_dob_esquema is distinct from 'pg_catalog' then 'qualificado_fora'
               when z.e_concat then
                 case when z.g_nargs = 0 or (z.ga_dob_cham = 'concat_ws' and z.g_nargs = 1) then 'erro_pg'
                      when z.g_rk is not null then (select m.mot from sb2_mot m where m.rk = z.g_rk)
                      when z.ga_dob_cham = 'concat_ws' and z.g_sep_nulo then 'resultado_nulo' end
               when z.e_chr then
                 case when z.g_cs = 'N' and z.g_cp_ok then null when z.g_cs = 'N' then 'erro_pg'
                      when z.g_rk = 2 then 'variavel' else 'funcao_fora_da_lista' end
               when z.ga_sym_cham = 'I' then 'funcao_fora_da_lista'
               when z.g_cs ~ '^Q' then 'subconsulta'
               when z.ga_dob_cham in ('in', 'values', 'array', 'exists', 'any', 'some', 'all') or z.g_cs ~ ','
                    or z.g_cs = '' then 'nao_expressao'
               when z.g_rk is not null then (select m.mot from sb2_mot m where m.rk = z.g_rk)
               when z.g_tem_z then 'resultado_nulo'
             end as g_mot,
             case when z.ga_sym_cham = 'I' and z.ga_dob_cham in ('concat', 'concat_ws', 'format') then z.ga_dob_cham end as g_anot
      from (
        -- L4: agregados do grupo
        select w.*,
               coalesce(string_agg(w.atomo, '') filter (where w.conteudo) over wg, '') as g_cs,
               count(*) filter (where w.conteudo and w.primeiro) over wg0 as g_nargs,
               min(w.a_rk) filter (where w.conteudo and w.primeiro) over wg0 as g_rk,
               coalesce(bool_or(w.a_nulo) filter (where w.conteudo and w.primeiro) over wg0, false) as g_tem_z,
               coalesce(bool_or(w.argn = 0 and w.a_nulo) filter (where w.conteudo and w.primeiro) over wg0, false) as g_sep_nulo,
               string_agg(w.v, '') filter (where w.conteudo and w.atomo = 'T') over wg as g_val,
               string_agg(w.a_val, '') filter (where w.conteudo and w.primeiro and not w.a_nulo) over wg as g_concat,
               string_agg(w.a_val, w.sep) filter (where w.conteudo and w.primeiro and not w.a_nulo and w.argn > 0) over wg as g_concat_ws,
               case when max(case when w.conteudo and w.atomo = 'N' then w.v end) over wg0 ~ '^[0-9]{1,7}$'
                    then (max(case when w.conteudo and w.atomo = 'N' then w.v end) over wg0)::int end as g_cp,
               coalesce(ga.cham_tipo, false) as ga_cham_tipo, ga.sym_cham as ga_sym_cham, ga.dob_cham as ga_dob_cham,
               coalesce(ga.qualificado, false) as ga_qualificado, ga.dob_esquema as ga_dob_esquema,
               coalesce(ga.sym_cham = 'I' and ga.dob_cham in ('concat', 'concat_ws'), false) as e_concat,
               coalesce(ga.sym_cham = 'I' and ga.dob_cham = 'chr' and not ga.qualificado, false) as e_chr
        from (
          -- L3: resultado de cada argumento; separador do concat_ws
          select v3.*,
                 max(case when v3.argn = 0 and v3.primeiro then v3.a_val end) over (partition by v3.id, v3.modo, v3.g) as sep
          from (
            select u2.*,
                   u2.a_cs ~ '^[TZ](?:[Ca]Y)*(?:P[TZ](?:[Ca]Y)*)*$' as a_ok,
                   case when u2.a_cs ~ '^[TZ](?:[Ca]Y)*(?:P[TZ](?:[Ca]Y)*)*$' then null else coalesce(u2.a_rk0, 12) end as a_rk,
                   u2.a_cs ~ '^[TZ](?:[Ca]Y)*(?:P[TZ](?:[Ca]Y)*)*$' and u2.a_nulo0 as a_nulo,
                   u2.a_val0 as a_val
            from (
              -- L2: por argumento (separado por vírgula do próprio nível)
              select u.*,
                     coalesce(string_agg(u.atomo, '') filter (where u.atomo <> ',') over wa, '') as a_cs,
                     coalesce(string_agg(u.v, '') filter (where u.atomo = 'T') over wa, '') as a_val0,
                     coalesce(bool_or(u.atomo = 'Z') over wa, false) as a_nulo0,
                     min(u.rk) over wa as a_rk0,
                     coalesce(u.k = min(u.k) filter (where u.atomo <> ',') over (partition by u.id, u.modo, u.g, u.argn), false) as primeiro
              from (
                -- L1: linha de conteúdo do grupo mais profundo; grupo; nº do argumento; ordem do motivo
                select t.*,
                       t.d = t.dmax and t.dmax > 0 as conteudo,
                       case when t.d = t.dmax and t.dmax > 0 then t.gk when t.fecha_d = t.dmax then t.fecha end as g,
                       case when t.d = t.dmax and t.dmax > 0
                            then sum(case when t.atomo = ',' then 1 else 0 end) over (partition by t.id, t.modo, t.gk, t.d order by t.k)
                       end as argn,
                       case when t.atomo in ('T', 'Z', 'C', 'Y', 'P', 'a', ',') then null
                            when t.atomo = 'E' then 1 when t.atomo = 'V' then 2 when t.atomo = 'S' then 3
                            when t.atomo = 'U' then 4 when t.atomo = 'F' then 5 when t.atomo = 'H' then 6
                            when t.atomo = 'w' then 7 when t.atomo in ('k', 'q') then 8 when t.atomo in ('W', 'y') then 9
                            when t.atomo = 'N' then 10 when t.atomo = 'D' then 11
                            when t.atomo = 'R' then (select m.rk from sb2_mot m where m.mot = t.mot)
                            else 12 end as rk
                from (select r.*, max(r.d) over (partition by r.id, r.modo) as dmax from r where r.linha = 'estado') t
              ) u
              window wa as (partition by u.id, u.modo, u.g, u.argn order by u.k rows between unbounded preceding and unbounded following)
            ) u2
          ) v3
        ) w
        left join sb2_gattr ga on ga.id = w.id and ga.modo = w.modo and ga.k_ab = w.g
        window wg as (partition by w.id, w.modo, w.g order by w.k rows between unbounded preceding and unbounded following),
               wg0 as (partition by w.id, w.modo, w.g)
      ) z0
      cross join lateral (select z0.*,
                                 z0.g_cp is not null and (z0.g_cp between 1 and 127
                                   or ((select c.enc from sb2_cfg c) = 'UTF8' and z0.g_cp between 128 and 1114111
                                       and z0.g_cp not between 55296 and 57343)) as g_cp_ok) z
    ) y
    cross join (values ('estado'), ('nivel')) lo(linha)
    where y.dmax > 0
      and ((lo.linha = 'estado' and not y.conteudo and not (coalesce(y.cham_d = y.dmax, false) and not y.cham_tipo))
           or (lo.linha = 'nivel' and y.conteudo))
  )
  select * from r
),
-- linhas de cada nível já reduzido: conteúdo dos grupos (no passo em que foram reduzidos) e o nível superior final
sb2_niv as materialized (
  select r.id, r.modo, r.gk as g, r.k, r.atomo, r.v, r.mot, r.fecha
  from sb2_red r where r.linha = 'nivel'
  union all
  select r.id, r.modo, 0, r.k, r.atomo, r.v, r.mot, r.fecha
  from sb2_red r
  where r.linha = 'estado' and r.d = 0
    and r.it = (select max(x.it) from sb2_red x where x.id = r.id and x.modo = r.modo)
),
-- cadeias ||: operandos (cabeça + casts/COLLATE) ligados por P no mesmo nível
sb2_c0 as (
  select n.*,
         n.atomo in ('T', 'Z', 'N', 'E', 'D', 'V', 'U', 'F', 'H', 'S', 'O', 'R') as cabeca,
         n.atomo in ('C', 'Y', 'W', 'y', 'k', 'q') as cauda,
         lag(n.atomo) over (partition by n.id, n.modo, n.g order by n.k) as ant
  from sb2_niv n
),
sb2_c1 as (
  select c.*,
         sum(case when not (c.cabeca or c.cauda or c.atomo = 'P') then 1
                  when c.cabeca and coalesce(c.ant, '') <> 'P' then 1 else 0 end)
           over (partition by c.id, c.modo, c.g order by c.k) as cid
  from sb2_c0 c
),
sb2_c2 as (
  select c.*,
         sum(case when c.cabeca then 1 else 0 end) over (partition by c.id, c.modo, c.g, c.cid order by c.k) as opn,
         bool_or(c.atomo = 'P') over (partition by c.id, c.modo, c.g, c.cid) as tem_p
  from sb2_c1 c
),
-- operando: cabeça, valor, restrição por cast/COLLATE
sb2_op as (
  select c.id, c.modo, c.g, c.cid, c.opn,
         min(c.k) as k0, max(c.k) as k1,
         max(c.atomo) filter (where c.cabeca) as cab, max(c.v) filter (where c.cabeca) as v,
         max(c.mot) filter (where c.cabeca) as mot, max(c.fecha) filter (where c.cabeca) as fecha,
         bool_or(c.atomo in ('W', 'y', 'k', 'q')) as restrito,
         min(case when c.atomo in ('W', 'y') then 9 when c.atomo in ('k', 'q') then 8 end) as rk_cauda
  from sb2_c2 c where c.tem_p and c.atomo <> 'P' and c.opn > 0
  group by c.id, c.modo, c.g, c.cid, c.opn
),
sb2_op2 as (
  select o.*,
         case when o.cab = 'T' and not o.restrito then 'T' when o.cab = 'Z' and not o.restrito then 'Z' end as const,
         least(case o.cab when 'E' then 1 when 'V' then 2 when 'S' then 3 when 'U' then 4 when 'F' then 5
                          when 'H' then 6 when 'N' then 10 when 'D' then 11 when 'O' then 12
                          when 'R' then (select m.rk from sb2_mot m where m.mot = o.mot) end, o.rk_cauda) as rk,
         o.cab in ('V', 'S', 'U', 'F', 'H') as dinamico,
         case when o.fecha is not null then (select a.k_ini from sb2_gattr a where a.id = o.id and a.modo = o.modo and a.k_ab = o.fecha)
              else o.k0 end as k_ini
  from sb2_op o
),
-- cadeia: valor dobrado, motivo, se é segmento dinâmico, extensão em tokens
sb2_cad as materialized (
  select o.id, o.modo, o.g, o.cid, min(o.k_ini) as k_ini, max(o.k1) as k_fim, count(*) as nop,
         bool_and(o.const is not null) as todos_const, bool_or(o.const = 'Z') as tem_nulo,
         string_agg(o.v, '' order by o.opn) filter (where o.const = 'T') as valor,
         (select m.mot from sb2_mot m where m.rk = min(o.rk)) as mot, bool_or(o.dinamico) as dinamico
  from sb2_op2 o
  group by o.id, o.modo, o.g, o.cid
),
-- cadeia é segmento dinâmico se tem operando não constante (E2) ou se a E1 a marca como dinâmica (sb_dinamico: o
-- G6 da E1 trata '(' e ')' junto a || como dinâmicos, G01/G02); a anotação [G] segue a E1 para não perder segmento
sb2_cadseg as materialized (
  select c.*, p.e1din, c.nop >= 2 and (c.dinamico or p.e1din) as segmento
  from sb2_cad c
  join (select c.id, c.modo, c.g, c.cid, bool_or(d.n is not null) as e1din
          from sb2_c2 c
          join sb2_s s on s.id = c.id and s.modo = c.modo and s.k = c.k
          left join sb_dinamico d on d.id = s.id and d.modo = s.modo and d.n = s.n
         where c.atomo = 'P'
         group by c.id, c.modo, c.g, c.cid) p
    on p.id = c.id and p.modo = c.modo and p.g = c.g and p.cid = c.cid
),
-- corridas de operandos constantes consecutivos (FRAG examina a dobra de cada corrida)
sb2_corr_cad as (
  select x.id, x.modo, 'c' || x.g || ':' || x.cid as seg, x.corr, string_agg(x.v, '' order by x.opn) as valor
  from (
    select o.*, sum(case when o.const = 'T' then 0 else 1 end) over (partition by o.id, o.modo, o.g, o.cid order by o.opn) as corr
    from sb2_op2 o
  ) x
  join sb2_cadseg c on c.id = x.id and c.modo = x.modo and c.g = x.g and c.cid = x.cid
  where x.const = 'T' and c.segmento
  group by x.id, x.modo, x.g, x.cid, x.corr
),
-- chamadas concat/concat_ws: resultado (linha do fechamento) e argumentos (conteúdo do grupo)
sb2_cc as materialized (
  select r.id, r.modo, r.fecha as g, r.anot as funcao, r.atomo, r.v, r.mot, a.k_ini, a.k_fe as k_fim,
         r.atomo in ('V', 'S', 'U', 'F') and r.anot in ('concat', 'concat_ws') as dinamico
  from sb2_red r
  join sb2_gattr a on a.id = r.id and a.modo = r.modo and a.k_ab = r.fecha
  where r.anot is not null
),
sb2_ccarg as (
  select n.id, n.modo, n.g, x.argn,
         string_agg(n.atomo, '' order by n.k) as cs, string_agg(n.v, '' order by n.k) filter (where n.atomo = 'T') as v
  from sb2_niv n
  join lateral (select sum(case when m.atomo = ',' then 1 else 0 end) as argn from sb2_niv m
                 where m.id = n.id and m.modo = n.modo and m.g = n.g and m.k <= n.k) x on true
  where n.atomo <> ',' and exists (select 1 from sb2_cc c where c.id = n.id and c.modo = n.modo and c.g = n.g and c.dinamico)
  group by n.id, n.modo, n.g, x.argn
),
sb2_corr_cc as (
  select y.id, y.modo, 'f' || y.g as seg, y.corr,
         string_agg(y.v, case when c.funcao = 'concat_ws' then coalesce(s0.v, '') else '' end order by y.argn) as valor
  from (
    select a.*, a.cs ~ '^T(?:[Ca]Y)*$' as const,
           sum(case when a.cs ~ '^T(?:[Ca]Y)*$' then 0 else 1 end) over (partition by a.id, a.modo, a.g order by a.argn) as corr
    from sb2_ccarg a
  ) y
  join sb2_cc c on c.id = y.id and c.modo = y.modo and c.g = y.g
  left join sb2_ccarg s0 on s0.id = y.id and s0.modo = y.modo and s0.g = y.g and s0.argn = 0 and s0.cs ~ '^T(?:[Ca]Y)*$'
  where y.const and not (c.funcao = 'concat_ws' and y.argn = 0)
  group by y.id, y.modo, y.g, y.corr, c.funcao, s0.v
),
-- valores dobrados que entram na classificação de nomes (FRAG)
sb2_nomes_extra as (
  select c.id, c.modo, 'r:' || c.seg || ':' || c.corr as ref, 'lit' as tipo_nome, c.valor as txt from sb2_corr_cad c
  union all
  select c.id, c.modo, 'r:' || c.seg || ':' || c.corr, 'lit', c.valor from sb2_corr_cc c
),
-- [N] NOMES (5.3 do v3; §2.3, §2.3.1). Fontes: identificadores (sem aspas: texto original, para o camelCase; entre
-- aspas e U&"…": valor decodificado), literais (valor decodificado) e valores dobrados/alvos de associação (abaixo).
-- ref identifica a fonte; tipo_nome 'ident' ou 'lit'; indet = não decodificável (→ INDETERMINADO).
sb2_n0 as (
  select d.id, d.modo, 'k' || d.k as ref,
         case when d.tipo like 'literal%' then 'lit' else 'ident' end as tipo_nome,
         case when d.tipo = 'identificador' then d.tok else d.valor end as txt,
         not coalesce(d.decodificavel, true) as indet
  from sb2_dec d
  where d.esc <> 'NAO_TEXTO'
  union all
  select x.id, x.modo, x.ref, x.tipo_nome, x.txt, x.txt is null from sb2_nomes_extra x
),
-- caracteres não ASCII: esqueleto NFD sem marcas combinantes após letra ASCII, só com servidor UTF8 (D-E2-3)
sb2_n1 as (
  select n.*,
         n.txt ~ E'[^\\x01-\\x7F]' as nao_ascii,
         case when n.txt ~ E'[^\\x01-\\x7F]' and (select c.enc from sb2_cfg c) = 'UTF8'
              then regexp_replace(normalize(n.txt, NFD), E'([A-Za-z])[\\u0300-\\u036F]+', E'\\1', 'g') end as esq
  from sb2_n0 n
  where not n.indet
),
sb2_n2 as (
  select n.id, n.modo, n.ref, n.tipo_nome, n.nao_ascii, n.esq,
         case when not n.nao_ascii then n.txt when n.esq !~ E'[^\\x01-\\x7F]' then n.esq end as nm
  from sb2_n1 n
),
-- componentes: OAuth é uma palavra; camelCase; em literal também letra↔dígito; separadores _ - . espaço (literal:
-- qualquer não alfanumérico); dobra ASCII; descarta o 1º componente v, p ou vazio (se houver outro)
sb2_n3 as (
  select n.id, n.modo, n.ref, n.tipo_nome, c.c, c.o
  from sb2_n2 n
  cross join lateral regexp_split_to_table(
    regexp_replace(regexp_replace(
      case when n.tipo_nome = 'lit'
           then regexp_replace(regexp_replace(regexp_replace(n.nm, 'OAuth', 'Oauth', 'g'),
                                              '([A-Za-z])([0-9])', E'\\1_\\2', 'g'), '([0-9])([A-Za-z])', E'\\1_\\2', 'g')
           else regexp_replace(n.nm, 'OAuth', 'Oauth', 'g') end,
      '([a-z0-9])([A-Z])', E'\\1_\\2', 'g'), '([A-Z])([A-Z][a-z])', E'\\1_\\2', 'g'),
    case when n.tipo_nome = 'lit' then '[^A-Za-z0-9]+' else '[-_. ]+' end) with ordinality as c(c, o)
  where n.nm is not null
),
sb2_n4 as (
  select x.id, x.modo, x.ref, x.c, row_number() over (partition by x.id, x.modo, x.ref order by x.o) as i
  from (
    select c.id, c.modo, c.ref, translate(c.c, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as c, c.o,
           count(*) over (partition by c.id, c.modo, c.ref) as tot,
           first_value(translate(c.c, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'))
             over (partition by c.id, c.modo, c.ref order by c.o) as c1
    from sb2_n3 c
  ) x
  where x.c <> '' and not (x.o = 1 and x.tot > 1 and x.c in ('v', 'p'))
),
-- tipos de cada componente (léxico) e sufixo colado mais longo
sb2_n5 as (
  select c.*,
         coalesce(t.nf, false) as nf, coalesce(t.ky, false) as ky, coalesce(t.cd, false) as cd,
         coalesce(t.cp, false) as cp, coalesce(t.az, false) as az, coalesce(t.na, false) as na,
         coalesce(t.qf, false) as qf, coalesce(t.qc, false) as qc, coalesce(t.qk, false) as qk,
         coalesce(t.qt, false) as qt, coalesce(t.ql, false) as ql, coalesce(t.qa, false) as qa,
         coalesce(t.dv, false) as dv, coalesce(t.vl, false) as vl, coalesce(t.pa, false) as pa,
         coalesce(t.me, false) as me, coalesce(t.es, false) as es, coalesce(t.co, false) as co,
         coalesce(t.mo, false) as mo, coalesce(t.algum, false) as algum,
         g.termo as col_termo, g.tipo as col_tipo, g.prefixo as col_prefixo
  from sb2_n4 c
  left join lateral (
    select bool_or(l.tipo = 'NUCLEO_FORTE') as nf, bool_or(l.tipo = 'NUCLEO_KEY') as ky,
           bool_or(l.tipo = 'NUCLEO_CODE') as cd, bool_or(l.tipo = 'NUCLEO_COMPOSTO') as cp,
           bool_or(l.tipo = 'NUCLEO_AUTHORIZATION') as az, bool_or(l.tipo = 'NUCLEO_AMBIGUO') as na,
           bool_or(l.tipo = 'QUALIFICADOR_FORTE') as qf, bool_or(l.tipo = 'QUALIFICADOR_CODE') as qc,
           bool_or(l.tipo = 'QUALIFICADOR_NEGOCIO_KEY') as qk, bool_or(l.tipo = 'QUALIFICADOR_NEGOCIO_TOKEN') as qt,
           bool_or(l.tipo = 'QUALIFICADOR_LISTA') as ql, bool_or(l.tipo = 'QUALIFICADOR_AUTHORIZATION') as qa,
           bool_or(l.tipo = 'DERIVADO') as dv, bool_or(l.tipo = 'VALOR') as vl, bool_or(l.tipo = 'PARCIAL') as pa,
           bool_or(l.tipo = 'METADADO') as me, bool_or(l.tipo = 'ESTADO') as es,
           bool_or(l.tipo = 'PALAVRA_COMUM') as co, bool_or(l.tipo = 'MODIFICADOR_SENSIVEL') as mo,
           -- "algum tipo" do passo 7 = as linhas da tabela de tipos da 5.3 (QUALIFICADOR_AUTHORIZATION só vale como
           -- qualificador de authorization e não é linha da tabela)
           bool_or(l.tipo not in ('PAPEL_CHAVE', 'PAPEL_VALOR', 'PAPEL_CLASSIFICADOR', 'FUNCAO_SEM_PARENTESES',
                                  'PREFIXO_VARIAVEL', 'COLADO_LONGO', 'COLADO_CURTO', 'EXCECAO_AMBIGUO',
                                  'QUALIFICADOR_AUTHORIZATION')) as algum
    from sb2_lex l where l.termo = c.c
  ) t on true
  left join lateral (
    select l.termo, l.tipo, left(c.c, length(c.c) - length(l.termo)) as prefixo
    from sb2_lex l
    where l.tipo in ('COLADO_LONGO', 'COLADO_CURTO') and length(c.c) > length(l.termo)
      and right(c.c, length(l.termo)) = l.termo
    order by l.tipo = 'COLADO_LONGO' desc, length(l.termo) desc
    limit 1
  ) g on true
),
-- núcleo de cada componente: FORTE, AMBIGUO, ANULADO (núcleo anulado por qualificador) ou nulo; termo = rótulo
sb2_n6 as (
  select x.*,
         case
           when x.nf and x.c in ('token', 'tokens') and x.p_qt then 'ANULADO'
           when x.nf then 'FORTE'
           when x.ky and x.qf_antes then 'FORTE'
           when x.ky and x.p_qk then 'ANULADO'
           when x.ky and x.c = 'keys' and x.i = x.tot and x.p_ql then 'ANULADO'
           when x.ky then 'AMBIGUO'
           when x.cd and x.p_qc then 'FORTE'
           when x.cp and x.tot > 1 then 'FORTE'
           when x.cp then 'AMBIGUO'
           when x.az and (x.tot = 1 or x.p_qa or x.i < x.tot) then 'FORTE'
           when x.az then 'ANULADO'
           when x.na then 'AMBIGUO'
           -- colado (componente fora do léxico e fora de PALAVRA_COMUM, terminado num termo sensível)
           when x.algum or x.co or x.col_termo is null then null
           when x.col_termo in ('token', 'tokens') and x.pre_qt then 'ANULADO'
           when x.col_termo in ('key', 'keys') and x.pre_qf then 'FORTE'
           when x.col_termo in ('key', 'keys') and x.pre_qk then 'ANULADO'
           when x.col_termo in ('key', 'keys', 'session', 'cookie') then 'AMBIGUO'
           else 'FORTE'
         end as nucleo,
         case when x.nf or x.ky or x.cd or x.cp or x.az or x.na then x.c
              when not (x.algum or x.co) then x.col_termo end as termo
  from (
    select c.*,
           count(*) over w0 as tot,
           coalesce(lag(c.qt) over w, false) as p_qt, coalesce(lag(c.qk) over w, false) as p_qk,
           coalesce(lag(c.ql) over w, false) as p_ql, coalesce(lag(c.qc) over w, false) as p_qc,
           coalesce(lag(c.qa) over w, false) as p_qa,
           coalesce(bool_or(c.qf) over (w rows between unbounded preceding and 1 preceding), false) as qf_antes,
           exists (select 1 from sb2_lex l where l.termo = c.col_prefixo and l.tipo = 'QUALIFICADOR_FORTE') as pre_qf,
           exists (select 1 from sb2_lex l where l.termo = c.col_prefixo and l.tipo = 'QUALIFICADOR_NEGOCIO_KEY') as pre_qk,
           exists (select 1 from sb2_lex l where l.termo = c.col_prefixo and l.tipo = 'QUALIFICADOR_NEGOCIO_TOKEN') as pre_qt
    from sb2_n5 c
    window w0 as (partition by c.id, c.modo, c.ref), w as (partition by c.id, c.modo, c.ref order by c.i)
  ) x
),
-- precedência 5.3 (leitura fixada no CONGELAMENTO-E2.md §4), por nome: j = último núcleo FORTE/AMBIGUO
sb2_n7 as (
  select c.id, c.modo, c.ref, max(c.tot) as tot,
         max(c.i) filter (where c.nucleo in ('FORTE', 'AMBIGUO')) as j,
         bool_or(c.nucleo is not null or c.mo) as sensivel_algum,
         string_agg(c.c, '_' order by c.i) as junto
  from sb2_n6 c group by c.id, c.modo, c.ref
),
sb2_n8 as (
  select a.id, a.modo, a.ref, a.tot, a.j, a.sensivel_algum, a.junto,
         max(c.nucleo) filter (where c.i = a.j) as nucleo_j, max(c.termo) filter (where c.i = a.j) as termo_j,
         -- últimas unidades de 1, 2 e 3 componentes (só as que começam depois do núcleo)
         max(c.c) filter (where c.i = a.tot and a.tot > a.j) as u1,
         string_agg(c.c, '_' order by c.i) filter (where c.i >= a.tot - 1 and a.tot - 1 > a.j) as u2,
         string_agg(c.c, '_' order by c.i) filter (where c.i >= a.tot - 2 and a.tot - 2 > a.j) as u3,
         coalesce(bool_or((c.i > a.j and (c.dv or c.vl)) or (c.i < a.j and c.dv)), false) as p4,
         coalesce(bool_or(c.i > a.j and (c.pa or (c.c = 'last' and c.prox = 'four'))), false) as p5,
         coalesce(bool_or(c.i > a.j and not (c.algum or c.co or c.nucleo is not null)), false) as p7
  from sb2_n7 a
  join (select x.*, lead(x.c) over (partition by x.id, x.modo, x.ref order by x.i) as prox from sb2_n6 x) c
    on c.id = a.id and c.modo = a.modo and c.ref = a.ref
  group by a.id, a.modo, a.ref, a.tot, a.j, a.sensivel_algum, a.junto
),
sb2_n9 as (
  select c.*,
         c.j is not null and exists (select 1 from sb2_lex l where l.tipo in ('METADADO', 'ESTADO')
                                       and l.termo in (c.u1, c.u2, c.u3)) as p3,
         exists (select 1 from sb2_lex l where l.tipo = 'PALAVRA_COMUM' and l.termo = c.junto) as comum,
         exists (select 1 from sb2_lex l where l.tipo = 'EXCECAO_AMBIGUO' and l.termo = c.junto) as excecao
  from sb2_n8 c
),
sb2_nome as materialized (
  select n.id, n.modo, n.ref, n.tipo_nome,
         case
           when n.indet then 'INDETERMINADO'
           when p.nm is null then 'AMBIGUO'
           when c.junto is null then 'NENHUM'
           when c.comum then 'NENHUM'
           when c.excecao then 'AMBIGUO'
           when c.j is null then case when c.sensivel_algum then 'FRACO' else 'NENHUM' end
           when c.p3 then 'FRACO'
           when c.p4 then 'FORTE'
           when c.p5 then 'AMBIGUO'
           when c.j = c.tot then c.nucleo_j
           when c.p7 then 'AMBIGUO'
           else 'FRACO'
         end as classe,
         case
           when n.indet then 'indeterminado'
           when p.nm is null then 'nao_ascii'
           when c.junto is null then null
           when c.excecao then c.junto
           else c.termo_j
         end as termo,
         case
           when n.indet then 'nao_decodificavel'
           when p.nm is null then 'caractere_nao_ascii'
           when c.junto is null then 'sem_componente'
           when c.comum then 'passo1'
           when c.excecao then 'passo2'
           when c.j is null then case when c.sensivel_algum then 'passo8' else 'passo9' end
           when c.p3 then 'passo3' when c.p4 then 'passo4' when c.p5 then 'passo5'
           when c.j = c.tot then 'passo6' when c.p7 then 'passo7' else 'passo8'
         end as passo,
         c.junto as componentes, p.esq as esqueleto
  from sb2_n0 n
  left join sb2_n2 p on p.id = n.id and p.modo = n.modo and p.ref = n.ref
  left join sb2_n9 c on c.id = n.id and c.modo = n.modo and c.ref = n.ref
),
-- [F] anotação da dobra: cadeias || (2+ operandos) e chamadas concat/concat_ws/format
sb2_dobra as materialized (
  select c.id, c.modo, c.k_ini, c.k_fim, 'cadeia' as origem,
         c.todos_const and not c.tem_nulo as dobra,
         case when c.todos_const and not c.tem_nulo then coalesce(c.valor, '') end as valor,
         case when c.todos_const and c.tem_nulo then 'resultado_nulo'
              when not c.todos_const then coalesce(c.mot, 'nao_expressao') end as motivo
  from sb2_cadseg c where c.nop >= 2
  union all
  select c.id, c.modo, c.k_ini, c.k_fim, c.funcao, c.atomo = 'T',
         case when c.atomo = 'T' then coalesce(c.v, '') end,
         case when c.atomo = 'T' then null when c.atomo = 'Z' then 'resultado_nulo' else coalesce(c.mot, 'nao_expressao') end
  from sb2_cc c
  union all
  -- concat() e concat_ws() sem argumento (grupo vazio): o PG recusa
  select g.id, g.modo, g.k_ini, g.k_fe, g.dob_cham, false, null, 'erro_pg'
  from sb2_gattr g
  where g.k_fe = g.k_ab + 1 and g.sym_cham = 'I' and g.dob_cham in ('concat', 'concat_ws')
    and (not g.qualificado or g.dob_esquema = 'pg_catalog')
    and not exists (select 1 from sb2_cc c where c.id = g.id and c.modo = g.modo and c.g = g.k_ab)
),
-- [G] SEGMENTOS DINÂMICOS (§2.6): cadeias || da E1/E2 com operando não constante e chamadas concat/concat_ws com
-- argumento não constante (R-C1)
sb2_seg as (
  select c.id, c.modo, 'c' || c.g || ':' || c.cid as seg, 'cadeia' as forma, c.k_ini, c.k_fim
  from sb2_cadseg c where c.segmento
  union all
  select c.id, c.modo, 'f' || c.g, c.funcao, c.k_ini, c.k_fim from sb2_cc c where c.dinamico
),
-- expressão do segmento: estende por parênteses de agrupamento (sem chamador de função/lista) e casts ::tipo
sb2_segx as materialized (
  with recursive x(id, modo, seg, forma, k_ini, k_fim, a, b, passo) as (
    select s.id, s.modo, s.seg, s.forma, s.k_ini, s.k_fim, s.k_ini,
           s.k_fim + length(substring(substr(t.str, s.k_fim + 1, 256) from E'^(?:CI+(?:\\([N,]*\\))*)*')), 0
    from sb2_seg s join sb2_str t on t.id = s.id and t.modo = s.modo
    union all
    select x.id, x.modo, x.seg, x.forma, x.k_ini, x.k_fim, g.k_ab,
           g.k_fe + length(substring(substr(t.str, g.k_fe + 1, 256) from E'^(?:CI+(?:\\([N,]*\\))*)*')), x.passo + 1
    from x
    join sb2_grp g on g.id = x.id and g.modo = x.modo and g.k_ab = x.a - 1 and g.k_fe = x.b + 1
    join sb2_str t on t.id = x.id and t.modo = x.modo
    where coalesce(g.sym_cham, '') not in ('I', 'i', 'Q')
      and coalesce(g.dob_cham, '') not in ('values', 'any', 'all', 'some', 'array', 'exists', 'cast', 'over', 'filter',
                                           'within', 'using', 'check')
      and x.passo < 64
  )
  select distinct on (x.id, x.modo, x.seg) x.* from x order by x.id, x.modo, x.seg, x.passo desc
),
-- construtor json(b)_build_object que é valor direto de um par de outro construtor: chave literal do par externo
sb2_jctor as materialized (
  select g.id, g.modo, g.k_ab, g.k_ini, g.k_fe, g.d
  from sb2_gattr g
  where g.sym_cham = 'I' and g.dob_cham in ('jsonb_build_object', 'json_build_object')
    and (not g.qualificado or g.dob_esquema = 'pg_catalog')
),
sb2_jpar as materialized (
  select c.id, c.modo, c.k_ab, o.k_ab as k_ab_ext, c.k_ini - 2 as k_chave
  from sb2_jctor c
  join sb2_s p1 on p1.id = c.id and p1.modo = c.modo and p1.k = c.k_ini - 1 and p1.sym = ','
  join sb2_s p2 on p2.id = c.id and p2.modo = c.modo and p2.k = c.k_ini - 2 and p2.sym = 'L'
  join sb2_s p3 on p3.id = c.id and p3.modo = c.modo and p3.k = c.k_ini - 3 and p3.sym in (',', '(')
  join sb2_s n1 on n1.id = c.id and n1.modo = c.modo and n1.k = c.k_fe + 1 and n1.sym in (',', ')')
  join lateral (select g.* from sb2_grp g where g.id = c.id and g.modo = c.modo and g.k_ab < c.k_ini and g.k_fe > c.k_fe
                 order by g.k_ab desc limit 1) e on true
  join sb2_jctor o on o.id = e.id and o.modo = e.modo and o.k_ab = e.k_ab
  where (select count(*) from sb2_s v where v.id = c.id and v.modo = c.modo and v.k > o.k_ab and v.k < c.k_ini
           and v.sym = ',' and v.prof = o.d) % 2 = 1
    and (p3.sym = ',' or p3.k = o.k_ab)
),
-- contexto imediato da expressão do segmento
sb2_segc as materialized (
  select x.*,
         p1.sym as s_p1, p2.sym as s_p2, p2.k as k_p2, n1.sym as s_n1, n2.sym as s_n2, n2.k as k_n2, n3.sym as s_n3,
         n4.sym as s_n4, p3.sym as s_p3, p3.k as k_p3,
         ge.k_ab as ge_ab, ge.sym_cham as ge_sym, ge.dob_cham as ge_dob, ge.d as ge_d,
         (ge.qualificado and ge.dob_esquema <> 'pg_catalog') as ge_qualif_fora,
         exists (select 1 from sb2_grp g join sb2_s q on q.id = g.id and q.modo = g.modo and q.k = g.k_ab + 1
                  where g.id = x.id and g.modo = x.modo and g.k_ab < x.a and g.k_fe > x.b and q.sym = 'Q') as em_subconsulta,
         (select count(*) from sb2_s v where v.id = x.id and v.modo = x.modo and v.k > ge.k_ab and v.k < x.a
            and v.sym = ',' and v.prof = ge.d) as ge_arg,
         ft.k_ini as ft_ini, ft.k_fe as ft_fe,
         exists (select 1 from sb2_jctor j where j.id = x.id and j.modo = x.modo and j.k_ab < x.a and j.k_fe > x.b
                   and j.k_ab <> ge.k_ab) as ctor_fora,
         (select max(v.k) from sb2_s v where v.id = x.id and v.modo = x.modo and v.sym = ';' and v.k < x.a) as k_pv
  from sb2_segx x
  left join sb2_s p1 on p1.id = x.id and p1.modo = x.modo and p1.k = x.a - 1
  left join sb2_s p2 on p2.id = x.id and p2.modo = x.modo and p2.k = x.a - 2
  left join sb2_s p3 on p3.id = x.id and p3.modo = x.modo and p3.k = x.a - 3
  left join sb2_s n1 on n1.id = x.id and n1.modo = x.modo and n1.k = x.b + 1
  left join sb2_s n2 on n2.id = x.id and n2.modo = x.modo and n2.k = x.b + 2
  left join sb2_s n3 on n3.id = x.id and n3.modo = x.modo and n3.k = x.b + 3
  left join sb2_s n4 on n4.id = x.id and n4.modo = x.modo and n4.k = x.b + 4
  left join lateral (select g.* from sb2_grp g where g.id = x.id and g.modo = x.modo and g.k_ab < x.a and g.k_fe > x.b
                      order by g.k_ab desc limit 1) ge on true
  -- chamada de função mais externa que envolve o segmento
  left join lateral (select g.* from sb2_gattr g where g.id = x.id and g.modo = x.modo and g.k_ab < x.a and g.k_fe > x.b
                       and g.sym_cham = 'I' order by g.k_ab limit 1) ft on true
),
-- associação: vias EXATA (atribuição/set/declaração/alias, chave irmã/ancestral, comparação) ou INDETERMINADO com motivo
sb2_assoc0 as (
  select c.*,
         case
           when c.em_subconsulta then 'I:subconsulta'
           when c.s_p1 = 'c' or c.s_n1 = 'c' then 'I:case'
           when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')') and c.ge_sym = 'I'
                and c.ge_dob in ('jsonb_build_object', 'json_build_object') and not coalesce(c.ge_qualif_fora, false) then
             case when c.ge_arg % 2 = 0 then 'I:argumento_de_funcao'
                  when c.s_p1 = ',' and c.s_p2 = 'L' and (c.s_p3 = ',' or c.k_p3 = c.ge_ab) then 'E:chave_irma'
                  else 'I:chave_nao_literal' end
           when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')') and c.ge_sym = 'I' then 'F'
           when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')')
                and (c.ge_sym = 'i' or c.ge_dob in ('values', 'any', 'all', 'some', 'array')
                     or c.s_p1 = ',' or c.s_n1 = ',') then 'I:lista'
           when c.s_p1 = 'A' and (c.s_n1 is null or c.s_n1 in (';', ',', ')')) then 'E:atribuicao'
           when c.s_p1 = '=' and c.s_p2 = 'I' and qp2.posicao = 'ALVO_SET'
                and (c.s_n1 is null or c.s_n1 in (';', ',', ')', 'K')) then 'E:set'
           when c.s_p1 = '=' and c.s_p2 = 'I' and qp2.posicao = 'OPERANDO_COMPARACAO'
                and (c.s_n1 is null or c.s_n1 in (';', ',', ')', 'K', 'c')) then 'E:comparacao_esq'
           when c.s_n1 = '=' and (c.s_p1 is null or c.s_p1 in ('K', '(', ',', 'c', 'Q', ';'))
                and c.s_n2 = 'I' and (c.s_n3 is distinct from '.') and qn2.posicao = 'OPERANDO_COMPARACAO' then 'E:comparacao_dir'
           when c.s_n1 = '=' and (c.s_p1 is null or c.s_p1 in ('K', '(', ',', 'c', 'Q', ';'))
                and c.s_n2 = 'I' and c.s_n3 = '.' and c.s_n4 = 'I' and qn4.posicao = 'OPERANDO_COMPARACAO' then 'E:comparacao_dir2'
           when c.s_n1 = 'a' and c.s_n2 = 'I' then 'E:alias'
           when c.s_p1 = 'e' then 'I:sem_alvo'
           when c.ge_sym = 'I' then 'F'
           else 'I:sem_alvo'
         end as via0
  from sb2_segc c
  left join sb2_pos qp2 on qp2.id = c.id and qp2.modo = c.modo and qp2.k = c.a - 2
  left join sb2_pos qn2 on qn2.id = c.id and qn2.modo = c.modo and qn2.k = c.b + 2
  left join sb2_pos qn4 on qn4.id = c.id and qn4.modo = c.modo and qn4.k = c.b + 4
),
-- sensibilidade de um nome-alvo (identificador ou chave literal) pela classe 5.3
sb2_nsens as (
  select n.id, n.modo, n.ref, n.classe, n.classe in ('FORTE', 'AMBIGUO', 'INDETERMINADO') as sensivel from sb2_nome n
),
-- cadeia de chaves ancestrais (construtor valor direto de par de outro construtor), com profundidade
sb2_janc as materialized (
  with recursive a(id, modo, seg, k_ab, k_chave, prof) as (
    select c.id, c.modo, c.seg, j.k_ab_ext, j.k_chave, 1
    from sb2_assoc0 c join sb2_jpar j on j.id = c.id and j.modo = c.modo and j.k_ab = c.ge_ab
    where c.via0 = 'E:chave_irma'
    union all
    select a.id, a.modo, a.seg, j.k_ab_ext, j.k_chave, a.prof + 1
    from a join sb2_jpar j on j.id = a.id and j.modo = a.modo and j.k_ab = a.k_ab
    where a.prof < 64
  )
  select * from a
),
sb2_assoc as materialized (
  select c.id, c.modo, c.seg, c.forma, c.k_ini, c.k_fim, c.a, c.b,
         case
           when c.via0 like 'E:%' and alvo.k is not null then 'EXATA' else 'INDETERMINADO'
         end as assoc,
         case
           when c.via0 = 'E:chave_irma' and not coalesce(si.sensivel, false) and anc.k_chave is not null then 'chave_ancestral'
           when c.via0 like 'E:comparacao%' then 'comparacao'
           when c.via0 = 'E:atribuicao' and alvo.posicao = 'ALVO_DECLARACAO' then 'declaracao'
           when c.via0 like 'E:%' and alvo.k is not null then substr(c.via0, 3)
         end as via,
         case
           when c.via0 like 'E:%' and alvo.k is null then 'sem_alvo'
           when c.via0 like 'I:%' then substr(c.via0, 3)
           when c.via0 = 'F' and (pft.sym in ('A', '=', 'o') or nft.sym in ('a', '=', 'o') or c.ctor_fora) then 'funcao_no_caminho'
           when c.via0 = 'F' then 'argumento_de_funcao'
         end as motivo,
         case when c.via0 = 'E:chave_irma' and not coalesce(si.sensivel, false) and anc.k_chave is not null
              then anc.k_chave else alvo.k end as k_alvo
  from sb2_assoc0 c
  left join lateral (
    select case
             when c.via0 = 'E:atribuicao' then
               (select q.k from sb2_pos q where q.id = c.id and q.modo = c.modo and q.k < c.a - 1 and q.k > coalesce(c.k_pv, 0)
                   and q.posicao in ('ALVO_ATRIBUICAO', 'ALVO_DECLARACAO') order by q.k desc limit 1)
             when c.via0 in ('E:set', 'E:comparacao_esq', 'E:chave_irma') then c.a - 2
             when c.via0 in ('E:comparacao_dir', 'E:alias') then c.b + 2
             when c.via0 = 'E:comparacao_dir2' then c.b + 4
           end as k
  ) k0 on true
  left join sb2_pos alvo on alvo.id = c.id and alvo.modo = c.modo and alvo.k = k0.k
  left join sb2_nsens si on si.id = c.id and si.modo = c.modo and si.ref = 'k' || k0.k
  left join lateral (
    select a.k_chave from sb2_janc a
    join sb2_nsens s on s.id = a.id and s.modo = a.modo and s.ref = 'k' || a.k_chave
    where a.id = c.id and a.modo = c.modo and a.seg = c.seg and s.sensivel
    order by a.prof limit 1
  ) anc on true
  left join sb2_s pft on pft.id = c.id and pft.modo = c.modo and pft.k = c.ft_ini - 1
  left join sb2_s nft on nft.id = c.id and nft.modo = c.modo and nft.k = c.ft_fe + 1
),
-- FRAG: classe 5.3 de cada corrida de constantes do segmento (literal isolado = corrida de 1)
sb2_frag as (
  select x.id, x.modo, split_part(x.ref, ':', 2) || case when x.ref like 'r:c%' then ':' || split_part(x.ref, ':', 3) else '' end as seg,
         string_agg(distinct n.termo, ',' order by n.termo) filter (where n.classe in ('FORTE', 'AMBIGUO', 'INDETERMINADO')) as termos,
         jsonb_agg(jsonb_build_object('valor', x.txt, 'classe', n.classe, 'termo', n.termo, 'passo', n.passo) order by x.ref) as corridas
  from sb2_nomes_extra x
  join sb2_nome n on n.id = x.id and n.modo = x.modo and n.ref = x.ref
  group by 1, 2, 3
),
sb2_din as materialized (
  select a.id, a.modo, a.seg, a.forma, a.k_ini, a.k_fim, a.a, a.b, a.assoc, a.via, a.motivo, a.k_alvo,
         case when s.tipo = 'identificador' then s.tok else d.valor end as alvo,
         case when a.assoc <> 'EXATA' then '-' when n.classe in ('FORTE', 'AMBIGUO', 'INDETERMINADO') then 'SENSIVEL'
              else 'NEUTRO' end as nome,
         n.classe as nome_classe,
         case when f.termos is not null then 'SENSIVEL(' || f.termos || ')' else 'NEUTRO' end as frag,
         f.corridas
  from sb2_assoc a
  left join sb2_s s on s.id = a.id and s.modo = a.modo and s.k = a.k_alvo and a.assoc = 'EXATA'
  left join sb2_dec d on d.id = a.id and d.modo = a.modo and d.k = a.k_alvo and a.assoc = 'EXATA'
  left join sb2_nome n on n.id = a.id and n.modo = a.modo and n.ref = 'k' || a.k_alvo and a.assoc = 'EXATA'
  left join sb2_frag f on f.id = a.id and f.modo = a.modo and f.seg = a.seg
),
-- [A] ALINHAMENTO COM A SAÍDA DA R9 (§2.7). A candidata é lexada por uma cópia do lexer da E1 (só nomes trocados).
sb2c_ent as (
  select e.id, e.candidata as texto,
         e.candidata is not null and octet_length(e.candidata) <= (select l.max_octetos from sb_lim l) as lexavel
  from sb_ent e
),
@@LEXER_CANDIDATA@@,
-- unidades significativas: o = original (tokens da E1), c = candidata; marcador = literal que começa por [omitido ou
-- sequência [ omitido … ] (até o primeiro ])
sb2_al0 as (
  select 'o' as lado, t.id, t.modo, t.n, t.tok, t.tipo from sb_tok t where t.tipo not in ('espaco', 'comentario')
  union all
  select 'c', t.id, t.modo, t.n, t.tok, t.tipo from sb2c_tok t where t.tipo not in ('espaco', 'comentario')
),
sb2_al1 as (
  select a.*, lead(a.tok) over w as prox,
         case when a.lado = 'c' and a.tok = '[' and lead(a.tok) over w = 'omitido' then a.n end as ini_marca
  from sb2_al0 a window w as (partition by a.lado, a.id, a.modo order by a.n)
),
sb2_al2 as (
  select a.*,
         (select min(b.n) from sb2_al1 b where b.lado = a.lado and b.id = a.id and b.modo = a.modo and b.n > a.ini_marca
            and b.tok = ']') as fim_marca
  from sb2_al1 a
),
sb2_al3 as (
  select a.*,
         (select max(b.n) from sb2_al2 b where a.lado = 'c' and b.lado = 'c' and b.id = a.id and b.modo = a.modo and b.ini_marca is not null
            and b.ini_marca <= a.n and coalesce(b.fim_marca, 2147483647) >= a.n) as marca_de
  from sb2_al2 a
),
sb2_al4 as (
  select a.lado, a.id, a.modo, a.n, a.tok,
         case
           when a.marca_de is not null and a.marca_de <> a.n then null
           when a.marca_de is not null then 'marca'
           when a.lado = 'c' and a.tipo in ('literal', 'literal_dolar') and a.tok ~ E'^[EeNn]?''\\[omitido' then 'marca'
           when a.tipo in ('literal', 'literal_dolar') then 'lit'
           else 'esq'
         end as classe
  from sb2_al3 a
),
-- || entre duas unidades de fenda (literal/marcador) liga a corrida: não é esqueleto (colapso, A05)
sb2_al5 as (
  select u.*,
         case when u.classe = 'esq' and u.tok = '||' and lag(u.classe) over w in ('lit', 'marca')
                   and lead(u.classe) over w in ('lit', 'marca') then 'liga' else u.classe end as cl
  from sb2_al4 u where u.classe is not null
  window w as (partition by u.lado, u.id, u.modo order by u.n)
),
sb2_al6 as (
  select u.*,
         sum(case when u.cl = 'esq' then 1 else 0 end) over (partition by u.lado, u.id, u.modo order by u.n) as fenda,
         row_number() over (partition by u.lado, u.id, u.modo, u.cl in ('lit', 'marca') order by u.n) as ord
  from sb2_al5 u
),
-- literais contados: dentro da extensão de cadeias || (2+ operandos) e de chamadas concat/concat_ws
sb2_alcont as (
  select distinct s.id, s.modo, s.n
  from sb2_s s
  join (select c.id, c.modo, c.k_ini, c.k_fim from sb2_cadseg c where c.nop >= 2
        union all
        select c.id, c.modo, c.k_ini, c.k_fim from sb2_cc c where c.funcao in ('concat', 'concat_ws')) x
    on x.id = s.id and x.modo = s.modo and s.k between x.k_ini and x.k_fim
  where s.sym = 'L'
),
sb2_alf as (
  select u.lado, u.id, u.modo, u.fenda,
         count(*) filter (where u.cl in ('lit', 'marca')) as nunid,
         bool_or(u.cl = 'marca') as tem_marca,
         array_agg(u.n order by u.n) filter (where u.cl in ('lit', 'marca')) as ns,
         array_agg(u.cl order by u.n) filter (where u.cl in ('lit', 'marca')) as cls,
         array_agg(u.tok order by u.n) filter (where u.cl in ('lit', 'marca')) as toks
  from sb2_al6 u group by u.lado, u.id, u.modo, u.fenda
),
sb2_alesq as (
  select u.lado, u.id, u.modo, array_agg(u.tok order by u.n) filter (where u.cl = 'esq') as esq
  from sb2_al6 u group by u.lado, u.id, u.modo
),
-- por literal contado do original: coberto (fenda com marcador, ou marcador na mesma posição da fenda), não coberto, ou
-- fenda incompatível
sb2_allit as (
  select o.id, o.modo, o.fenda, i.n, i.ord,
         case
           -- mesma quantidade de unidades: posição a posição; quantidade diferente: o marcador cobre a fenda inteira
           -- (colapso de constantes da R9); sem marcador e quantidade diferente: incompatível
           when c.nunid = o.nunid and c.cls[i.ord] = 'marca' then 'coberto'
           when c.nunid = o.nunid then 'nao_coberto'
           when c.tem_marca then 'coberto'
           else 'incompativel'
         end as estado
  from sb2_alf o
  cross join lateral unnest(o.ns) with ordinality as i(n, ord)
  join sb2_alcont k on k.id = o.id and k.modo = o.modo and k.n = i.n
  left join sb2_alf c on c.lado = 'c' and c.id = o.id and c.modo = o.modo and c.fenda = o.fenda
  where o.lado = 'o'
),
sb2_alin as materialized (
  select e.id, l.modo, l.n_lit, l.n_cob,
         case
           when e.candidata is null then 'INDETERMINADO'
           when strpos(e.texto, '[omitido') > 0 then 'INDETERMINADO'
           when eo.esq is distinct from ec.esq then 'INDETERMINADO'
           when l.n_inc > 0 or fx.n_fx > 0 then 'INDETERMINADO'
           when l.n_cob = l.n_lit then 'R9_COBRE'
           else 'R9_NAO_COBRE'
         end as classe,
         case
           when e.candidata is null then 'candidata_nula'
           when strpos(e.texto, '[omitido') > 0 then 'texto_com_marcador'
           when eo.esq is distinct from ec.esq then 'esqueleto_diferente'
           when l.n_inc > 0 or fx.n_fx > 0 then 'fenda_incompativel'
         end as motivo
  from (select a.id, a.modo, count(*) as n_lit, count(*) filter (where a.estado = 'coberto') as n_cob,
               count(*) filter (where a.estado = 'incompativel') as n_inc
          from sb2_allit a group by a.id, a.modo) l
  join sb_ent e on e.id = l.id
  left join sb2_alesq eo on eo.lado = 'o' and eo.id = l.id and eo.modo = l.modo
  left join sb2_alesq ec on ec.lado = 'c' and ec.id = l.id and ec.modo = l.modo
  -- fenda vazia no original com unidade na candidata, ou fenda sem marcador com número diferente de unidades
  left join lateral (
    select count(*) as n_fx
    from sb2_alf o join sb2_alf c on c.lado = 'c' and c.id = o.id and c.modo = o.modo and c.fenda = o.fenda
    where o.lado = 'o' and o.id = l.id and o.modo = l.modo
      and ((o.nunid = 0 and c.nunid > 0) or (not c.tem_marca and c.nunid <> o.nunid))
  ) fx on true
),
-- SAÍDA ÚNICA DA E2: anotações por entrada e leitura (evidencia traz a leitura); nada aqui altera sb_diag/sb_resultado
sb2_anot as materialized (
  select d.id, 'DEC' as componente, d.tok as alvo, d.pos as posicao, d.valor,
         case when d.esc = 'NAO_TEXTO' then 'NAO_TEXTO' when d.decodificavel then 'DECODIFICAVEL'
              else 'NAO_DECODIFICAVEL' end as classe,
         jsonb_build_object('leitura', d.modo, 'k', d.k, 'tipo', d.tipo, 'forma', d.forma, 'escape', d.esc,
                            'motivo', d.motivo) as evidencia
  from sb2_dec d
  union all
  select n.id, 'NOME', coalesce(s.tok, x.txt), coalesce(s.pos, sx.pos), n.termo, n.classe,
         jsonb_build_object('leitura', n.modo, 'ref', n.ref, 'tipo_nome', n.tipo_nome, 'passo', n.passo,
                            'componentes', n.componentes, 'esqueleto', n.esqueleto)
  from sb2_nome n
  left join sb2_s s on s.id = n.id and s.modo = n.modo
        and s.k = case when n.ref ~ '^k[0-9]{1,9}$' then substr(n.ref, 2)::int end
  left join sb2_nomes_extra x on n.ref like 'r:%' and x.id = n.id and x.modo = n.modo and x.ref = n.ref
  left join sb2_seg sg on n.ref like 'r:%' and sg.id = n.id and sg.modo = n.modo
        and sg.seg = split_part(n.ref, ':', 2) || case when n.ref like 'r:c%' then ':' || split_part(n.ref, ':', 3) else '' end
  left join sb2_s sx on sx.id = n.id and sx.modo = n.modo and sx.k = sg.k_ini
  union all
  select p.id, 'PAPEL', p.referencia, p.pos, null, p.papel, jsonb_build_object('leitura', p.modo, 'k', p.k, 'tipo', p.tipo)
  from sb2_papel p
  union all
  select q.id, 'POS', q.tok, q.pos, null, q.posicao, jsonb_build_object('leitura', q.modo, 'k', q.k)
  from sb2_pos q
  union all
  select f.id, 'DOBRA', substr(e.texto, s0.pos, s1.pos + length(s1.tok) - s0.pos), s0.pos, f.valor,
         case when f.dobra then 'DOBRA' else 'NAO_DOBRAVEL' end,
         jsonb_build_object('leitura', f.modo, 'origem', f.origem, 'motivo', f.motivo, 'k_ini', f.k_ini, 'k_fim', f.k_fim)
  from sb2_dobra f
  join sb_ent e on e.id = f.id
  join sb2_s s0 on s0.id = f.id and s0.modo = f.modo and s0.k = f.k_ini
  join sb2_s s1 on s1.id = f.id and s1.modo = f.modo and s1.k = f.k_fim
  union all
  select g.id, 'DIN', substr(e.texto, s0.pos, s1.pos + length(s1.tok) - s0.pos), s0.pos,
         'ASSOC=' || g.assoc || '(' || coalesce(g.via || ':' || g.alvo, g.motivo, '?') || '); NOME=' || g.nome || '; FRAG=' || g.frag,
         g.assoc,
         jsonb_build_object('leitura', g.modo, 'segmento', g.seg, 'forma', g.forma, 'via', g.via, 'motivo', g.motivo,
                            'alvo', g.alvo, 'k_alvo', g.k_alvo, 'nome', g.nome, 'nome_classe', g.nome_classe,
                            'frag', g.frag, 'corridas', g.corridas, 'k_ini', g.k_ini, 'k_fim', g.k_fim,
                            'expr_ini', g.a, 'expr_fim', g.b)
  from sb2_din g
  join sb_ent e on e.id = g.id
  join sb2_s s0 on s0.id = g.id and s0.modo = g.modo and s0.k = g.k_ini
  join sb2_s s1 on s1.id = g.id and s1.modo = g.modo and s1.k = g.k_fim
  union all
  select a.id, 'ALIN', null, null, a.n_cob || '/' || a.n_lit, a.classe,
         jsonb_build_object('leitura', a.modo, 'motivo', a.motivo, 'literais', a.n_lit, 'cobertos', a.n_cob)
  from sb2_alin a
),
