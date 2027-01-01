# Browser tests for branches in the business apps

The real apps in Chrome against a stand-in backend (`fake.py`) shared by several "devices": two tills at once, offline, two branches, paying, French.
No real database or payment is touched. Needs Python Playwright, Chrome, the app repos cloned in `/home/claude`, and
`npm i @supabase/supabase-js@2` in `/home/claude/t` (run the tests from there).

    python3 test_pharmacy.py    python3 test_diagnostics.py       python3 test_other_apps.py
