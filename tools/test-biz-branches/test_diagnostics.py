from fake import *
fails=0
def ok(c,m,x=''):
    global fails
    print(('  ok   ' if c else '  FAIL ')+m+('' if c else '  '+str(x)[:500])); fails+=0 if c else 1
serve('/home/claude/diagnostics',8102)
def dev(br,B,u,**k): return Dev(br,B,u,port=8102,**k)
def q(d,js,a=None): return d.p.evaluate(js,a)
def order(d,code): return q(d,"c=>JSON.parse(JSON.stringify(K.T('orders').find(o=>o.code===c)||null))",code)
def openo(d,code): d.go('work');q(d,"c=>orderModal(K.T('orders').find(o=>o.code===c),()=>K.go('work'))",code);d.p.wait_for_timeout(60)
def btn(d,l): d.p.click(f'#modal-root .modal-back:last-child .btn:text-is("{l}")');d.p.wait_for_timeout(120)
def closeall(d):
    q(d,"()=>{document.getElementById('modal-root').innerHTML=''}")
def request(d,name,tests,paid=None):
    d.go('work');d.p.click('[data-act=new]');lab=q(d,"n=>pLabel(K.T('patients').find(p=>p.name===n))",name);d.p.fill('[name=pat]',lab)
    for t in tests: d.p.check(f'.trow[data-name$=" {t.lower()}"] input')
    if paid is not None: d.p.fill('[name=paid]',str(paid))
    btn(d,'Save request');d.p.wait_for_timeout(200);c=q(d,"()=>K.T('orders')[K.T('orders').length-1].code");closeall(d);d.go('work');return c
