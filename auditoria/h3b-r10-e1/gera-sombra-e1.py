# Gera sombra-e1.sql: sombra-e1.base.sql + tabela de padrões do detector residual da r9, copiada byte a byte do
# motor de auditoria/h3b-coleta/bloco4.sql (commit ba9ee85, conferido por SHA-256), renomeada para sb_residuos.
# Também confere, por leitura estática, que nenhum literal comum ('...') do arquivo contém barra invertida
# (só E'...' pode ter), o que torna o texto independente de standard_conforming_strings.
# Uso: python3 gera-sombra-e1.py <pasta auditoria/ do commit 2e59ed3 da branch auditoria/h3b-r10-desenho-v5>
import hashlib, re, sys
AUD = sys.argv[1]
b4 = open(f'{AUD}/h3b-coleta/bloco4.sql', encoding='utf-8').read()
assert hashlib.sha256(b4.encode()).hexdigest().startswith('7a62cc5b'), 'bloco4.sql não é o da r9 (ba9ee85)'
i = b4.index('residuos(modo, n, padrao, flags) as (values'); j = b4.index('\n),\nverificacao as (', i)
res = b4[i:j] + '\n)'
base = open('sombra-e1.base.sql', encoding='utf-8').read()
assert base.count('@@RESIDUOS@@') == 1
out = base.replace('@@RESIDUOS@@', '-- detector residual r9: cópia byte a byte de bloco4.sql (SHA-256 7a62cc5b…)\nsb_' + res)
# leitura estática: percorre o texto fora de comentários; todo literal '...' sem prefixo E não pode ter barra invertida
k, n = 0, len(out)
while k < n:
    if out.startswith('--', k): k = out.index('\n', k) if '\n' in out[k:] else n; continue
    if out[k] == "'":
        e = k > 0 and out[k - 1] in 'Ee' and (k < 2 or not (out[k - 2].isalnum() or out[k - 2] == '_'))
        j = k + 1
        while True:
            if out[j] == '\\' and e: j += 2; continue
            if out[j] == "'" and j + 1 < n and out[j + 1] == "'": j += 2; continue
            if out[j] == "'": break
            j += 1
        if not e and '\\' in out[k:j]: sys.exit('literal comum com barra invertida: ' + out[k:j][:80])
        k = j + 1; continue
    k += 1
open('sombra-e1.sql', 'w', encoding='utf-8').write(out)
print('sombra-e1.sql', hashlib.sha256(out.encode()).hexdigest(), 'residuos', res.count("\n  ('"))
