from common_t import *
P=8105;serve('/home/claude/gym',P);dv=lambda br,B,u:Dev(br,B,u,port=P)
V=['dashboard','checkin','members','plans','payments','settings','sms']
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome');B=Back('gym',demo=True);B.mem['u-sel'].update(role='Front desk')
    o=dv(br,B,'u-own');ok('All branches' not in o.text(),'one branch: nothing new');o.ctx.close()
    adum(B);B.mem['u-sel']['branch_id']=ADUM;o=dv(br,B,'u-own');f=dv(br,B,'u-sel')
    f.go('checkin');ok('Nobody has checked in' in f.text(),'Adum: own check-ins');f.p.fill('#kc','M-0001');f.p.press('#kc','Enter');f.p.wait_for_timeout(200);ok('WELCOME' in f.p.inner_text('#modal-root') and 'Kwame Mensah' in f.text(),'a Main member trains at Adum with the same card');closeall(f)
    o.branch(ADUM);o.go('plans');o.p.click('tr:has-text("Monthly") [data-act=edit]');fill(o,price=150);btn(o,'Save');ok('150.00' in o.text('#cbody') and 'Normal price GH₵200.00' in o.text('#cbody'),'Monthly is 150 at Adum only',o.text('#cbody'));o.sync();f.sync()
    f.go('members');f.p.click('[data-act=add]');fill(f,name='Yaa Adum',phone='0240007777',planId='pl3');btn(f,'Save');t=f.p.inner_text('.modal');ok('150.00' in t and 'R2-0001' in t and 'Adum' in t,'receipt: branch price, number and name',t);closeall(f)
    ok('M2-0001' in f.text() and f.p.query_selector('[data-act=del]') is None,'own member numbers; staff can’t delete a shared member')
    f.p.fill('.search','Kojo Antwi') if False else None;f.p.fill('.search','M-0009');f.p.click('button:text-is("Renew")');btn(f,'Renew and show receipt');ok('150.00' in f.p.inner_text('.modal'),'a Main member renews at Adum');closeall(f)
    f.go('checkin');f.p.click('[data-act=daypass]');btn(f,'Take payment and check in');closeall(f);ok(quiet(B,[f,o]),'settles down')
    o.go('payments');T=totals(o);ok(adds(T) and T[1]==[3,320],'payments: by branch, then total',T);o.branch(MAIN);ok(q(o,"()=>priceOf(planOf('pl3'))")==200,'still 200 at Main');ok(q(o,"()=>left(K.T('members').find(m=>m.code==='M-0009'))")==30,'the renewal counts everywhere')
    o.go('dashboard');T=totals(o);ok(adds(T) and T[1][:3]==[1,2,320],'overview: each branch, then the total',T);o.p.wait_for_timeout(2900);o.p.screenshot(path='gym.png');f.go('dashboard');ok('All branches' not in f.text(),'staff don’t see totals')
    finish(br,B,P,V,[o,f])
