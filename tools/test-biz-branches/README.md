# Browser tests for branches in the business apps

The real apps in Chrome against a stand-in backend (`fake.py`) shared by several "devices": two people at once, offline, two branches, paying, French, phone width.
No real database or payment is touched. Needs Python Playwright, Chrome, the app repos cloned in `/home/claude`, and
`npm i @supabase/supabase-js@2` in `/home/claude/t`. Run from there, one file per app: `python3 test_hotel.py`. After a change to `cloud.js`, run them all.
