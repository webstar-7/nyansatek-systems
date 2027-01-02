from common_t import *
import sys
def held(d,t): return q(d,"t=>{const c=Object.keys(localStorage).filter(k=>k.startsWith('nt-biz-cache-')).map(k=>JSON.parse(localStorage[k]))[0];return (c.S.t[t]||[]).map(r=>r.branch_id||'main')}",t)
def relogin(br,B,d,uid,port):   # another person on the same device: same storage, new sign-in
    st=d.ctx.storage_state();d.ctx.close();n=Dev.__new__(Dev);items={i['name']:i['value'] for o in st['origins'] for i in o['localStorage'] if i['name']!='nt-biz-auth' and 'last' not in i['name']}
    orig=br.new_context
    def nc(**k):
        c=orig(**k);c.add_init_script("if(!localStorage.getItem('__c')){localStorage.setItem('__c','1');const x=%s;Object.keys(x).forEach(k=>localStorage.setItem(k,x[k]))}"%json.dumps(items));return c
    class B2: new_context=staticmethod(nc)
    n.__init__(B2,B,uid,port=port);return n
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome');P=8120;serve('/home/claude/hotel',P)
    B=Back('hotel',demo=True);B.mem['u-sel'].update(role='Front desk');o=Dev(br,B,'u-own',port=P);f=Dev(br,B,'u-sel',port=P);ok(len(held(f,'payments'))>10,'one branch: staff have everything, as before')
    adum(B);B.mem['u-sel']['branch_id']=ADUM;n=B.rev;q(f,"()=>0")
    f.p.reload();f.p.wait_for_function("!document.getElementById('app').hidden");f.p.wait_for_timeout(700)
    ok(held(f,'payments')==[] and held(f,'bookings')==[] and held(f,'rooms')==[],'placed at Adum: Main’s records leave the device',[len(held(f,t)) for t in('payments','bookings','rooms')]);ok(len(held(f,'guests'))==10,'shared guests stay')
    f.sync();ok(B.rev==n and not any(r['deleted'] for r in B.rec.values()),'...and nothing was deleted on the server',B.rev-n)
    o.p.reload();o.p.wait_for_function("!document.getElementById('app').hidden");o.p.wait_for_timeout(500);o.branch(ADUM);o.go('setup');o.p.click('[data-act=add]');fill(o,no='1',type='Std',rate=100);btn(o,'Save');o.sync();f.sync();ok(held(f,'rooms')==[ADUM],'Adum’s new room arrives');ok(len(held(o,'payments'))>10,'the owner keeps everything')
    # moved while holding unsent work
    f.off=True;f.go('rooms');f.p.click('[data-act=room]');btn(f,'Check in a guest');fill(f,guestId=q(f,"()=>gOpts()[0].l"),ns=1,paid=100);btn(f,'Check in');f.p.wait_for_timeout(500)
    B.mem['u-sel'].update(prev=ADUM,branch_id=None);f.off=False;f.p.reload();f.p.wait_for_function("!document.getElementById('app').hidden");f.p.wait_for_timeout(900)
    ok(any(p.get('branch_id')==ADUM for p in B.rows('payments')) and not B.refused,'moved to Main with unsent work from Adum: it still gets in, at Adum',B.refused[:1]);h=held(f,'payments');ok(len(h)>10,'...and Main’s records arrive')
    B.mem['u-sel'].pop('prev');q(f,"()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('nt-biz-cache-'));}");ok(q(f,"()=>K.rows('payments').every(p=>p.branch_id!=='%s')"%ADUM),'the screen shows Main only')
    # one device, two people
    B.mem['u-sel']['branch_id']=ADUM;n=B.rev;x=relogin(br,B,o,'u-sel',P);ok(set(held(x,'payments'))=={ADUM} and len(held(x,'guests'))==10,'the owner’s device, then a staff sign-in: only Adum’s records are left',held(x,'payments'));x.sync();ok(B.rev==n,'nothing deleted on the server',B.rev-n)
    y=relogin(br,B,x,'u-own',P);ok(len(held(y,'payments'))>10,'the owner signs in again: everything is back')
    # a deletion inside the branch
    q(x,"()=>0") if False else None
    g=Dev(br,B,'u-sel',port=P);g.go('rooms');q(g,"()=>{K.add('rooms',{no:'77',type:'x',rate:1,status:'available'})}");g.sync();rid=q(g,"()=>K.T('rooms').find(r=>r.no==='77').id");q(g,"i=>{K.del('rooms',i)}",rid);g.sync();y.sync();ok(B.rec[('rooms',rid)]['deleted'] and B.rec[('rooms',rid)]['data'].get('branch_id')==ADUM and not B.refused,'staff can delete in their own branch, and the owner sees it go');ok(not(q(y,"i=>!!K.get('rooms',i)",rid)),'gone for the owner')
    ok(not(f.errs+g.errs+y.errs),'no errors',f.errs+g.errs+y.errs)
    # clinic: who sees the history
    P=8121;serve('/home/claude/clinic',P);B=Back('clinic',demo=True);B.mem['u-sel'].update(role='Front desk');B.mem['u-lab']=dict(B.mem['u-sel'],user_id='u-lab',username='efua',role='Doctor');o=Dev(br,B,'u-own',port=P);adum(B);B.mem['u-sel']['branch_id']=B.mem['u-lab']['branch_id']=ADUM
    f=Dev(br,B,'u-sel',port=P);d=Dev(br,B,'u-lab',port=P);ok(held(f,'visits')==[] and len(held(d,'visits'))==27 and held(d,'appointments')==[],'clinic: a doctor has the visit history, the front desk doesn’t',(len(held(f,'visits')),len(held(d,'visits'))))
    # diagnostics: own lab switched on and off
    P=8122;serve('/home/claude/diagnostics',P);B=Back('diagnostics',demo=True);B.mem['u-sel'].update(role='Scientist');o=Dev(br,B,'u-own',port=P);adum(B);l=Dev(br,B,'u-sel',port=P);B.put('orders',{**B.rows('orders')[0],'id':'zz','code':'DX2-0009','branch_id':ADUM});l.sync();ok(ADUM in held(l,'orders'),'lab at Main gets a centre’s request')
    o.p.reload();o.p.wait_for_function("!document.getElementById('app').hidden");o.p.wait_for_timeout(500)
    for want in(False,True): q(o,"([b,on])=>{K.setting('ownLab',on?{[b]:1}:{})}",[ADUM,not want]);o.sync();l.sync();q(l,"()=>NTC.refresh()");l.p.wait_for_timeout(200);l.p.reload();l.p.wait_for_function("!document.getElementById('app').hidden");l.p.wait_for_timeout(700);ok((ADUM in held(l,'orders'))==want,'centre with its own lab: '+('back with Main' if want else 'its requests leave Main’s devices'),held(l,'orders')[-3:])
    print(F['n'],'FAILED' if F['n'] else 'failures')
