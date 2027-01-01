from common_t import *
P=8104;serve('/home/claude/church',P);dv=lambda br,B,u:Dev(br,B,u,port=P)
V=['dashboard','give','members','events','attend','pledges','setup','settings','sms']
T_=lambda d,l:q(d,"l=>{const g=APP_CONFIG.smsGroups(K).find(g=>g.l.includes(l));return g?g.people().length:null}",l)
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome');B=Back('church',demo=True);B.mem['u-sel'].update(role='Financial secretary')
    o=dv(br,B,'u-own');ok('All branches' not in o.text(),'one branch: nothing new')
    for v in V: o.go(v)
    n=T_(o,'absent');ok(n==5,'absent last Sunday: the 5 not marked present',n);q(o,"()=>{K.T('events').find(e=>e.id==='e1').id='ev-real';K.T('attendance').forEach(a=>{if(a.eventId==='e1')a.eventId='ev-real'});K.save()}");ok(T_(o,'absent')==5,'...also for a real service, not only the sample one',T_(o,'absent'))
    q(o,"()=>{K.T('attendance').length=0;K.save()}");ok(T_(o,'absent')==0,'nothing marked yet: nobody is texted');o.sync();o.ctx.close()
    adum(B);B.mem['u-sel']['branch_id']=ADUM;o=dv(br,B,'u-own');f=dv(br,B,'u-sel')
    f.go('members');ok('Nothing here yet' in f.text(),'Adum starts with no members');f.p.click('[data-act=add]');fill(f,name='Kwadwo Adum',phone='0240008888',group='Choir');btn(f,'Save');ok('M2-0001' in f.text() and 'Move' not in f.text('#cbody'),'own member numbers; only the owner can move members')
    f.go('give');f.p.click('[data-act=add]');fill(f,memberId=q(f,"()=>mOpts()[0].l"),amount=100);btn(f,'Save');m=q(f,"()=>K.T('sms')[0].msg");ok('Healthway, Adum' in m and 'RC2-0001' in m,'receipt number and text name the branch',m)
    v=q(f,"()=>mOpts().find(x=>x.l.includes('Yaw Asante')).l");ok('Main branch' in v,'a visiting member can be found',v);f.p.click('[data-act=add]');fill(f,memberId=v,amount=40,type='Offering');btn(f,'Save')
    ok('GH₵140.00' in f.text('#csum'),'Adum received 140',f.text('#csum'));f.sync();o.sync();o.go('give');ok(adds(totals(o)) and totals(o)[1]==[2,100,40,140],'giving: by branch, then total',totals(o))
    # service and attendance, both marking at once
    f.go('events');f.p.click('.chips button:text-is("All")');ok('Nothing here yet' in f.text(),'own services');f.p.click('[data-act=add]');btn(f,'Save');q(f,"()=>{K.rows('events')[0].date=lastSunday();K.save()}");f.sync();o.sync();o.branch(ADUM)
    f.off=True
    for d in(f,o): d.go('attend');d.p.fill('#cc','M2-0001');d.p.press('#cc','Enter')
    f.off=False;ok(quiet(B,[f,o]),'settles down');ok(q(o,"()=>K.T('attendance').length")==1,'the same member marked on two devices counts once');f.go('attend');f.p.fill('#cc','M-0002');f.p.press('#cc','Enter');ok('Abena Owusu' in f.text() and '2 of 2' in f.text(),'a visitor from Main is marked present',f.text()[:300])
    f.sync();o.sync();o.go('dashboard');T=totals(o);ok(adds(T) and T[1][0]==1 and T[1][1]==2 and T[1][4]==140,'overview: each branch, then the total',T);o.p.wait_for_timeout(2900);o.p.screenshot(path='church.png')
    # move a member: giving stays
    o.branch(MAIN);o.go('members');o.p.fill('.search','Kofi Boateng');o.p.click('button:text-is("Move")');btn(o,'Move');o.sync();f.sync();f.go('members');ok('Kofi Boateng' in f.text(),'moved to Adum');o.go('give');ok(totals(o)[1][3]==140,'what he gave stays at Main',totals(o))
    ok(T_(f,'All members')==2 and T_(f,'every branch') is None and T_(o,'every branch')==21,'text groups follow the branch');f.go('dashboard');ok('All branches' not in f.text(),'staff don’t see totals')
    finish(br,B,P,V,[o,f])
