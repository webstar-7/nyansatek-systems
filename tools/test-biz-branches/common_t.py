from fake import *
F={'n':0}
def ok(c,m,x=''):
    print(('  ok   ' if c else '  FAIL ')+m+('' if c else '  '+str(x)[:500])); F['n']+=0 if c else 1
def q(d,js,a=None): return d.p.evaluate(js,a)
def btn(d,l): d.p.click(f'#modal-root .modal-back:last-child .btn:text-is("{l}")');d.p.wait_for_timeout(120)
def closeall(d): q(d,"()=>{document.getElementById('modal-root').innerHTML=''}")
def fill(d,**k):
    for n,v in k.items():
        e=d.p.query_selector(f'.modal-back:last-child [name={n}]')
        if e.evaluate("e=>e.tagName")=='SELECT': e.select_option(v)
        else: e.fill(str(v))
def adum(B): B.br.append(dict(id=ADUM,name='Adum',is_main=False,plan_cycle='monthly',paid_through_date='2099-01-01'));B.demo=False
def totals(d,i=0): return q(d,"i=>[...document.querySelectorAll('#view .card.tc')].filter(c=>/All branches/.test(c.textContent))[i].querySelectorAll('tbody tr').length&&[...[...document.querySelectorAll('#view .card.tc')].filter(c=>/All branches/.test(c.textContent))[i].querySelectorAll('tbody tr')].map(r=>[...r.cells].slice(1).map(c=>+c.textContent.replace(/[^0-9.-]/g,'')))",i)
def adds(T): return len(T)==3 and all(abs(T[0][i]+T[1][i]-T[2][i])<.01 for i in range(len(T[0])))
def quiet(B,ds):
    for d in ds*2: d.sync()
    n=B.rev
    for d in ds*2: d.sync()
    return B.rev==n
def finish(br,B,port,views,ds):
    ok(not B.refused,'the server refused nothing',B.refused[:2])
    w=Dev(br,B,'u-own',port=port,vp=dict(width=390,height=800));wide=[]
    for v in views:
        w.go(v)
        if q(w,"document.documentElement.scrollWidth")>390: wide.append(v)
    ok(not wide,'fits a phone',wide)
    f=Dev(br,B,'u-own',port=port,lang='fr');q(f,"()=>{window.NT_I18N_MISSING=new Set()}")
    for v in views+['howto']: f.go(v);f.p.wait_for_timeout(250)
    print('MISSING FR',[x for x in sorted(q(f,"()=>[...NT_I18N_MISSING]")) if re.search(r'^[A-Z][a-z]+( [a-z]+)*$|(?i:branch|this period|from )',x) and not re.search('[éèàçêî’]',x)][:60])
    cx=br.new_context(service_workers='block');g=cx.new_page();er=[];g.on('pageerror',lambda e:er.append(str(e)));cx.route(re.compile('https://'),lambda r:r.fulfill(body=UMD,content_type='text/javascript') if 'supabase-js' in r.request.url else r.abort())
    g.goto(f'http://127.0.0.1:{port}/index.html#demo');g.click('#lf .pri');g.wait_for_timeout(200);bad=[]
    for v in views:
        g.evaluate("v=>K.go(v)",v)
        if 'Something went wrong' in g.inner_text('#view'): bad.append(v)
    ok(not er and not bad,'the sample edition (#demo) still works',(er,bad));ok(not sum([d.errs for d in ds],[]),'no errors',[d.errs for d in ds])
    print(F['n'],'FAILED' if F['n'] else 'failures')
