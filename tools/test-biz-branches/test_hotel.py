from common_t import *
P=8106;serve('/home/claude/hotel',P);dv=lambda br,B,u:Dev(br,B,u,port=P)
V=['dashboard','rooms','bookings','guests','payments','setup','settings','sms']
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome');B=Back('hotel',demo=True);B.mem['u-sel'].update(role='Front desk')
    o=dv(br,B,'u-own');ok('All branches' not in o.text(),'one branch: nothing new')
    b0=q(o,"()=>{const b=K.T('bookings').find(b=>b.ref==='BK-0001');return [total(b),paidOf(b),balance(b)]}");ok(b0==[790,250,540],'bills as before',b0)
    o.go('bookings');ok('booked twice' not in o.text(),'no false double bookings');o.ctx.close()
    adum(B);B.mem['u-sel']['branch_id']=ADUM;o=dv(br,B,'u-own');f=dv(br,B,'u-sel')
    f.go('rooms');ok('No rooms yet' in f.text(),'Adum starts with no rooms');o.branch(ADUM);o.go('setup');o.p.click('[data-act=add]');fill(o,no='101',type='Standard',rate=200);btn(o,'Save');ok('101' in o.text('#cbody'),'a room 101 is allowed at each branch');o.sync();f.sync()
    f.go('rooms');f.p.click('[data-act=room]');btn(f,'Check in a guest');fill(f,guestId=q(f,"()=>gOpts()[0].l"),ns=2,paid=100);btn(f,'Check in');b=q(f,"()=>K.rows('bookings')[0]");ok(b['ref']=='BK2-0001' and b['rate']==200 and b['paid']==100,'checked in: own number, rate kept',b);f.sync();o.sync()
    # payments and charges at the same time, one offline
    f.off=True
    for d,a in((f,50),(o,70)):
        d.go('rooms');d.p.click('[data-act=room]');btn(d,'Take payment');fill(d,amount=a);btn(d,'Record payment');d.p.click('[data-act=room]');btn(d,'Add charge');fill(d,amount=10);btn(d,'Save')
    f.off=False;ok(quiet(B,[f,o]),'settles down');A=[q(d,"()=>{const b=K.rows('bookings')[0];return [total(b),paidOf(b),balance(b),b.charges.length]}") for d in(f,o)];ok(A==[[420,220,200,2]]*2,'two payments and two equal charges at once: all counted',A)
    q(o,"()=>{K.rows('rooms')[0].rate=999;K.save()}");ok(q(o,"()=>total(K.rows('bookings')[0])")==420,'a new room rate doesn’t change an old bill')
    o.go('bookings');ok('BK-' not in o.text('#cbody'),'Adum’s bookings only');o.p.click('button:text-is("Invoice")');t=o.p.inner_text('.modal');ok('Adum' in t and '200.00' in t,'invoice names the branch, at the agreed rate',t);closeall(o)
    # double booking made offline on two devices is shown
    f.off=True
    for d in(f,o):
        d.go('bookings');d.p.click('[data-act=add]');fill(d,roomId=q(d,"()=>K.rows('rooms')[0].id"),guestId=q(d,"()=>gOpts()[1].l"),checkIn=q(d,"addDays(today(),9)"),checkOut=q(d,"addDays(today(),11)"));btn(d,'Save')
    f.off=False;quiet(B,[f,o]);o.go('bookings');ok(o.text('#cbody').count('Room booked twice')==2,'the same room booked on two offline devices is flagged');ok('Healthway, Adum: Booking BK2-' in q(f,"()=>K.T('sms')[0].msg"),'text names the branch')
    o.p.click('[data-act=edit] >> nth=0');ok('Deposit' not in o.p.inner_text('.modal'),'editing a booking no longer asks for a deposit');closeall(o)
    o.go('payments');T=totals(o);ok(adds(T) and T[1][3]==220,'payments: by branch, then total',T);o.go('dashboard');T=totals(o);ok(adds(T) and T[0][0]==11 and T[1][:2]==[1,1],'overview: each branch, then the total',T);o.p.wait_for_timeout(2900);o.p.screenshot(path='hotel.png');f.go('dashboard');ok('All branches' not in f.text(),'staff don’t see totals')
    f.go('rooms');f.p.click('[data-act=room]');btn(f,'Check out');btn(f,'Check out and show invoice');ok(q(f,"()=>balance(K.T('bookings').find(b=>b.ref==='BK2-0001'))")==0,'checked out, settled');closeall(f)
    finish(br,B,P,V,[o,f])
