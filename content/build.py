#!/usr/bin/env python3
"""Génère les fichiers JSON du catalogue dans public/data/ à partir des sources Python."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from vocab_base import BASE, MES_MOTS
from vocab_base2 import BASE2
from vocab_fauxamis import FAUX
from conjugaisons import F, VERB_ITEM
from dialogues import D
from vocab_proches import NEAR, SYN
from vocab_autres_sens import ALSO

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'data')
os.makedirs(OUT, exist_ok=True)

items = []
rank_of = {}
# Le pack de base s'intercale après les 20 premiers mots : un mot de base tous les deux mots.
ALL = [(e, (i + 1) * 10) for i, e in enumerate(BASE)] + [(e, 205 + j * 20) for j, e in enumerate(BASE2)]
# Faux amis : un toutes les ~6 places à partir du 30e mot, pour ne pas tous les voir d'un coup.
ALL += [(e, 305 + k * 60) for k, e in enumerate(FAUX)]
_ids = {e[0] for e, _ in ALL}
assert not (set(NEAR) | set(SYN) | set(ALSO)) - _ids, (set(NEAR) | set(SYN) | set(ALSO)) - _ids
for (id_, fr, pt, kind, level, themes, ex_pt, ex_fr, cloze, alt, note), r in ALL:
    rank_of[id_] = r
    it = {'id': id_, 'fr': fr, 'pt': pt, 'kind': kind, 'rank': r, 'level': level, 'themes': themes,
          'ex': {'pt': ex_pt, 'fr': ex_fr}}
    if cloze: it['cloze'] = cloze
    alt = list(alt) + [w for w in SYN.get(id_, []) if w not in alt]
    if alt: it['alt'] = alt
    # Réponses « presque » : proches du sens, comptées justes avec un rappel du mot attendu.
    near = [w for w in NEAR.get(id_, []) if w != pt and w not in alt]
    if near: it['near'] = near
    if note: it['note'] = note
    if id_ in ALSO:
        a_fr, a_pt = ALSO[id_]
        it['also'] = {'fr': a_fr, **({'pt': a_pt} if a_pt else {})}
    items.append(it)

slug = {'présent': 'pres', 'passé simple (pretérito perfeito)': 'perf', 'imparfait': 'impf', 'futur proche (ir + infinitif)': 'fut',
        'impératif': 'imp', 'passé composé portugais': 'comp', 'imparfait de politesse': 'pol'}
forms = []
count = {}
seen = set()
for (verb, tense, form, fr, ex_pt, ex_fr, distr, note) in F:
    k = count.get(verb, 0); count[verb] = k + 1
    base = VERB_ITEM[verb]
    fid = f"f.{verb.replace('ô','o')}.{slug[tense]}.{form.lower().replace(' ', '_')}"
    assert fid not in seen, fid; seen.add(fid)
    it = {'id': fid, 'fr': f'{fr} ({verb})', 'pt': form, 'kind': 'forme',
          # Les formes arrivent progressivement après le verbe de base.
          'rank': max(rank_of[base], 200) + 25 + k * 45 + 1,
          'level': 'A1' if tense == 'présent' else ('B1' if tense in ('passé composé portugais',) else 'A2'),
          'themes': ['conjugaison', verb], 'ex': {'pt': ex_pt, 'fr': ex_fr}, 'cloze': form,
          'verb': verb, 'tense': tense, 'requires': [base]}
    if distr: it['distractors'] = distr
    if note: it['note'] = note
    forms.append(it)

# Ordre final d'apprentissage : on mélange les catégories pour ne pas enchaîner des dizaines
# de verbes et de formes conjuguées. Les 20 mots de Baptiste restent en tête ; ensuite, sur
# 10 mots : 3 noms, 2 verbes, 3 mots ou expressions, 1 adjectif et au plus 1 forme conjuguée,
# chaque catégorie gardant son ordre de priorité. Une forme n'arrive qu'après son verbe et
# au moins 40 mots après une autre forme du même verbe.
def _cat(it):
    k = it['kind']
    if k in ('mot', 'expression'): return 'X'
    return {'nom': 'N', 'verbe': 'V', 'adjectif': 'A', 'forme': 'F'}[k]

_all = sorted(items + forms, key=lambda x: x['rank'])
_head = [it for it in _all if MES_MOTS in it['themes'] and it['kind'] != 'forme'][:20]
_head_ids = {it['id'] for it in _head}
_pools = {c: [it for it in _all if it['id'] not in _head_ids and _cat(it) == c] for c in 'NVXAF'}
PATTERN = 'NVXNAXVNXF'
order = list(_head)
placed = {it['id']: i for i, it in enumerate(order)}
last_form_of = {}
recent_of = {c: [] for c in 'NVXAF'}
def _take(c):
    pool = _pools[c]
    # Noms, mots et expressions : on varie les thèmes (pas sept jours de la semaine d'affilée),
    # en ne regardant que les 40 noms (15 mots) suivants de la catégorie pour garder l'ordre de priorité.
    if c in ('N', 'X') and pool:
        recent = {t for it in recent_of[c][-3:] for t in it['themes']}
        win = pool[:40 if c == 'N' else 15]
        best = next((it for it in win if not set(it['themes']) & recent), pool[0])
        pool.remove(best); pool.insert(0, best)
    for j, it in enumerate(pool):
        if c == 'F':
            if it['requires'][0] not in placed: continue
            if len(order) - last_form_of.get(it['verb'], -10**9) < 40: continue
            last_form_of[it['verb']] = len(order)
        placed[it['id']] = len(order)
        recent_of[c].append(it)
        order.append(pool.pop(j))
        return True
    return False
while any(_pools.values()):
    progressed = False
    for c in PATTERN:
        progressed |= _take(c)
    if not progressed:
        # Il ne reste que des formes trop proches de la précédente du même verbe : on les place.
        for c in 'NVXAF':
            if _pools[c]:
                it = _pools[c].pop(0); placed[it['id']] = len(order); order.append(it)
for i, it in enumerate(order):
    it['rank'] = (i + 1) * 10

dialogues = [dict(d, order=i + 1) for i, d in enumerate(D)]

def dump(name, obj):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)

dump('vocabulaire.json', {'items': items})
dump('conjugaisons.json', {'items': forms})
dump('dialogues.json', {'dialogues': dialogues})
gloss = {}
with open(os.path.join(os.path.dirname(__file__), 'glossaire.txt'), encoding='utf-8') as f:
    for line in f:
        line = line.strip()
        if line and not line.startswith('#'):
            k, v = line.split('|', 1)
            gloss[k.strip().lower()] = v.strip()
dump('glossaire.json', gloss)
from verbes import build as build_verbs, TENSES, PERSONS, BRIDGES, FAMILY_INFO, PRACTICE_TENSES, SAY_PRONOUNS
from controle_unimorph import check as check_unimorph
verbs = build_verbs([i for i in items if i['kind'] == 'verbe'])
checked, errors = check_unimorph(verbs)
assert not errors, 'Désaccords avec UniMorph à expliquer :\n' + '\n'.join(errors)
# Formes des exercices (distracteurs) : présent, passé et imparfait, tirés des tables.
for f in forms:
    allf = {x for fs in verbs[f['verb']]['tenses'].values() for x in fs}
    w = f['pt'].lower()
    assert w in allf or ' ' in w or '-' in w, (f['verb'], f['pt'])
from phrases_verbes import build as build_phrases, LEVELS, STRUCTURES
phrase_texts = build_phrases(verbs)
# Traduction française de chaque forme (« levei » → « j'ai emporté / j'ai emmené »), pour le mot touché.
with open(os.path.join(os.path.dirname(__file__), 'verbes_fr.json'), encoding='utf-8') as fh:
    verbs_fr = json.load(fh)
for inf, v in verbs.items():
    assert inf in verbs_fr, f'Sens français manquant pour {inf} : ajouter dans content/verbes_fr.py puis lancer scripts/gen_verbes_fr.py'
    v['frForms'] = verbs_fr[inf]
paradigms = {v: sorted({x for t in ('Présent', 'Passé (pretérito perfeito)', 'Imparfait') for x in verbs[v]['tenses'][t]}) for v in VERB_ITEM}
dump('paradigmes.json', paradigms)
from unites_verbes import UNITS, TRAPS, check as check_units, check_traps
unit_texts = check_units(verbs, lambda inf: [tuple(x) for x in verbs[inf].get('irr', [])])
check_traps(verbs)
dump('verbes.json', {'units': UNITS, 'traps': TRAPS, 'tenses': TENSES, 'persons': PERSONS, 'bridges': BRIDGES, 'families': FAMILY_INFO,
                     'practice': PRACTICE_TENSES, 'sayPronouns': SAY_PRONOUNS,
                     'levels': LEVELS, 'structures': STRUCTURES, 'verbs': verbs})
# Histoires du jour de Sardi : chaque mot relié au mot du catalogue qu'il utilise.
from histoires_build import build as build_stories
stories, story_texts, story_missing, _ = build_stories(items + forms, verbs, gloss)
assert not story_missing, 'Mots nouveaux des histoires sans traduction (ajouter dans glossaire.txt) : ' + ', '.join(sorted({t for _, t in story_missing}))
dump('histoires.json', {'stories': stories})
# Index des formes → mots du catalogue, pour mesurer la couverture d'un texte dans l'app (histoires
# générées par Sardi, extrait collé dans « Écoute dehors ») avec les mêmes règles que les histoires.
from histoires_build import index as story_index, FREE as STORY_FREE, TRANSPARENT as STORY_TRANSPARENT, ALIAS as STORY_ALIAS
_single, _multi = story_index(items + forms, verbs)
dump('lemmes.json', {'single': _single, 'multi': _multi, 'free': sorted(STORY_FREE), 'transparent': sorted(STORY_TRANSPARENT), 'alias': STORY_ALIAS})
dump('packs.json', {'packs': ['vocabulaire.json', 'conjugaisons.json'], 'dialogues': ['dialogues.json'], 'paradigms': 'paradigmes.json', 'glossary': 'glossaire.json', 'verbs': 'verbes.json', 'stories': 'histoires.json'})

# Oreille portugaise : ce qu'on entend vraiment (voyelles avalées, « ch »…). Données embarquées
# dans l'app (src/data/oreille.json) ; chaque mot doit apparaître dans une phrase d'exemple.
import re as _re
from oreille import EAR, RULES, PAIRS, DECOYS
_sents = [it['ex']['pt'] for it in items + forms]
for w, heard, rule in EAR:
    assert rule in RULES, (w, rule)
    pat = _re.compile(r'(?<![\wÀ-ÿ-])' + _re.escape(w) + r'(?![\wÀ-ÿ-])', _re.I)
    assert any(pat.search(x) for x in _sents), f'Oreille : « {w} » ne figure dans aucune phrase d’exemple'
assert len({w for w, _, _ in EAR}) == len(EAR), 'Oreille : mot en double'
assert set(DECOYS) == {w for w, _, _ in EAR}, set(DECOYS) ^ {w for w, _, _ in EAR}
for w, ds in DECOYS.items():
    assert len(ds) >= 3 and len(set(ds)) == len(ds) and w not in ds, ('Oreille : pièges', w, ds)
with open(os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'oreille.json'), 'w', encoding='utf-8') as f:
    json.dump(
        {
            'rules': RULES,
            'words': [{'pt': w, 'heard': h, 'rule': r, 'decoys': DECOYS[w]} for w, h, r in EAR],
            'pairs': [[{'pt': w, 'heard': h, 'fr': fr} for w, h, fr in pair] for pair in PAIRS],
        },
        f,
        ensure_ascii=False,
        indent=1,
    )

# Liste de tous les textes à vocaliser (pour la génération audio).
texts = set()
for it in items + forms:
    texts.add(it['pt'])
    texts.add(it['ex']['pt'])
for d in dialogues:
    for t in d['turns']:
        texts.add(t['npc']['pt'])
        for o in t['options']:
            texts.add(o['pt'])
# Section Verbes : « pronom + forme » des temps travaillés à l'oral (nós fizemos).
for v in verbs.values():
    for t in PRACTICE_TENSES:
        for p, form in enumerate(v['tenses'][t]):
            texts.add(f'{SAY_PRONOUNS[p]} {form}')
texts.update(phrase_texts)
texts.update(unit_texts)
texts.update(story_texts)
texts.update(w for w, _, _ in EAR)
texts.update(w for pair in PAIRS for w, _, _ in pair)
with open(os.path.join(os.path.dirname(__file__), 'tts_texts.json'), 'w', encoding='utf-8') as f:
    json.dump(sorted(texts), f, ensure_ascii=False, indent=0)
print(f'{len(verbs)} verbes ({checked} formes vérifiées avec UniMorph), {len(items)} mots/expressions, {len(forms)} formes, {len(dialogues)} conversations, {len(stories)} histoires, {len(texts)} textes audio')
