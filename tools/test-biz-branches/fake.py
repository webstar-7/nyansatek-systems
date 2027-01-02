import json,re,copy,time,uuid,http.server,threading,functools,urllib.parse as U,base64
from playwright.sync_api import sync_playwright
ORG='592659c3-f30c-4023-a3a3-a56b0f4ed474'; MAIN='aaaaaaaa-0000-4000-8000-000000000001'; ADUM='aaaaaaaa-0000-4000-8000-000000000002'
UMD=open('/home/claude/t/node_modules/@supabase/supabase-js/dist/umd/supabase.js').read()
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def serve(d,port):
    s=http.server.ThreadingHTTPServer(('127.0.0.1',port),functools.partial(H,directory=d)); threading.Thread(target=s.serve_forever,daemon=True).start()
class Back:
    def __init__(s,app='pharmacy',branches=1,demo=False,country='GH',cur='GHS'):
        s.app=app;s.refused=[];s.rev=0;s.rec={};s.calls=[];s.country=country;s.cur=cur;s.demo=demo
        s.br=[dict(id=MAIN,name='Main branch',is_main=True,plan_cycle=None,paid_through_date=None)]
        if branches>1: s.br.append(dict(id=ADUM,name='Adum',is_main=False,plan_cycle='monthly',paid_through_date='2099-01-01'))
        s.mem={'u-own':dict(user_id='u-own',display_name='Akua Owner',username=None,email='o@x.gh',role='Owner',is_owner=True,active=True,branch_id=None),
               'u-sel':dict(user_id='u-sel',display_name='Selorm',username='selorm',email=None,role='Dispenser',is_owner=False,active=True,branch_id=None)}
    def put(s,tbl,row,deleted=False):
        s.rev+=1;s.rec[(tbl,row['id'])]=dict(org_id=ORG,tbl=tbl,id=row['id'],data=row,deleted=deleted,rev=s.rev)
    def rows(s,tbl): return [r['data'] for (t,_),r in s.rec.items() if t==tbl and not r['deleted']]
    SC=dict(accounts=['journal','activity'],hotel=['rooms','bookings','payments','activity'],church=['contributions','events','attendance','pledges','activity'],clinic=['appointments','visits','activity'],gym=['payments','checkins','activity'],pharmacy=['sales','receipts','writeoffs','moves','counts','activity'],transport=['tickets','activity'],diagnostics=['orders','moves','activity'])
    def sees(s,u,tbl,d):   # = biz_row_visible in accounts/supabase/migrations
        m=s.mem[u]
        if m['is_owner'] or m.get('all_branches') or len(s.br)<2 or tbl not in s.SC[s.app]: return True
        b=d.get('branch_id') or MAIN; at=[m['branch_id'] or MAIN]+([m['prev'] or MAIN] if 'prev' in m else [])
        if b in at: return True
        if tbl=='visits': return m['role']!='Front desk'
        if tbl=='orders': return MAIN in at and b not in ((s.rec.get(('_settings','org')) or {}).get('data',{}).get('ownLab') or {})
        if tbl=='tickets':
            t=(s.rec.get(('trips',d.get('tripId'))) or {}).get('data'); return bool(t) and ((t.get('branch_id') or MAIN) in at or t['date']>=time.strftime('%Y-%m-%d'))
        return False
    def orgs(s,u):
        m=s.mem[u]
        return [dict(id=ORG,name='Healthway',role=m['role'],is_owner=m['is_owner'],status='active',paid_through_date='2099-01-01',plan_key='standard',usable=True,must_change_password=False,display_name=m['display_name'],is_demo=s.demo,country=s.country,currency=s.cur,branch_id=m['branch_id'],all_branches=bool(m.get('all_branches')),branches=copy.deepcopy(s.br))]
    def handle(s,route,dev):
        req=route.request;u=U.urlparse(req.url);p=u.path;q=U.parse_qs(u.query)
        h={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','access-control-expose-headers':'*'}
        def ok(b,st=200): route.fulfill(status=st,headers={**h,'content-type':'application/json'},body=json.dumps(b))
        if req.method=='OPTIONS': return route.fulfill(status=204,headers=h)
        if dev.off: return route.abort('internetdisconnected')
        body=req.post_data_json if req.post_data else {}
        if p.endswith('/auth/v1/logout'): return ok({})
        if '/auth/v1/' in p: return ok(dev.user)
        if p.endswith('/rpc/biz_my_orgs'): return ok(s.orgs(dev.uid))
        if p.endswith('/rpc/biz_sms_status'): return ok(dict(sender=None,requested=None,allowance=1000,rate=.05,used=0))
        if p.endswith('/rpc/biz_rename_branch'):
            next(b for b in s.br if b['id']==body['p_branch'])['name']=body['p_name'];return ok(None)
        if p.endswith('/rpc/biz_set_member_branch'): s.mem[body['p_user']].update(prev=s.mem[body['p_user']]['branch_id'],branch_id=body['p_branch'],all_branches=body.get('p_all',False));return ok(None)
        if p.endswith('/biz_members'): return ok(list(s.mem.values()))
        if p.endswith('/biz_records'):
            if req.method=='POST':
                for r in body:
                    old=s.rec.get((r['tbl'],r['id']))
                    if not s.sees(dev.uid,r['tbl'],r['data']) or (old and not s.sees(dev.uid,r['tbl'],old['data'])): s.refused.append((dev.uid,r)); return ok(dict(message='new row violates row-level security policy',code='42501'),403)
                for r in body: s.rev+=1;s.rec[(r['tbl'],r['id'])]={**r,'rev':s.rev}
                return ok(None,201)
            if 'rev' in q:
                f=int(q['rev'][0].split('.')[1]);return ok(copy.deepcopy(sorted([r for r in s.rec.values() if r['rev']>f and s.sees(dev.uid,r['tbl'],r['data'])],key=lambda r:r['rev'])[:1000]))
            return ok([])
        if p.endswith('/functions/v1/biz-staff'):
            if body['action']=='create': s.mem['u-new']=dict(user_id='u-new',display_name=body.get('name'),username=body.get('username'),email=None,role=body.get('role'),is_owner=False,active=True,branch_id=None)
            return ok(dict(ok=True,userId='u-new',username=body.get('username')))
        if p.endswith('/functions/v1/biz-send-sms'): return ok(dict(results=[{'ok':True}]*len(body.get('messages',[]))))
        if p.endswith('/add-branch'):
            s.calls.append(body)
            if body['mode']=='quote': return ok(dict(amountPesewas=15900 if body['cycle']=='monthly' else 159000,local=dict(currency='GHS',amount=159 if body['cycle']=='monthly' else 1590)))
            if len([c for c in s.calls if c.get('reference')==body['reference']])==1: return ok({'error':'Payment verification failed'},400)
            if body.get('branchName'): s.br.append(dict(id=ADUM,name=body['branchName'],is_main=False,plan_cycle=body['cycle'],paid_through_date='2099-01-01'))
            return ok({'ok':True})
        print('UNHANDLED',req.method,req.url);ok({})
class Dev:
    def __init__(d,browser,back,uid,port=8101,lang=None,vp=None):
        d.uid=uid;d.off=False;d.errs=[];d.back=back
        d.user=dict(id=uid,aud='authenticated',role='authenticated',email=('o@x.gh' if uid=='u-own' else 'selorm@pharmacy.staff.nyansatek.systems'),user_metadata={},app_metadata={})
        b=lambda o:base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
        ses=dict(access_token=b({'alg':'HS256','typ':'JWT'})+'.'+b({'sub':uid,'exp':4102444800})+'.c2ln',refresh_token='r',token_type='bearer',expires_in=999999,expires_at=4102444800,user=d.user)
        d.ctx=browser.new_context(viewport=vp or dict(width=1280,height=900),service_workers='block');d.p=d.ctx.new_page()
        d.p.on('pageerror',lambda e:d.errs.append(str(e)));d.p.on('console',lambda m:d.errs.append(m.text) if m.type=='error' and 'ERR_' not in m.text and '40' not in m.text else None)
        d.ctx.route(re.compile(r'https://'),lambda r:r.fulfill(body=UMD,content_type='text/javascript') if 'supabase-js' in r.request.url else (r.fulfill(body="window.PaystackPop={setup:o=>({openIframe(){window.__paid=o;setTimeout(()=>o.callback({reference:o.ref}),30)}})};",content_type='text/javascript') if 'paystack' in r.request.url else back.handle(r,d)))
        d.ctx.add_init_script("if(!localStorage.getItem('nt-biz-auth'))localStorage.setItem('nt-biz-auth',%s);"%json.dumps(json.dumps(ses))+("localStorage.setItem('nt_lang','%s');"%lang if lang else ''))
        d.url=f'http://127.0.0.1:{port}/index.html';d.p.goto(d.url);d.p.wait_for_function("!document.getElementById('app').hidden||/paused|locked/.test(document.getElementById('login').innerText)");d.p.wait_for_timeout(500)
    def go(d,v): d.p.evaluate("v=>K.go(v)",v);d.p.wait_for_timeout(60)
    def sync(d): d.p.evaluate("()=>NTC.refresh()");d.p.wait_for_timeout(500);d.p.evaluate("()=>NTC.refresh()");d.p.wait_for_timeout(200)
    def text(d,s='#view'): return d.p.inner_text(s)
    def stock(d,id): return d.p.evaluate("id=>{syncAll();return K.get('drugs',id).stock}",id)
    def branch(d,id): d.p.select_option('#ntbranch',id);d.p.wait_for_timeout(100)
    def sell(d,name,n=1,rx=None):
        d.go('dispense');d.p.fill('#tq',name);d.p.wait_for_timeout(40)
        for _ in range(n): d.p.click('#tgrid .tile')
        if rx: d.p.fill('#tf_rx',rx)
        d.p.click('[data-act=pay]');d.p.wait_for_timeout(80)
        t=d.p.inner_text('.modal');d.p.click('.modal footer .btn >> nth=0');return t
