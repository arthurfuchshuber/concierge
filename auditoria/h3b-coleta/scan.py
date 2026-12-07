import re,sys
KW=r'\b(insert|update|delete|merge|alter|create|drop|truncate|grant|revoke|copy|call|do|vacuum|analyze|reindex|cluster|comment|lock|refresh|set|reset|notify|listen|security|execute|prepare|begin|commit|rollback|savepoint|select\s+.*\binto\b|nextval|setval|pg_terminate_backend|pg_cancel_backend|lo_import|lo_export|dblink|http_post|http_get|net\.)\b'
for f in sys.argv[1:]:
    s=open(f).read()
    # remove comments and string literals
    out=[];i=0;n=len(s)
    while i<n:
        if s.startswith('--',i):
            j=s.find('\n',i); i=n if j<0 else j
        elif s[i]=="'":
            i+=1
            while i<n:
                if s[i]=="'" and i+1<n and s[i+1]=="'": i+=2
                elif s[i]=="'": i+=1;break
                else: i+=1
            out.append("''")
        elif s[i]=='$':
            m=re.match(r'\$[A-Za-z_]*\$',s[i:])
            if m: print(f,'DOLLAR QUOTE FOUND'); 
            out.append(s[i]);i+=1
        else: out.append(s[i]);i+=1
    code=''.join(out)
    hits=sorted(set(m.group(0).lower().split()[0] for m in re.finditer(KW,code,re.I|re.S)))
    stmts=[x for x in code.split(';') if x.strip()]
    first=code.strip().split()[0].lower()
    print(f, 'comandos_de_escrita_ou_controle:', hits or 'nenhum', '| instrucoes:', len(stmts), '| comeca_com:', first)
