# French for the apps (Phase 5, Session B)

School, Gold, HRMS, the Team Portal and Resources are written in English and translated on screen by
`nt-i18n.js` (copied into each app; `js/nt-i18n-app.js` here for the Team Portal). Each app has its own
dictionary, `nt-i18n-fr.js` (`js/portal-fr.js` here): English text as it appears on screen → French,
with `{0}`, `{1}` for numbers or names.

**To translate a new sentence:** add it to that app's dictionary file directly, or to `extra/<app>.tsv`
here (English, a tab, French) and rebuild.

How the dictionaries were made:
1. `node extract2.js strings-<app>.json <app files…>` reads the HTML and JavaScript (joined strings become
   one sentence with `{0}` where values go).
2. `all.tsv` numbers every English string once; `tr/*.tsv` hold the French by number (`id<TAB>French`).
3. `python3 -c "import build; build.build(OUT, ['strings-<app>.json'], build.extra('extra/<app>.tsv'), [<app files>])"`
   writes the app's dictionary: its own strings, plus every translation whose English appears in its files,
   plus the extras.

Language: the business's country (TG, CI, CM → French), unless the person picks English · Français
(sign-in screen or Settings), saved on the device as `nt_lang`.