def samples(d,code): openo(d,code);btn(d,'Take samples');d.p.uncheck('[data-lbl]');btn(d,'Samples taken');closeall(d)
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    B=Back('diagnostics',demo=True);B.mem['u-sel'].update(role='Front desk');B.mem['u-lab']=dict(B.mem['u-sel'],user_id='u-lab',display_name='Kofi Lab',username='kofi',role='Scientist')
    o=dev(br,B,'u-own')
    ok(len(B.rows('moves'))==10 and not any('qty' in x or 'expiry' in x for x in B.rows('stock')),'new demo business: stock worked out from records')
    o.go('work');ok('From' not in o.text('#wk') and o.p.query_selector('#ntbranch') is None,'one branch: nothing new on the worklist');o.go('setup');ok('Centres' not in o.text(),'one branch: no Centres tab')
    q(o,"()=>{syncStock()}");ok(q(o,"K.get('stock','s1').qty")==180,'opening stock');c=request(o,'Akosua Frimpong',['HB']);ok(c.startswith('DX-00'),'number as before',c);ok(not o.errs,'no errors',o.errs);o.ctx.close()
    # ---- a collection centre at Adum, the lab at Main ----
    B.br.append(dict(id=ADUM,name='Adum',is_main=False,plan_cycle='monthly',paid_through_date='2099-01-01'));B.mem['u-sel']['branch_id']=ADUM;B.demo=False
    o=dev(br,B,'u-own');f=dev(br,B,'u-sel');l=dev(br,B,'u-lab')
    f.go('work');ok(f.text('#wk').count('DX-')==0,'the centre starts with an empty worklist',f.text('#wk')[:200])
    c=request(f,'Kwesi Appiah',['FBC','MPS'],paid=0);ok(c=='DX2-0001','the centre has its own numbers',c);f.sync();l.sync()
    l.go('work');ok(c not in l.text('#wk'),'not at the lab before the sample is taken');samples(f,c);f.sync();l.sync();l.go('work')
    ok(c in l.text('#wk') and 'From Adum' in l.text('#wk'),'once taken, the lab sees it, marked From Adum');l.p.screenshot(path='lab.png')
    c2=request(l,'Kojo Antwi',['HB']) if False else None
    # lab opens the results; meanwhile the centre takes the payment; then the lab saves
    openo(l,c);t=l.p.inner_text('.modal');ok('Take payment' not in t and 'Enter results' in t and 'Adum' in t,'the lab can enter results but not take the centre’s money',t);btn(l,'Enter results')
    openo(f,c);btn(f,'Take payment');btn(f,'Record payment');closeall(f);f.sync();l.sync()
    l.p.fill('[data-p="WBC"]','14.2');l.p.fill('[data-p="Haemoglobin (Hb)"]','9.1');l.p.select_option('[data-p="Malaria parasites"]','Seen');btn(l,'Send for approval');l.sync();f.sync();o.sync()
    A=[order(d,c) for d in(f,l,o)];ok(all(x==A[0] for x in A),'all three devices agree')
    ok(A[0]['paid']==90 and A[0]['items'][0]['res'].get('WBC')=='14.2' and A[0]['items'][1]['st']=='resulted','payment and results are both kept (window open while the other change arrived)',A[0])
    # both change it at the same moment, one offline
    o.go('work');openo(o,c);btn(o,'Approve');c3=c
    o.off=True;btn(o,'Approve');closeall(o);f.go('orders')
    q(f,"c=>{const o=K.T('orders').find(o=>o.code===c);o.notes='allergic to plaster';o.payments=o.payments.concat([{id:K.uid('y'),date:today(),amount:5,method:'Cash',by:'Front'}]);o.paid+=5;K.save()}",c);f.sync()
    o.off=False;o.sync();f.sync();l.sync();A=[order(d,c) for d in(f,l,o)]
    ok(all(x==A[0] for x in A) and all(i['st']=='approved' for i in A[0]['items']) and A[0]['paid']==95 and len(A[0]['payments'])==2 and A[0]['notes']=='allergic to plaster','approved offline while the centre added a payment: both kept, once',A[0])
    for d in(f,o):
        q(d,"([c,w])=>{const o=K.T('orders').find(o=>o.code===c);o.payments=o.payments.concat([{id:K.uid('y'),date:today(),amount:1,method:'Cash',by:w}]);o.paid+=1;K.save()}",[c,d.uid])
    for d in(f,o,f,o,l): d.sync()
    A=[order(d,c) for d in(f,l,o)];ok(all(x==A[0] for x in A) and len(A[0]['payments'])==4 and A[0]['paid']==97,'two payments taken at once: both counted',A[0]);n=B.rev;[d.sync() for d in(f,o,l)];ok(B.rev==n,'then everything is quiet (no endless re-sending)',B.rev-n)
    # release at the centre
    f.go('work');ok(c in f.text('#wk') and 'Release' in f.text('#wk'),'approved: the centre releases it');l.go('work');ok(c not in l.text('#wk'),'and it leaves the lab’s list')
    rep=q(f,"c=>reportBody(K.T('orders').find(o=>o.code===c))",c);ok('<span>Branch</span>Adum' in rep and '14.2' in rep and 'High' in rep,'the report names the branch')
    f.p.click(f'.qc:has-text("{c}") [data-act=rel]');f.p.uncheck('[data-pr]');btn(f,'Release');q(f,"()=>K.S.t.sms") ;ok('Healthway, Adum' in q(f,"()=>K.T('sms')[0].msg"),'the text says which branch to come to',q(f,"()=>K.T('sms')[0].msg"))
    # imaging stays at the centre
    u=request(f,'Afia Kyei',['USABD']);f.sync();l.sync();l.go('work');ok(u not in l.text('#wk'),'a scan done at the centre isn’t sent to the lab')
    # duplicate numbers
    q(f,"()=>{const o=K.T('orders').find(o=>o.code==='DX2-0002');K.add('orders',Object.assign(JSON.parse(JSON.stringify(o)),{id:'dup1',patientId:'p1'}))}");f.go('work');ok('Another request has this number' in f.text('#wk') and q(f,"()=>findOrder('DX2-0002')") is None and 'Two requests have the number' in f.text('#toast-root'),'the same number twice is flagged, and a scan never guesses')
    # own lab
    c=request(f,'Yaw Darko',['HB']);samples(f,c);f.sync();o.sync();o.branch(MAIN);o.go('setup');o.p.click('button:has-text("Centres")');o.p.screenshot(path='centres.png');o.p.click(f'[data-b="{ADUM}"]');o.p.wait_for_timeout(500);o.sync();l.sync();l.go('work');ok(c not in l.text('#wk'),'a branch with its own lab keeps its samples')
    o.p.click(f'[data-b="{ADUM}"]');o.p.wait_for_timeout(500);o.sync();l.sync();l.go('work');ok(c in l.text('#wk'),'...and back')
    # price per branch
    o.branch(ADUM);o.go('setup');o.p.fill('#stp .search','ESR');o.p.click('#stp [data-act=edit]');o.p.fill('[name=price]','45');btn(o,'Save');ok('45.00' in o.text('#stp') and 'Normal price' in o.text('#stp'),'a test can have its own price at a branch',o.text('#stp'));o.sync();f.sync();l.sync()
    ok(q(f,"priceOf(K.T('tests').find(t=>t.code==='ESR'))")==45 and q(l,"priceOf(K.T('tests').find(t=>t.code==='ESR'))")==30,'45 at Adum, 30 at Main')
    # reagents
    o.branch(MAIN);o.go('stock');o.p.fill('.search','EDTA');o.p.click('button:has-text("Send to branch")');o.p.fill('[name=n]','80');btn(o,'Send');ok('100 pieces' in o.text('#cbody'),'80 tubes sent: 100 left at Main',o.text('#cbody'));o.sync();l.sync()
    l.go('stock');l.p.fill('.search','EDTA');l.off=True
    for d,nn in((l,10),(o,5)):
        d.p.click('button:text-is("Use")');d.p.fill('[name=n]',str(nn));btn(d,'Take from stock')
    l.off=False
    for d in(o,l,o): d.sync()
    lv=[q(d,"()=>{syncStock();return K.get('stock','s1').qty}") for d in(o,l)];ok(lv==[85,85],'two people use stock at once: 100-10-5=85',lv)
    o.p.click('[data-act=edit]');o.p.fill('[name=qty]','90');btn(o,'Save');ok(q(o,"K.get('stock','s1').qty")==90,'a corrected count');o.branch(ADUM);ok(q(o,"()=>{syncStock();const x=K.get('stock','s1');return [x.qty,!!x.expiry]}")==[80,True],'Adum has 80, with the expiry date')
    # reports
    o.go('dashboard');T=q(o,"()=>[...document.querySelectorAll('#view .card.tc tbody tr')].map(r=>[...r.cells].slice(1).map(c=>+c.textContent.replace(/[^0-9.-]/g,'')))");ok(len(T)==3 and all(abs(T[0][i]+T[1][i]-T[2][i])<.01 for i in range(6)),'overview: each branch, then the total',T);o.p.wait_for_timeout(3000);o.p.screenshot(path='dx.png',full_page=True)
    o.go('orders');ok('Requests by branch' in o.text(),'requests: by branch, then total');f.go('dashboard');ok('All branches' not in f.text(),'staff don’t see totals')
    o.go('patients');o.p.fill('.search','Kwesi Appiah');o.p.click('button:has-text("History")');ok('Adum' in o.p.inner_text('.modal'),'patient history says where');closeall(o)
    o.p.reload();o.p.wait_for_function("!document.getElementById('app').hidden");o.p.wait_for_timeout(500);ok(o.p.input_value('#ntbranch')==ADUM,'reload');ok(not(o.errs+f.errs+l.errs),'no errors',o.errs+f.errs+l.errs)
    w=dev(br,B,'u-own',vp=dict(width=390,height=800));w.go('work');ok(q(w,"document.documentElement.scrollWidth")<=390,'fits a phone')
    F=dev(br,B,'u-own',lang='fr');q(F,"()=>{window.NT_I18N_MISSING=new Set()}")
    for v in('dashboard','work','orders','stock','setup','howto'): F.go(v);F.p.wait_for_timeout(300)
    F.go('setup');F.p.click('#view .chips button >> nth=3');F.go('work')
    M=sorted(q(F,"()=>[...NT_I18N_MISSING]"));print('MISSING FR',[x for x in M if re.search(r'(?i)branch|centre|sample|another|from |send|own|collected|overdue',x)])
    cx=br.new_context(service_workers='block');g=cx.new_page();er=[];g.on('pageerror',lambda e:er.append(str(e)));cx.route(re.compile('https://'),lambda r:r.fulfill(body=UMD,content_type='text/javascript') if 'supabase-js' in r.request.url else r.abort())
    g.goto('http://127.0.0.1:8102/index.html#demo');g.click('#lf .pri');g.wait_for_timeout(200)
    bad=[v for v in('work','orders','patients','refs','setup','stock','settings','dashboard') if (g.evaluate("v=>K.go(v)",v),'Something went wrong' in g.inner_text('#view'))[1]];ok(not er and not bad,'the sample edition (#demo) still works',(er,bad))
print(fails,'FAILED' if fails else 'failures')
