"""Lisab lehtedel CSS- ja JS-failide linkidele sisu järgi versiooni (nt stiil.css?v=1a2b3c4d).

Brauser hoiab faile meeles kuni 10 minutit. Ilma versioonita võib uus leht avaneda vana kujundusega;
versiooniga on muudetud failil uus aadress ja brauser küsib selle kohe uuesti.

Käivita pärast iga CSS- või JS-faili muutmist:  python3 tools/versioonid.py
Ainult kontroll (väljub veaga, kui mõni versioon on vana):  python3 tools/versioonid.py --kontrolli
"""
import hashlib, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CHECK = '--kontrolli' in sys.argv
stale = []

for page in ('index.html', 'toimeta/index.html'):
    path = os.path.join(ROOT, page)
    with open(path, encoding='utf-8') as f:
        html = f.read()

    def versioned(m):
        with open(os.path.join(os.path.dirname(path), m[2]), 'rb') as f:
            return f'{m[1]}{m[2]}?v={hashlib.sha1(f.read()).hexdigest()[:8]}"'

    new = re.sub(r'((?:href|src)=")(?!https?:)([^"?]+\.(?:css|js))(?:\?v=[0-9a-f]*)?"', versioned, html)
    if new != html:
        stale.append(page)
        if not CHECK:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(new)

print(('Vananenud versioonid: ' if CHECK else 'Uuendatud: ') + ', '.join(stale) if stale else 'Kõik versioonid on õiged.')
sys.exit(1 if CHECK and stale else 0)
