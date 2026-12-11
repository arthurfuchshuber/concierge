/* Oráculo de teste: expõe o lexer REAL do servidor (core_yylex, scan.l) como função SQL.
   Uso só em banco de teste descartável; não é parte da R9 nem da E2. */
#include "postgres.h"
#include "fmgr.h"
#include "funcapi.h"
#include "parser/scanner.h"
#include "common/keywords.h"
/* números de token de gram.h do PostgreSQL 16.15 (bison sobre gram.y da tag REL_16_15) */
#define IDENT 258
#define UIDENT 259
#define FCONST 260
#define SCONST 261
#define USCONST 262
#define BCONST 263
#define XCONST 264
#define Op 265
#define ICONST 266
#define PARAM 267
#define NOT_EQUALS 274
#include "utils/builtins.h"
#include "mb/pg_wchar.h"

PG_MODULE_MAGIC;
extern char *core_yyget_text(core_yyscan_t yyscanner);
extern int core_yyget_leng(core_yyscan_t yyscanner);

PG_FUNCTION_INFO_V1(pgscan_tokens);

Datum
pgscan_tokens(PG_FUNCTION_ARGS)
{
	ReturnSetInfo *rsinfo = (ReturnSetInfo *) fcinfo->resultinfo;
	char	   *src = text_to_cstring(PG_GETARG_TEXT_PP(0));
	core_yy_extra_type yyext;
	core_yyscan_t scanner;
	core_YYSTYPE lval;
	YYLTYPE		loc;
	int			tok, ord = 0;

	InitMaterializedSRF(fcinfo, 0);
	scanner = scanner_init(src, &yyext, &ScanKeywords, ScanKeywordTokens);
	PG_TRY();
	{
		while ((tok = core_yylex(&lval, &loc, scanner)) != 0)
		{
			Datum		v[5];
			bool		n[5] = {false, false, false, false, false};
			const char *val = NULL;

			v[0] = Int32GetDatum(++ord);
			/* posição em caracteres (não bytes), base 0 */
			v[1] = Int32GetDatum(pg_mbstrlen_with_len(src, loc));
			v[2] = Int32GetDatum(tok);
			switch (tok)
			{
				case IDENT: case FCONST: case SCONST: case USCONST: case BCONST: case XCONST:
				case Op: case UIDENT: case PARAM:
					if (tok == PARAM) { v[3] = CStringGetTextDatum(psprintf("$%d", lval.ival)); break; }
					val = lval.str; v[3] = CStringGetTextDatum(val ? val : ""); break;
				case ICONST:
					v[3] = CStringGetTextDatum(psprintf("%d", lval.ival)); break;
				case 268: v[3] = CStringGetTextDatum("::"); break;
				case 269: v[3] = CStringGetTextDatum(".."); break;
				case 270: v[3] = CStringGetTextDatum(":="); break;
				case 271: v[3] = CStringGetTextDatum("=>"); break;
				case 272: v[3] = CStringGetTextDatum("<="); break;
				case 273: v[3] = CStringGetTextDatum(">="); break;
				case NOT_EQUALS: v[3] = CStringGetTextDatum("<>"); break;
				default:
					if (tok > NOT_EQUALS && lval.keyword) { v[3] = CStringGetTextDatum(lval.keyword); }
					else if (tok < 256) { char c[2] = {(char) tok, 0}; v[3] = CStringGetTextDatum(c); }
					else n[3] = true;
			}
			{
				char	   *tx = core_yyget_text(scanner);
				int			fimb = (int) (tx - yyext.scanbuf) + core_yyget_leng(scanner);
				/* fim exclusivo, em caracteres */
				v[4] = Int32GetDatum(pg_mbstrlen_with_len(src, fimb));
			}
			tuplestore_putvalues(rsinfo->setResult, rsinfo->setDesc, v, n);
		}
	}
	PG_FINALLY();
	{
		scanner_finish(scanner);
	}
	PG_END_TRY();
	return (Datum) 0;
}
