"""Génère content/verbes_fr.json : traduction française de chaque forme des verbes (temps × personne).

À relancer après un changement de content/verbes_fr.py (pip install verbecc) :
    python3 scripts/gen_verbes_fr.py
Le fichier produit est versionné : le build n'a pas besoin de verbecc.
"""
import json, logging, os, re, sys

logging.disable(logging.INFO)
ROOT = os.path.join(os.path.dirname(__file__), '..', 'content')
sys.path.insert(0, ROOT)
from verbes_fr import FR  # noqa: E402
from verbecc import CompleteConjugator  # noqa: E402

conj = CompleteConjugator('fr')
cache = {}


def table(inf):
    if inf not in cache:
        cache[inf] = json.loads(conj.conjugate(inf).to_json())['moods']
    return cache[inf]


def pick(rows, pr):
    """Forme d'une personne (masculin), ou None."""
    for r in rows:
        if r.get('pr') in pr and r.get('g', 'm') == 'm':
            return r['c'][0]
    return None


# Personnes portugaises : eu, tu, ele/ela/você, nós, eles/elas/vocês.
PR = [('je', "j'"), ('tu',), ('il',), ('nous',), ('ils',)]
SUBJ_PR = [('que je', "que j'", 'je', "j'"), ('que tu', 'tu'), ("qu'il", 'qu’il', 'il'), ('que nous', 'nous'), ("qu'ils", 'qu’ils', 'ils')]


def with_she(form, p):
    """« il emporte » → « il/elle emporte » (ele / ela / você)."""
    if p == 2:
        form = re.sub(r"^(qu'|si |s'|quand )?il ", lambda m: (m.group(1) or '') + 'il/elle ', form)
    if p == 4:
        form = re.sub(r"^(qu'|si |s'|quand )?ils ", lambda m: (m.group(1) or '') + 'ils/elles ', form)
    return form


def si(form):
    form = 'si ' + form
    return form.replace('si il', "s'il")


def forms_for(fr_inf, comp):
    m = table(fr_inf)
    ind = m['indicatif']
    out = {}
    def row(rows, p, prs=PR):
        f = pick(rows, prs[p])
        return f.replace('’', "'") if f else None
    out['Présent'] = [row(ind['présent'], p) for p in range(5)]
    out['Passé (pretérito perfeito)'] = [row(ind['passé-composé'], p) for p in range(5)]
    out['Imparfait'] = [row(ind['imparfait'], p) for p in range(5)]
    out['Futur'] = [row(ind['futur-simple'], p) for p in range(5)]
    out['Conditionnel'] = [row(m['conditionnel']['présent'], p) for p in range(5)]
    out['Subjonctif présent'] = [row(m['subjonctif']['présent'], p, SUBJ_PR) for p in range(5)]
    # « se eu fizesse » → « si je faisais » ; « quando puderes » → « quand tu pourras ».
    out['Subjonctif imparfait'] = [si(f) if f else None for f in out['Imparfait']]
    out['Subjonctif futur'] = [('quand ' + f) if f else None for f in out['Futur']]
    imp = m['imperatif']['imperatif-présent']
    tu, nous, vous = (pick(imp, (x,)) for x in ('tu', 'nous', 'vous'))
    out['Impératif'] = [None, tu, vous, nous, vous]
    for t, fs in out.items():
        fs = [with_she(f, p) if f else None for p, f in enumerate(fs)]
        if t == 'Impératif':
            fs = [f + ' !' if f else None for f in fs]
        if comp:
            # « partant|partants » : accord au pluriel pour nós et eles.
            c = [comp.split('|')[-1] if p in (3, 4) else comp.split('|')[0] for p in range(5)]
            fs = [(f[:-2] + ' ' + c[p] + ' !' if f.endswith(' !') else f + ' ' + c[p]) if f else None for p, f in enumerate(fs)]
        out[t] = fs
    return out


def main():
    res = {}
    for pt, frs in FR.items():
        merged = None
        for x in frs:
            inf, comp = (x, '') if isinstance(x, str) else x
            f = forms_for(inf, comp)
            if merged is None:
                merged = f
            else:
                for t in merged:
                    merged[t] = [(a + ' / ' + b if a and b and a != b else a or b) for a, b in zip(merged[t], f[t])]
        res[pt] = merged
    with open(os.path.join(ROOT, 'verbes_fr.json'), 'w', encoding='utf-8') as fh:
        json.dump(res, fh, ensure_ascii=False, indent=0, sort_keys=True)
    print(len(res), 'verbes')


main()
