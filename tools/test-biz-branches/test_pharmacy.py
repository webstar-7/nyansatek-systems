from fake import *
fails=0
def ok(c,m,x=''):
    global fails
    print(('  ok   ' if c else '  FAIL ')+m+('' if c else '  '+str(x)[:400])); fails+=0 if c else 1
serve('/home/claude/pharmacy',8101)
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    # ---- one branch: nothing to notice ----
    B=Back(demo=True);o=Dev(br,B,'u-own')
    ok(len(B.rows('moves'))==22 and len(B.rows('drugs'))==22,'new demo business seeded',(len(B.rows('moves')),len(B.rows('drugs'))))
    ok(not any(k in d for d in B.rows('drugs') for k in('stock','batches','batch','expiry')),'no stock figures are saved on medicines',B.rows('drugs')[0])
    ok(o.p.query_selector('#ntbranch') is None and 'Branch transfers' not in o.text('#side') and 'All branches' not in o.text(),'one branch: no picker, no transfers screen, no branch table')
    ok(o.stock('d1')==140,'opening stock',o.stock('d1'))
    r=o.sell('Paracetamol',3); ok('Branch' not in r and o.stock('d1')==137 and 'D-' in r,'a sale takes stock',r)
    o.p.wait_for_timeout(600); s=[x for x in B.rows('sales') if x['items'][0].get('b')]; ok(len(s)==1 and 'branch_id' not in s[0] and s[0]['items'][0]['b']==[['B2400',s[0]['items'][0]['b'][0][1],3]],'the sale keeps the batch it took, untagged',s)
    o.go('settings');o.p.wait_for_timeout(400);ok('be bought in a demo' in o.text('#ntbranches'),'demo business: no buying')
    ok(not o.errs,'no errors',o.errs);o.ctx.close()
    # ---- buying the first extra branch ----
    for r in B.rows('drugs'): pass
    B.demo=False;o=Dev(br,B,'u-own');o.go('settings');o.p.wait_for_selector('#ntbadd:not([disabled])')
    ok('GH₵159 per month' in o.text('#ntbranches') and 'GH₵1,590 per year' in o.text('#ntbranches'),'price shown',o.text('#ntbranches'))
    o.p.click('#ntbadd');o.p.fill('[name=name]','main BRANCH');o.p.click('.modal .pri');ok('already have' in o.text('#toast-root'),'same name refused before paying')
    o.p.fill('[name=name]','Adum');o.p.click('.modal .pri');o.p.wait_for_function("document.querySelector('.modal')&&/Payment received/.test(document.querySelector('.modal').innerText)",timeout=9000)
    pd=o.p.evaluate("({a:__paid.amount,r:__paid.ref})");ok(pd['a']==15900 and pd['r'].startswith('MAN-BR-pharmacy-'+ORG),'paid GH₵159, and a slow confirmation is tried again',pd)
    o.p.click('.modal .pri');ok(o.p.query_selector('#ntbranch') is not None and len(B.br)==2,'the picker appears straight away')
    # ---- two branches ----
    o.branch(ADUM);ok(o.stock('d1')==0 and o.p.evaluate("NTC.branchName(NTC.branchId())")=='Adum','the new branch starts with no stock',o.stock('d1'))
    o.go('stock');o.p.fill('.search','Paracetamol');o.p.click('button:has-text("Receive stock")')
    for k,v in dict(qty='50',batch='ADU1',expiry='2099-05-01').items(): o.p.fill(f'[name={k}]',v)
    o.p.click('.modal .pri');ok(o.stock('d1')==50,'stock received at Adum',o.stock('d1'))
    o.p.click('button:has-text("Edit")');ok(o.p.query_selector('[name=stock]') is None and 'at this branch' in o.p.inner_text('.modal'),'Edit asks for this branch’s price');o.p.fill('[name=price]','5');o.p.click('.modal .pri')
    ok('5.00' in o.text('#cbody') and 'Normal price' in o.text('#cbody'),'branch price shown',o.text('#cbody'))
    r=o.sell('Paracetamol',2);ok('Adum' in r and '10.00' in r and 'D2-0001' in r,'receipt: branch, branch price, own numbering',r)
    o.branch(MAIN);ok(o.stock('d1')==137 and o.p.evaluate("priceOf(K.get('drugs','d1'))")==3.5,'Main untouched: stock 137, normal price')
    o.sync();ns=[x for x in B.rows('sales') if x.get('branch_id')==ADUM];ok(len(ns)==1,'the Adum sale is tagged Adum',ns)
    # staff
    o.go('settings');o.p.wait_for_selector('#ntusers table');o.p.click('#ntusers tr:has-text("Selorm") [data-a=edit]');o.p.select_option('[name=branch]',ADUM);o.p.click('.modal .pri');o.p.wait_for_timeout(500)
    ok(B.mem['u-sel']['branch_id']==ADUM and 'Adum' in o.text('#ntusers'),'staff placed at Adum',o.text('#ntusers'))
    d=Dev(br,B,'u-sel');ok(d.p.query_selector('#ntbranch') is None and 'Adum' in d.text('#top') and d.stock('d1')==48,'staff see their branch and its stock, no picker',(d.text('#top'),d.stock('d1')))
    ok('All branches' not in d.text(),'staff don’t see the branch totals')
    d.go('sales');ok('D2-0001' in d.text() and 'D-0001' not in d.text(),'staff sales list: their branch only')
    d.go('stock');ok(d.p.query_selector('[data-act=del]') is None,'staff can’t delete a shared medicine')
    o.p.click('#ntadd')
    for k,v in dict(name='Ama',username='ama.hw',password='temp-pass-1').items(): o.p.fill(f'[name={k}]',v)
    o.p.select_option('[name=role]','Dispenser');o.p.select_option('[name=branch]',ADUM);o.p.click('.modal .pri');o.p.wait_for_timeout(500);o.p.click('.modal .pri');ok(B.mem['u-new']['branch_id']==ADUM,'a new user starts at the branch chosen')
    o.p.wait_for_selector('#ntbranches [data-a=name]');o.p.click('#ntbranches tr:has-text("Adum") [data-a=name]');o.p.fill('[name=name]','Adum');o.p.click('.modal .pri');o.p.wait_for_timeout(300)
    # two tills at once, same branch, one offline
    o.branch(ADUM);o.sync();d.off=True
    d.sell('Paracetamol',10);o.sell('Paracetamol',5);o.sync();ok(o.stock('d1')==43,'owner’s till 48-5')
    d.off=False;d.sync();o.sync();ok(d.stock('d1')==33 and o.stock('d1')==33,'both tills agree: 48-5-10=33, nothing overwritten',(d.stock('d1'),o.stock('d1')))
    # cart survives another till's sale; oversell refused
    o.go('dispense');o.p.fill('#tq','Paracetamol');[o.p.click('#tgrid .tile') for _ in range(3)]
    d.sell('Paracetamol',31);d.sync();o.p.evaluate("()=>document.activeElement.blur()");o.sync()
    ok('Paracetamol' in o.text('#tcart') ,'another till’s sale doesn’t empty the cart');o.p.click('[data-act=pay]');ok('Only 2 left' in o.text('#toast-root'),'can’t sell units the other till already sold',o.text('#toast-root'))
    # transfer
    o.go('transfers');o.p.select_option('[data-chg=from]',MAIN);ok(o.p.input_value('[data-chg=to]')==ADUM,'From and To stay different')
    o.p.select_option('#tr_d','d1');o.p.fill('#tr_q','500');o.p.click('[data-act=line]');ok('Only 137 left' in o.text('#toast-root'),'can’t move more than there is')
    o.p.fill('#tr_q','37');o.p.select_option('#tr_d','d1');o.p.click('[data-act=line]');o.p.click('[data-act=move]');o.p.wait_for_timeout(900)
    ok(o.stock('d1')==39,'Adum 2+37',o.stock('d1'));o.p.screenshot(path='transfer.png')
    bs=o.p.evaluate("batchesAt('d1',NTC.branchId()).map(b=>b.batch+':'+b.qty)");ok(sorted(bs)==['ADU1:2','B2400:37'],'the batch and expiry date moved with the units',bs)
    d.sync();ok(d.stock('d1')==39,'staff device has it too',d.stock('d1'));d.go('transfers');ok('Move stock' not in d.text() and 'Main branch' in d.text(),'staff see the transfer but can’t make one',d.text())
    o.branch(MAIN);ok(o.stock('d1')==100,'Main 137-37',o.stock('d1'))
    # write-off at Main only
    o.go('alerts');o.p.click('[data-act=wo]');o.p.click('.modal .bad');o.p.wait_for_timeout(200);o.sync();w=B.rows('writeoffs');ok(len(w)==1 and w[0]['branch_id']==MAIN and w[0]['qty']>0,'write-off recorded at Main',w)
    # reports
    o.go('dashboard');t=o.text();ok('All branches' in t and 'Adum' in t,'overview: each branch, then the total',t[:600]);print(o.p.inner_text('#view .card.tc'));o.p.screenshot(path='overview.png',full_page=True)
    tot=o.p.evaluate("()=>[...document.querySelectorAll('#view .card.tc tbody tr')].map(r=>[...r.cells].slice(1).map(c=>+c.textContent.replace(/[^0-9.-]/g,'')))")
    ok(all(abs(tot[0][i]+tot[1][i]-tot[2][i])<.01 for i in range(6)),'the totals add up',tot)
    o.go('sales');ok('Sales by branch' in o.text(),'sales history: by branch, then total');o.p.screenshot(path='sales.png')
    # new medicine at Adum, offline reload
    o.branch(ADUM);o.go('stock');o.p.click('[data-act=add]')
    for k,v in dict(name='Testamol',price='9',reorder='2',stock='7').items(): o.p.fill(f'[name={k}]',v)
    o.p.select_option('[name=form]','Tablet');o.p.click('.modal .pri');ok('Enter the batch' in o.text('#toast-root'),'opening stock needs its batch and expiry')
    o.p.fill('[name=batch]','T1');o.p.fill('[name=expiry]','2099-01-01');o.p.click('.modal .pri');nid=o.p.evaluate("K.T('drugs').find(d=>d.name==='Testamol').id")
    ok(o.stock(nid)==7,'new medicine at Adum: 7');o.branch(MAIN);ok(o.stock(nid)==0,'...and 0 at Main');o.branch(ADUM);o.sync()
    o.p.reload();o.p.wait_for_selector('#app:not([hidden])');o.p.wait_for_timeout(600);ok(o.p.input_value('#ntbranch')==ADUM and o.stock(nid)==7,'the chosen branch and stock survive a reload')
    o.go('settings');o.p.wait_for_selector('#ntbadd:not([disabled])');o.p.wait_for_timeout(300);o.p.screenshot(path='settings.png',full_page=True)
    # lapsed
    B.br[1]['paid_through_date']='2026-01-01';d.p.reload();d.p.wait_for_selector('.login-card h2');d.p.wait_for_timeout(500);ok('Adum is paused' in d.text('#login'),'ended branch: staff paused',d.text('#login'))
    o.p.evaluate("()=>window.dispatchEvent(new Event('x'))");o.p.reload();o.p.wait_for_selector('#app:not([hidden])');o.p.wait_for_timeout(500);ok('has ended' in o.text('#top'),'owner sees a notice')
    ok(not o.errs and not d.errs,'no errors',o.errs+d.errs)
    # phone width, French, and the sample edition
    B.br[1]['paid_through_date']='2099-01-01';m=Dev(br,B,'u-own',vp=dict(width=390,height=800));m.p.wait_for_timeout(300);m.p.screenshot(path='phone.png');w=m.p.evaluate("document.documentElement.scrollWidth");ok(w<=390,'fits a phone',w)
    f=Dev(br,B,'u-own',lang='fr');f.p.evaluate("()=>{window.NT_I18N_MISSING=new Set()}")
    for v in('dashboard','transfers','stock','sales','settings','howto'): f.go(v);f.p.wait_for_timeout(500)
    f.go('settings');f.p.wait_for_selector('#ntbadd:not([disabled])');f.p.click('#ntbadd');f.p.wait_for_timeout(100);f.p.click('.modal [data-close]')
    f.go('stock');f.p.click('[data-act=edit] >> nth=0');f.p.wait_for_timeout(100);f.p.click('.modal [data-close]')
    import re as _r
    print('MISSING FR:',[x for x in sorted(f.p.evaluate("()=>[...NT_I18N_MISSING]")) if _r.search(r'(?i)branch|transfer|\bunits?\b|from|normal|stock value|working',x)])
    f.go('dashboard');f.p.screenshot(path='fr.png')
    c=br.new_context(service_workers='block');g=c.new_page();er=[];g.on('pageerror',lambda e:er.append(str(e)));c.route(re.compile('https://'),lambda r:r.fulfill(body=UMD,content_type='text/javascript') if 'supabase-js' in r.request.url else r.abort())
    g.goto('http://127.0.0.1:8101/index.html#demo');g.click('#lf .pri');g.wait_for_timeout(200)
    for v in('dispense','stock','alerts','sales','settings','dashboard'): g.evaluate("v=>K.go(v)",v)
    g.evaluate("K.go('dispense')");g.fill('#tq','Paracetamol');g.click('#tgrid .tile');g.click('[data-act=pay]');g.click('.modal .btn >> nth=0')
    g.reload();g.wait_for_timeout(300);ok(g.evaluate("syncAll(),K.get('drugs','d1').stock")==139 and not er,'the sample edition (#demo) still works',er)
print(fails,'FAILED' if fails else 'failures')
