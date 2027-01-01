import json,re
H='/home/claude/'; APPS='accounts hotel church clinic gym pharmacy transport diagnostics'.split()
class App:
    def __init__(s,a): s.a=a; s.p=H+a+'/index.html'; s.s=open(s.p,encoding='utf-8').read()
    def r(s,a,b,c=1):
        n=s.s.count(a); assert n==c,(n,a[:240]); s.s=s.s.replace(a,b)
    def kernel(s):
        r=s.r
        r("K.uid=p=>(p||'x')","K.rows=n=>window.NTC&&NTC.branchRows?NTC.branchRows(n):K.T(n); // the current branch's rows (all rows for shared tables)\nK.uid=p=>(p||'x')")
        r("let r=K.T(d.table).filter(inRange);","let r=K.rows(d.table).filter(inRange);")
        r("s.innerHTML=d.summary?d.summary(r):'';","s.innerHTML=d.summary?d.summary(r,()=>K.T(d.table).filter(inRange)):'';")
        r("const form=(row)=>K.formModal({","const form=(row)=>{const was=row?JSON.parse(JSON.stringify(d.values?d.values(row):row)):{};return K.formModal({")
        r("values:row||(d.defaults?d.defaults():{})","values:row?was:(d.defaults?d.defaults():{})")
        r("if(row){const out=d.before?d.before(v,row):v;K.upd(","if(row){const out=d.before?d.before(v,row,was):v;Object.keys(out).forEach(k=>{if(typeof out[k]!=='object'&&String(out[k]==null?'':out[k])===String(was[k]==null?'':was[k]))delete out[k];}); // only what was changed here: someone else may have changed the rest meanwhile\n        K.upd(")
        i=s.s.index("const form=(row)=>{const was"); j=s.s.index("K.toast('Saved','ok');paint();\n    }});",i); e="K.toast('Saved','ok');paint();\n    }});"
        s.s=s.s[:j]+e+"};"+s.s[j+len(e):]
        r("const act=K.T('activity').slice(0,7)","const act=K.rows('activity').slice(0,7)")
        r("""esc(k.s||'')+'</span></div>').join('')+'</div>'+
   '<div class="grid2">""","""esc(k.s||'')+'</span></div>').join('')+'</div>'+(d.extra||'')+
   '<div class="grid2">""")
        r("  cur=id;chromeAll();\n  const el","  cur=id;K.hold=null;chromeAll();\n  const el")
    def manual(s,en,fr,after='users'):
        m=re.search(r'^const NT_MANUAL=(\{.*\});$',s.s,re.M); M=json.loads(m.group(1)); at=next(i for i,x in enumerate(M['sections']) if x['id']==after)+1
        M['sections'].insert(at,en); s.s=s.s[:m.start(1)]+json.dumps(M,ensure_ascii=False,separators=(',',':'))+s.s[m.end(1):]
        f=H+s.a+'/i18n/manual.fr.json'; F=json.load(open(f,encoding='utf-8')); at=next(i for i,x in enumerate(F['sections']) if x['id']==after)+1
        F['sections'].insert(at,dict(id=en['id'],t=fr['t'],who=en['who'],body=fr['body'],jump=fr['jump'])); json.dump(F,open(f,'w',encoding='utf-8'),ensure_ascii=False,indent=0)
    def save(s):
        open(s.p,'w',encoding='utf-8').write(s.s)
        for i,x in enumerate(re.findall(r'<script>(.*?)</script>',s.s,re.S)): open(f'/tmp/{s.a}{i}.js','w').write(x)
def french(app,own):
    R=H+app+'/'; c=json.load(open(R+'i18n/common.fr.json',encoding='utf-8')); f=R+f'i18n/{app}.fr.json'; o=json.load(open(f,encoding='utf-8'))
    for k,v in own.items():
        if k not in c: o[k]=v
    json.dump(o,open(f,'w',encoding='utf-8'),ensure_ascii=False,indent=0); build(app)
def build(a):
    R=H+a+'/'; c=json.load(open(R+'i18n/common.fr.json',encoding='utf-8')); o=json.load(open(R+f'i18n/{a}.fr.json',encoding='utf-8')); cur=open(R+'fr.js',encoding='utf-8').read()
    M=json.load(open(R+'i18n/manual.fr.json',encoding='utf-8'))
    open(R+'fr.js','w',encoding='utf-8').write(cur[:cur.index('window.NT_FR = ')]+"window.NT_FR = "+json.dumps({**c,**o},ensure_ascii=False,separators=(',',':'))+";\n"+open(R+'i18n/patterns.fr.js',encoding='utf-8').read()+"window.NT_MANUAL_FR = "+json.dumps(M,ensure_ascii=False,separators=(',',':'))+";\n")
def bump(a):
    f=H+a+'/sw.js'; w=open(f).read(); n=int(re.search(r'nt-biz-v(\d+)',w).group(1)); open(f,'w').write(w.replace(f'nt-biz-v{n}',f'nt-biz-v{n+1}'))
COMMON_FR={"The rest of this page shows the branch you are working in. Change it at the top.":"Le reste de cette page montre la succursale où vous travaillez. Changez-la en haut.","Last 7 days":"7 derniers jours","Last 30 days":"30 derniers jours","Collected today":"Encaissé aujourd’hui","Collected":"Encaissé","All branches":"Toutes les succursales"}
NOTE="'The rest of this page shows the branch you are working in. Change it at the top.'"
# money received: a record's payments are the truth; `paid` is their sum
PAYS="""// The payments are the truth and `paid` is their sum, so two people taking payments for the same record both count.
const paysOf=v=>{const l=(v.payments||[]).slice(),d=Math.round(((+v.paid||0)-sum(l,p=>+p.amount||0))*100)/100;if(d)l.unshift({id:'y0',date:v.date||today(),amount:d,method:v.method||''});return l;};
const addPay=(v,amount,method)=>{v.payments=paysOf(v).concat([{id:K.uid('y'),date:today(),amount,method,by:(K.user()||{}).name||''}]);v.paid=Math.round(sum(v.payments,p=>+p.amount||0)*100)/100;};
const mergedPays=(tbl,v)=>{if(Array.isArray(v.payments)&&v.payments.length)v.paid=Math.round(sum(v.payments,p=>+p.amount||0)*100)/100;};
const gotOn=(vs,from,to)=>sum(vs,v=>sum(paysOf(v).filter(p=>p.date>=from&&p.date<=to),p=>+p.amount||0));
const multi=()=>NTC.multi(),owner=()=>NTC.isOwner(),branchOf=x=>NTC.branchOf(x);
const placeName=x=>K.S.settings.org+(multi()?', '+NTC.branchName(branchOf(x)):'');
"""
