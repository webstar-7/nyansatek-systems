from common_t import *
P=8108;serve('/home/claude/accounts',P);dv=lambda br,B,u:Dev(br,B,u,port=P)
V=['dashboard','journal','ledger','trial','statements','accounts','settings']
def post(d,memo,dr,cr,n):
    d.go('journal');d.p.fill('#je_memo',memo)
    for i,(acc,f) in enumerate(((dr,'debit'),(cr,'credit'))):
        d.p.select_option(f'[data-line=accountId][data-idx="{i}"]',q(d,"c=>K.T('accounts').find(a=>a.code===c).id",acc));d.p.fill(f'[data-line={f}][data-idx="{i}"]',str(n))
    d.p.click('#je_post');d.p.wait_for_timeout(100)
bal=lambda d:'Debits = Credits' in d.text()
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome');B=Back('accounts',demo=True);B.mem['u-sel'].update(role='Accountant')
    o=dv(br,B,'u-own');ok('All branches' not in o.text(),'one branch: nothing new');net0=q(o,'netIncome()');as0=q(o,'assetsTotal()')
    for v in('ledger','trial','statements','journal'): o.go(v);ok('Whole business' not in o.text() and 'another branch' not in o.text(),v+': nothing new')
    o.go('journal');o.p.fill('#je_memo','My memo');o.p.click('[data-act=addline]');ok(o.p.input_value('#je_memo')=='My memo','adding a line keeps the memo');o.ctx.close()
    adum(B);B.mem['u-sel']['branch_id']=ADUM;o=dv(br,B,'u-own');f=dv(br,B,'u-sel')
    f.go('journal');ok('No journal entries yet' in f.text(),'Adum starts with empty books')
    post(f,'Cash sale','1000','4000',500);post(f,'Rent','5010','1000',120);ok('JE2-0002' in f.text(),'own entry numbers',f.text()[-300:]);f.go('trial');ok(bal(f) and 'Whole business' not in f.text(),'Adum’s trial balance balances; staff see only their branch');ok(q(f,'netIncome()')==380,'Adum net 380')
    f.sync();o.sync();o.go('journal');o.p.click('[data-act=send]');fill(o,amount=1000,memo='Float');btn(o,'Post');o.p.wait_for_timeout(200);ok(quiet(B,[o,f]),'settles down')
    ok(q(f,"()=>{const c=K.T('accounts').find(a=>a.code==='1000').id;return acctBalanceAsOf(c,today())}")==1380,'Adum cash 500-120+1000');f.go('trial');ok(bal(f),'Adum still balances')
    for sc,nm in((None,'Main'),('Whole business','whole business')):
        o.go('trial')
        if sc: o.p.click(f'button:text-is("{sc}")');o.p.wait_for_timeout(100)
        ok(bal(o),nm+': trial balance balances')
    ok(q(o,'netIncome()')==net0+380 and q(o,'assetsTotal()')==as0+380,'whole business = Main + Adum; money moved between them cancels out',(q(o,'netIncome()'),net0,q(o,'assetsTotal()'),as0))
    ok(q(o,"naturalBalance(get('accounts',BETWEEN))")==0,'“between branches” is zero for the whole business')
    o.go('statements');T=totals(o);ok(adds(T) and T[1]==[500,120,380],'statements: each branch, then the total',T);o.p.wait_for_timeout(2900);o.p.screenshot(path='accounts.png');o.p.click('button:text-is("Balance Sheet")');ok('Balance sheet balances' in o.text(),'balance sheet balances')
    o.p.click('button:text-is("This branch")');ok(q(o,'netIncome()')==net0,'back to Main only')
    # both reverse the same entry, one offline
    o.branch(ADUM);f.off=True
    for d in(f,o): d.go('journal');d.p.click('tr:has-text("JE2-0002") [data-act=reverse]');btn(d,'Reverse')
    f.off=False;ok(quiet(B,[f,o]),'settles down');ok(q(f,'netIncome()')==500,'the same entry reversed on two devices is reversed once',q(f,'netIncome()'))
    # half-typed entry survives another device's posting
    f.go('journal');f.p.fill('#je_memo','Half typed');f.p.evaluate("()=>document.activeElement.blur()");post(o,'Sale','1000','4000',10);o.sync();f.sync();ok(f.p.input_value('#je_memo')=='Half typed','a half-typed entry isn’t lost when another device posts')
    o.go('dashboard');T=totals(o);ok(adds(T) and T[1][0]==510,'overview: each branch, then the total',T);f.go('dashboard');ok('All branches' not in f.text(),'staff don’t see totals')
    finish(br,B,P,V,[o,f])
