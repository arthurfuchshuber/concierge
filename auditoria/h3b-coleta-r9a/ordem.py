import os,json,datetime
S='../src/supabase/migrations'; D='../src/drizzle/migrations'
L=[(f.split('_')[0],'supabase/migrations/'+f) for f in os.listdir(S) if f.endswith('.sql')]
j=json.load(open(D+'/meta/_journal.json'))
for e in j['entries']:
    ts=datetime.datetime.fromtimestamp(e['when']/1000,datetime.UTC).strftime('%Y%m%d%H%M%S')
    L.append((ts,'drizzle/migrations/'+e['tag']+'.sql'))
for ts,f in sorted(L): print(ts,f)
