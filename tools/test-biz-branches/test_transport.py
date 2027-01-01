from common_t import *
P=8107;serve('/home/claude/transport',P);dv=lambda br,B,u:Dev(br,B,u,port=P)
V=['dashboard','book','trips','tickets','routes','vehicles','settings','sms']
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome');B=Back('transport',demo=True);B.mem['u-sel'].update(role='Ticket clerk')
    o=dv(br,B,'u-own');ok('All branches' not in o.text(),'one branch: nothing new');o.go('book');ok('other stations' not in o.text(),'no station choice');o.ctx.close()
    adum(B);B.mem['u-sel']['branch_id']=ADUM;o=dv(br,B,'u-own');f=dv(br,B,'u-sel')
    f.go('book');ok('No trips scheduled' in f.text(),'Adum starts with no trips');f.p.click('button:text-is("From other stations")');ok('Main branch' in f.text() and f.p.query_selector('.seat:not(.sold)') is not None,'seats on Main’s trips can be sold here')
    s=q(f,"()=>document.querySelector('.seat:not(.sold)').dataset.id");f.p.click(f'.seat[data-id="{s}"]');f.p.wait_for_timeout(900);fill(f,passenger='Yaw Adum',phone='0240001234');btn(f,'Issue ticket');t=f.p.inner_text('.modal');ok('TK2-0001' in t and 'Main branch' in t,'ticket: Adum’s number, leaves from Main',t);fare=q(f,"()=>K.rows('tickets')[0].fare");closeall(f)
    ok('Healthway, Main branch' in q(f,"()=>K.T('sms')[0].msg"),'the text says which station it leaves from');f.sync();o.sync()
    ok(q(o,"s=>soldTickets(K.T('tickets').find(t=>t.ref==='TK2-0001').tripId).some(x=>x.seat===+s)",s),'the seat is taken at Main too')
    f.go('trips');f.p.click('[data-act=add]');v=q(f,"()=>{const t=K.T('trips').find(x=>x.date===addDays(today(),1)&&x.time==='06:00');return [t.vehicleId,t.date]}");fill(f,routeId='r2',vehicleId=v[0],driver='Kofi',date=v[1],time='06:00');btn(f,'Save');ok('already on a trip' in f.text('#toast-root'),'one vehicle can’t be used by two stations at once')
    fill(f,time='18:00');btn(f,'Save');ok('18:00' in f.text('#cbody') and f.text('#cbody').count('06:00')==0,'Adum’s own trip');ok(quiet(B,[f,o]),'settles down')
    o.go('tickets');T=totals(o);ok(adds(T) and T[1]==[1,fare,0,fare],'takings: where the money was taken, then total',T);o.go('dashboard');T=totals(o);ok(adds(T) and T[1][1]==1 and T[1][2]==fare,'overview: each branch, then the total',T);o.p.wait_for_timeout(2900);o.p.screenshot(path='transport.png');f.go('dashboard');ok('All branches' not in f.text(),'staff don’t see totals')
    f.go('tickets');f.p.click('button:text-is("Refund")');btn(f,'Refund');ok(q(f,"()=>K.rows('tickets')[0].status")=='refunded','refund at the station that sold it')
    finish(br,B,P,V,[o,f])
