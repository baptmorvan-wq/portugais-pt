#!/usr/bin/env python3
"""Génère les fichiers JSON du catalogue dans public/data/ à partir des sources Python."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from vocab_base import BASE
from vocab_base2 import BASE2
from vocab_fauxamis import FAUX
from conjugaisons import F, VERB_ITEM
from dialogues import D

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'data')
os.makedirs(OUT, exist_ok=True)

items = []
rank_of = {}
# Le pack de base s'intercale après les 20 premiers mots : un mot de base tous les deux mots.
ALL = [(e, (i + 1) * 10) for i, e in enumerate(BASE)] + [(e, 205 + j * 20) for j, e in enumerate(BASE2)]
# Faux amis : un toutes les ~6 places à partir du 30e mot, pour ne pas tous les voir d'un coup.
ALL += [(e, 305 + k * 60) for k, e in enumerate(FAUX)]
for (id_, fr, pt, kind, level, themes, ex_pt, ex_fr, cloze, alt, note), r in ALL:
    rank_of[id_] = r
    it = {'id': id_, 'fr': fr, 'pt': pt, 'kind': kind, 'rank': r, 'level': level, 'themes': themes,
          'ex': {'pt': ex_pt, 'fr': ex_fr}}
    if cloze: it['cloze'] = cloze
    if alt: it['alt'] = alt
    if note: it['note'] = note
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
paradigms = {v: sorted({x for t in ('Présent', 'Passé (pretérito perfeito)', 'Imparfait') for x in verbs[v]['tenses'][t]}) for v in VERB_ITEM}
dump('paradigmes.json', paradigms)
dump('verbes.json', {'tenses': TENSES, 'persons': PERSONS, 'bridges': BRIDGES, 'families': FAMILY_INFO,
                     'practice': PRACTICE_TENSES, 'sayPronouns': SAY_PRONOUNS,
                     'levels': LEVELS, 'structures': STRUCTURES, 'verbs': verbs})
dump('packs.json', {'packs': ['vocabulaire.json', 'conjugaisons.json'], 'dialogues': ['dialogues.json'], 'paradigms': 'paradigmes.json', 'glossary': 'glossaire.json', 'verbs': 'verbes.json'})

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
with open(os.path.join(os.path.dirname(__file__), 'tts_texts.json'), 'w', encoding='utf-8') as f:
    json.dump(sorted(texts), f, ensure_ascii=False, indent=0)
print(f'{len(verbs)} verbes ({checked} formes vérifiées avec UniMorph), {len(items)} mots/expressions, {len(forms)} formes, {len(dialogues)} conversations, {len(texts)} textes audio')
