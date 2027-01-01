from fake import *
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    for i,a in enumerate('accounts hotel church clinic gym transport diagnostics'.split()):
        serve('/home/claude/'+a,8110+i); B=Back(a,branches=2,demo=True); o=Dev(br,B,'u-own',port=8110+i); n=len(B.rec)
        ids=o.p.evaluate("()=>[...document.querySelectorAll('[data-nav]')].map(b=>b.dataset.nav)"); bad=[]
        for v in ids:
            o.go(v);o.p.wait_for_timeout(150)
            if 'Something went wrong' in o.text(): bad.append(v)
        o.go('settings');o.p.wait_for_timeout(500);t=o.text()
        o.p.evaluate("()=>K.log('hello')");o.p.wait_for_timeout(700)
        tagged=[r for r in B.rec.values() if 'branch_id' in r['data']]
        users='Selorm' in t; B2=Dev(br,B,'u-sel',port=8110+i)
        print('ok  ' if not(bad or o.errs or B2.errs or tagged or not users or not n or 'Branch' in t or o.p.query_selector('#ntbranch')) else 'FAIL',a,'rows',n,'screens',len(ids),bad,o.errs[:2],B2.errs[:2],len(tagged),users)
