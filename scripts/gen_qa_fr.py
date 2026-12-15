"""Génère content/qa_fr.json : la traduction française de chaque question-réponse de « Réponds »
(« Ontem fizeste o jantar? » → « Hier, tu as fait le dîner ? »), pour le bouton à garder appuyé.

À relancer après un changement des phrases (content/phrases_verbes.py) :
    pip install verbecc && QA_FR_SKIP=1 python3 content/build.py && python3 scripts/gen_qa_fr.py && python3 content/build.py
Le fichier produit est versionné : le build n'a pas besoin de verbecc.

Balises communes au portugais et au français (mêmes couleurs) : [[repère de temps]] et **verbe**.
Les cas que la règle générale traduirait mal sont écrits à la main dans MANUAL.
"""
import json, logging, os, re, sys

logging.disable(logging.CRITICAL)
ROOT = os.path.join(os.path.dirname(__file__), '..')
from verbecc import CompleteConjugator  # noqa: E402

conj = CompleteConjugator('fr')
cache = {}
P, PS, I = 'Présent', 'Passé (pretérito perfeito)', 'Imparfait'
FP, EC = 'Futur proche (ir + infinitif)', 'En cours (estar a + infinitif)'
PR = {0: 'je', 1: 'tu', 3: 'nous', 4: 'vous'}
REFL = {0: 'me', 1: 'te', 3: 'nous', 4: 'vous'}
POSS = {0: ('mon', 'ma', 'mes'), 1: ('ton', 'ta', 'tes'), 3: ('notre', 'notre', 'nos'), 4: ('votre', 'votre', 'vos')}
VOWEL = re.compile(r"^[aeiouyhéèêâàîôû]", re.I)
# Le pronom « h » aspiré n'élide pas (aucun cas ici).


def table(inf):
    if inf not in cache:
        cache[inf] = json.loads(conj.conjugate(inf).to_json())['moods']
    return cache[inf]


def pick(rows, p):
    for r in rows:
        if r.get('pr') == PR[p] or (p == 0 and r.get('pr') == "j'"):
            if r.get('g', 'm') == 'm':
                return r['c'][0].replace('’', "'")
    raise KeyError(p)


def elide(word, nxt):
    """me/te/se/de + voyelle → m'/t'/s'/d'."""
    if word in ('me', 'te', 'se', 'de', 'je') and VOWEL.match(nxt):
        return word[0] + "'"
    return word + ' '


def split_gloss(gloss):
    g = gloss.replace('’', "'").replace(' (poliment)', '')
    refl = False
    if g.startswith('se '):
        refl, g = True, g[3:]
    elif g.startswith("s'"):
        refl, g = True, g[2:]
    verb, _, rest = g.partition(' ')
    return refl, verb, rest


def adjust(rest, p):
    """Possessifs et accords selon la personne (son nom → ton nom ; fatigué → fatigués)."""
    # Seul « son déjeuner » est le sien (o almoço) ; « son nom » est celui d'une autre (o nome dela).
    rest = rest.replace('son déjeuner', POSS[p][0] + ' déjeuner')
    if p in (3, 4):
        rest = re.sub(r"\b(fatigué|ponctuel)\b", lambda x: x.group(1) + 's', rest)
    return rest


# Sens plus naturel en français pour un temps donné.
GLOSS_T = {('aller à pied', EC): 'marcher', ('être à la maison', PS): None}
# Verbes à « être » qui prennent « avoir » avec un complément d'objet (« vous avez monté les escaliers »).
AVOIR_TRANS = {'passer': 'passé', 'monter': 'monté', 'descendre': 'descendu'}


