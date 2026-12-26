import json, glob, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
ids = {}
for line in open(os.path.join(HERE, 'all.tsv'), encoding='utf-8'):
    i, k = line.rstrip('\n').split('\t', 1); ids[i] = k
tr = {}
for f in sorted(glob.glob(os.path.join(HERE, 'tr', '*.tsv'))):
    for line in open(f, encoding='utf-8'):
        line = line.rstrip('\n')
        if not line: continue
        i, v = line.split('\t', 1)
        assert i in ids, (f, i)
        tr[ids[i]] = v
EXTRA = {
  "Language": "Langue",
  "English · Français": "English · Français",
  "The app is shown in this language on this device. Businesses in Togo, Côte d’Ivoire and Cameroon read it in French by default.": "L’application s’affiche dans cette langue sur cet appareil. Les entreprises du Togo, de Côte d’Ivoire et du Cameroun la lisent en français par défaut.",
}
import re, html as _html
def build(out, sources, extra=None, files=()):
    keys = []
    for s in sources: keys += list(json.load(open(s, encoding='utf-8')).keys())
    d = {}
    for k in keys:
        if k in tr and (tr[k] != k or '{' in k): d[k] = tr[k]
    # plus every translation whose English text appears in the app's own source files
    src = ''
    for f in files: src += open(f, encoding='utf-8').read()
    if src:
        src = _html.unescape(src).replace("\\'", "'")
        for k, v in tr.items():
            if k in d or (v == k and '{' not in k): continue
            chunks = [c for c in re.split(r'\{\d+\}', k) if len(c.strip()) >= 3]
            if chunks and all(c.strip() in src for c in chunks): d[k] = v
    # the engine adds a trailing colon itself (" :"), so a translation must not carry one its key lacks
    for k in list(d):
        if d[k].rstrip().endswith(':') and not k.rstrip().endswith(':'): d[k] = d[k].rstrip().rstrip(':').rstrip()
    d.update(EXTRA); d.update(extra or {})
    body = ",\n".join(json.dumps(k, ensure_ascii=False) + ": " + json.dumps(v, ensure_ascii=False) for k, v in sorted(d.items()))
    open(out, 'w', encoding='utf-8').write("/* French for this app (Phase 5): English text as it appears on screen -> French. {0}, {1}... stand for\n   numbers or names. Used by nt-i18n.js. To translate a new sentence, add it here. */\nwindow.NT_FR = {\n" + body + "\n};\n")
    print(out, len(d))
if __name__ == '__main__':
    print('translations', len(tr))
def extra(f):
    d = {}
    try:
        for line in open(f, encoding='utf-8'):
            line = line.rstrip('\n')
            if line: k, v = line.split('\t', 1); d[k] = v
    except FileNotFoundError: pass
    return d
