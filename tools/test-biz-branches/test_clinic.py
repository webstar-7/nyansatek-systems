from common_t import *
P=8103;serve('/home/claude/clinic',P);dv=lambda br,B,u:Dev(br,B,u,port=P)
V=['dashboard','queue','appts','patients','visits','setup','settings']
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome');B=Back('clinic',demo=True);B.mem['u-sel'].update(role='Front desk');B.mem['u-lab']=dict(B.mem['u-sel'],user_id='u-lab',display_name='Dr. Efua',username='efua',role='Doctor')
    o=dv(br,B,'u-own');ok('All branches' not in o.text(),'one branch: nothing new');o.go('visits');ok('All branches' not in o.text(),'visits too');o.go('setup');ok('Sees patients at' not in o.text(),'setup too');o.ctx.close()
    adum(B);B.mem['u-sel']['branch_id']=ADUM;B.mem['u-lab']['branch_id']=ADUM
    o=dv(br,B,'u-own');f=dv(br,B,'u-sel');d=dv(br,B,'u-lab')
    f.go('queue');ok('Waiting0' in f.text().replace('\n',''),'Adum starts with an empty queue',f.text())
    f.p.click('[data-act=walk]');fill(f,patientId=q(f,"()=>pOpts()[0].l"),reason='Fever');btn(f,'Save');ok(q(f,"()=>K.rows('appointments')[0].q")==1,'its own queue numbers, from 1');f.sync();d.sync();o.sync()
    d.go('queue');d.p.click('[data-act=call]');d.p.wait_for_timeout(100);d.p.click('[data-act=fin]');fill(d,diagnosis='Malaria',rx='Coartem 1x2x3',fee=100,paid=20);btn(d,'Save visit');closeall(d);d.sync();f.sync();o.sync()
    o.go('queue');ok('Malaria' not in o.text() and 'Seen2' in o.text().replace('\n',''),'Main’s queue is its own',o.text()[:300])
    # privacy
    f.go('visits');f.p.click('[data-act=edit]');t=f.p.inner_text('.modal');ok('Diagnosis' not in t,'front desk: no diagnosis in Edit');
    # doctor changes the notes and takes nothing; front desk saves an older form and adds money
    q(d,"()=>{const v=K.rows('visits')[0];v.diagnosis='Severe malaria, referred';K.save()}");d.sync();f.sync()
    fill(f,fee=120);btn(f,'Save');f.sync();d.sync();v=q(d,"()=>JSON.parse(JSON.stringify(K.rows('visits')[0]))");ok(v['diagnosis']=='Severe malaria, referred' and v['fee']==120 and v['paid']==20,'an open form doesn’t undo the doctor’s newer notes',v)
    d.go('visits');d.p.click('[data-act=edit]');ok('Diagnosis' in d.p.inner_text('.modal'),'doctors do see it');closeall(d)
    # payments at the same time, one offline
    f.off=True
    for x,a in((f,30),(d,10)): x.go('visits');x.p.click('button:has-text("Take payment")');fill(x,amount=a);btn(x,'Record payment');closeall(x)
    f.off=False;ok(quiet(B,[f,d,o]),'settles down');A=[q(x,"()=>JSON.parse(JSON.stringify(K.T('visits').find(v=>v.diagnosis.startsWith('Severe'))))") for x in(f,d,o)];ok(A[0]==A[1]==A[2] and A[0]['paid']==60 and len(A[0]['payments'])==3,'two payments at once, one offline: both counted (20+30+10)',A[0])
    f.go('visits');f.p.click('[data-act=edit]');fill(f,paid=55);btn(f,'Save');ok(q(f,"()=>{const v=K.rows('visits')[0];return [v.paid,v.payments.reduce((t,p)=>t+p.amount,0)]}")==[55,55],'a corrected amount keeps the payments in step')
    f.p.click('button:text-is("Receipt")');ok('Adum' in f.p.inner_text('.modal') and q(f,"()=>{const v=add('visits',{patientId:'p1',date:today(),fee:1,paid:0});const r=JSON.stringify(visitReceipt(v));K.del('visits',v.id);return r}").find('Adum')>0,'receipt names the branch, even straight away');closeall(f)
    # shared patient, history, codes, reminders
    d.go('patients');d.p.click('tr:has-text("Akosua Frimpong") button:has-text("History")');t=d.p.inner_text('.modal');ok('Adum' in t and 'Main branch' in t,'the doctor sees visits at both branches',t);closeall(d)
    f.go('patients');ok(f.p.query_selector('[data-act=del]') is None,'staff can’t delete a shared patient');f.p.click('[data-act=add]');fill(f,name='New Adum',gender='Male',phone='0240009999');btn(f,'Save');ok(q(f,"()=>K.T('patients').find(p=>p.name==='New Adum').code")=='P2-0001','patient numbers differ per branch')
    f.go('appts');f.p.click('[data-act=add]');fill(f,patientId=q(f,"()=>pOpts()[0].l"),reason='Review');btn(f,'Save');f.p.click('button:text-is("Send reminder")');ok('Healthway, Adum on' in q(f,"()=>K.T('sms')[0].msg"),'the reminder says which branch',q(f,"()=>K.T('sms')[0].msg"))
    # practitioners
    o.go('setup');o.p.click('tr:has-text("Nurse Adjei") [data-act=edit]');o.p.select_option('[name=site]',ADUM);btn(o,'Save');ok('Adum' in o.text('#cbody'),'practitioner placed at Adum');ok('Nurse Adjei' not in q(o,"docs()"),'not offered at Main');o.sync();f.sync();ok('Nurse Adjei' in q(f,"docs()") and len(q(f,"docs()"))==3,'offered at Adum')
    ok(quiet(B,[f,d,o]),'settles down again');o.go('dashboard');T=totals(o);ok(adds(T) and T[1][2]==55,'overview: each branch, then the total',T);o.p.wait_for_timeout(2900);o.p.screenshot(path='clinic.png');o.go('visits');ok(adds(totals(o)),'visits: by branch, then total');f.go('dashboard');ok('All branches' not in f.text(),'staff don’t see totals')
    finish(br,B,P,V,[o,f,d])