def conjugate(gloss, t, p):
    """Le verbe conjugué avec son sujet (« tu as fait »), puis le reste de la phrase."""
    if (gloss, t) in GLOSS_T:
        alt = GLOSS_T[(gloss, t)]
        if alt is None:
            # « estiveram em casa ontem à noite » : « vous étiez à la maison hier soir ».
            t = I
        else:
            gloss = alt
    refl, verb, rest = split_gloss(gloss)
    adv = ''
    if verb == 'bien':  # « bien dormir » : l'adverbe se place après le verbe conjugué ou l'auxiliaire.
        adv = verb
        verb, _, rest = rest.partition(' ')
    inf = ('se ' if refl and not VOWEL.match(verb) else "s'" if refl else '') + verb
    if t in (FP, EC):
        aux = pick(table('aller' if t == FP else 'être')['indicatif']['présent'], p)
        inf_p = (elide(REFL[p], verb) if refl else '') + verb
        if t == FP:
            v = f'{aux} {inf_p}'
        else:
            v = f"{aux} en train {elide('de', inf_p)}{inf_p}"
    else:
        tense = {P: 'présent', PS: 'passé-composé', I: 'imparfait'}[t]
        v = pick(table(inf)['indicatif'][tense], p)
        if t == PS and verb in AVOIR_TRANS and re.match(r"(le|la|les|l'|un|une|des) ", rest):
            v = pick(table('avoir')['indicatif']['présent'], p) + ' ' + AVOIR_TRANS[verb]
    if adv:
        w = v.split(' ')
        if t in (FP, EC):
            w.insert(len(w) - 1, adv)
        else:
            # Sujet, (pronom réfléchi), verbe ou auxiliaire, puis l'adverbe.
            w.insert(3 if refl else 2, adv)
        v = ' '.join(w)
    return v, adjust(rest, p)


def sentence(marker, v, rest, end):
    rest = f' {rest}' if rest else ''
    return f'[[{marker}]], **{v}**{rest}{end}'


# Phrases que la règle générale rendrait mal : écrites à la main.
MANUAL = {
    # « querias um café, se faz favor » : imparfait de politesse = conditionnel en français.
    ('querer', I): lambda m, q, a: (f'[[{m}]], **{q} voudrais** un café, s’il vous plaît ?' if q == 'tu' else f'[[{m}]], **vous voudriez** un café, s’il vous plaît ?',
                                     f'Oui, [[{m.lower()}]], **{a}** un café, s’il vous plaît.'),
    ('gostar', I): lambda m, q, a: (f'[[{m}]], **{"tu aimerais" if q == "tu" else "vous aimeriez"}** réserver une table ?',
                                     f'Oui, [[{m.lower()}]], **{"j’aimerais" if a == "je" else "nous aimerions"}** réserver une table.'),
}
MANUAL_A = {('querer', I): {'je': 'je voudrais', 'nous': 'nous voudrions'}}


def lower_marker(m):
    # Les noms propres ne sont pas en tête des repères : on peut tout mettre en minuscule.
    return m[0].lower() + m[1:]


def main():
    data = json.load(open(os.path.join(ROOT, 'public', 'data', 'verbes.json'), encoding='utf-8'))
    out = {}
    for inf, v in data['verbs'].items():
        groups = [(t, rows) for t, rows in v.get('phrases', {}).items()]
        groups += [(t, rows) for t, lst in v.get('more', {}).items() for rows in lst]
        for t, rows in groups:
            for p, r in enumerate(rows):
                if not r or not r.get('q'):
                    continue
                ask = 1 if p == 0 else 4
                # La question et la réponse reprennent le repère de la phrase de « tu » / « vocês ».
                marker = rows[ask]['cue'].rsplit(', ', 1)[0]
                if (inf, t) in MANUAL and (inf != 'gostar' or 'réserver' in r['gloss']):
                    a_subj = 'je' if p == 0 else 'nous'
                    q_subj = 'tu' if p == 0 else 'vous'
                    a_form = MANUAL_A.get((inf, t), {}).get(a_subj, a_subj)
                    q, a = MANUAL[(inf, t)](marker, q_subj, a_form)
                    q, a = q.replace('’', "'"), a.replace('’', "'")
                else:
                    qv, qrest = conjugate(r['gloss'], t, ask)
                    av, arest = conjugate(r['gloss'], t, p)
                    q = sentence(marker, qv, qrest, ' ?')
                    a = 'Oui, ' + sentence(lower_marker(marker), av, arest, '.')
                out[r['q']] = {'q': q.replace("'", '’'), 'a': a.replace("'", '’')}
    with open(os.path.join(ROOT, 'content', 'qa_fr.json'), 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=0, sort_keys=True)
    print(len(out), 'questions traduites')


main()
