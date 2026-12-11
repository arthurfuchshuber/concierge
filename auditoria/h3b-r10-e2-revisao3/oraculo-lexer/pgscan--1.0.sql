CREATE FUNCTION pgscan_tokens(text, OUT ord int, OUT pos int, OUT tok int, OUT valor text, OUT fim int)
RETURNS SETOF record AS 'MODULE_PATHNAME', 'pgscan_tokens' LANGUAGE C STRICT;
