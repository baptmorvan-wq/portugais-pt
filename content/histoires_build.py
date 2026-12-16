#!/usr/bin/env python3
"""Histoires du jour : relie chaque mot des histoires au mot du catalogue qu'il utilise.

Pour chaque mot d'une phrase, on garde :
- les identifiants des mots du catalogue (verbe conjugué → son verbe, « cansada » → cansado,
  expression de plusieurs mots → l'expression) : le mot compte comme connu si l'un d'eux l'est ;
- 0 pour un petit mot de grammaire (articles, prépositions, pronoms) ou un prénom : toujours compris ;
- 1 pour un mot hors du catalogue : « mot nouveau », traduit au toucher, au plus quelques-uns par histoire.

Lancer directement pour voir, histoire par histoire, les mots nouveaux et le nombre de mots du
catalogue à connaître : python3 content/histoires_build.py
"""
import json, os, re, sys, unicodedata
sys.path.insert(0, os.path.dirname(__file__))
from histoires import H
from verbes import base_inf

# Mots de grammaire : compris d'emblée (ou appris avec n'importe quel mot), jamais comptés comme inconnus.
FREE = set('''
o a os as um uma uns umas de do da dos das dum duma em no na nos nas num numa ao à aos às pelo pela pelos pelas por para
e ou que se eu tu ele ela nós vós vocês eles elas você me te lhe lhes vos mim ti si comigo contigo connosco
meu minha meus minhas teu tua teus tuas seu sua seus suas dele dela deles delas nosso nossa nossos nossas vosso vossa vossas
este esta estes estas esse essa esses essas aquele aquela isto isso aquilo com lo la los las no-la
é tão tanto tanta tantas tantos cada lá cá aqui ali até antes só
sim não já ainda mas quando como onde porque então quem qual também muito muita muitos muitas mais menos bem mal
hoje agora depois ontem amanhã sempre nunca nada tudo todo toda todos todas há havia outro outra outros outras
zero duas onze treze catorze dezasseis dezassete dezoito dezanove quarenta cinquenta novecentos meia
'''.split())
# Mots transparents pour un francophone : compris sans les avoir appris (ils restent traduits au toucher).
TRANSPARENT = set('''
café euros euro internet pizza pizzas chocolate turista futebol minuto minutos música parque restaurante omelete surpresa
perfeito centro elevador cinema filme metro matemática fotografias supermercado lista aeroporto enorme horrível nervosa
francês inglês português professora paciência finalmente tomates família comercial telefone
'''.split())
# Prénoms et noms propres des histoires.
NAMES = {'inês', 'tiago', 'rui', 'miguel', 'paul', 'bóbi', 'lisboa', 'porto', 'sintra', 'algarve', 'paris', 'peniche',
         'benfica', 'sporting', 'alfama', 'jorge', 'castelo', 'são', 'santo', 'antónio', 'joão', 'santos'}
# Petits nombres et mots que le catalogue connaît sous une autre forme.
ALIAS = {'boa': 'a.bom', 'boas': 'a.bom', 'bons': 'a.bom', 'meses': 'b.mes', 'custa': 'e.quantocusta', 'custam': 'e.quantocusta',
         'quanto': 'e.quantocusta', 'lado': 'b.aolado', 'saudades': 'e.tenhosaudades', 'obrigada': 'e.obrigado',
         'correu': 'e.comocorreu', 'corre': 'e.comocorreu', 'desculpe': 'b.desculpe'}
WORD = re.compile(r"[\wÀ-ÿ]+(?:-[\wÀ-ÿ]+)*")


def norm(s):
    return unicodedata.normalize('NFC', s.lower())


def strip_article(pt):
    return re.sub(r'^(o|a|os|as|um|uma) ', '', pt)


def inflections(w, kind):
    out = {w}
    if kind == 'adjectif' or kind == 'nom':
        if w.endswith('o'): out |= {w[:-1] + 'a', w + 's', w[:-1] + 'as'}
        elif w.endswith(('a', 'e')): out.add(w + 's')
        elif w.endswith('l'): out.add(w[:-1] + 'is')
        elif w.endswith('m'): out.add(w[:-1] + 'ns')
        elif w.endswith(('r', 'z', 's')): out.add(w + 'es')
        else: out.add(w + 's')
    return out


def index(items, verbs):
    """Formes simples (un mot) et expressions (plusieurs mots) → identifiants du catalogue."""
    single, multi = {}, {}
    def add(form, id_):
        single.setdefault(norm(form), [])
        if id_ not in single[norm(form)]: single[norm(form)].append(id_)
    inf_items = {}
    for it in sorted(items, key=lambda x: x['rank']):
        pt = norm(strip_article(it['pt'])).rstrip('?!.')
        if it['kind'] == 'verbe':
            inf_items.setdefault(base_inf(it['pt']), []).append(it['id'])
        if it['kind'] == 'forme':
            add(it['pt'], it['id'])
            continue
        words = WORD.findall(pt)
        if len(words) == 1 and it['kind'] != 'verbe':
            for f in inflections(words[0], it['kind']): add(f, it['id'])
        elif len(words) > 1 and it['kind'] != 'verbe' and not all(w in FREE for w in words):
            multi[' '.join(words)] = it['id']
    for inf, ids in inf_items.items():
        v = verbs.get(inf)
        forms = {inf}
        if v:
            for fs in v['tenses'].values():
                for f in fs:
                    forms.update(f.split())
            if v.get('participle'): forms |= inflections(v['participle'], 'adjectif')
        for f in forms:
            for id_ in ids: add(f, id_)
    return single, multi


def annotate(sentence, single, multi, ids=frozenset()):
    """[[mot, réf], …] avec réf = [ids] | 0 (grammaire, prénom) | 1 (mot nouveau)."""
    toks = [(m.group(0), m.start()) for m in WORD.finditer(sentence)]
    low = [norm(t) for t, _ in toks]
    refs = [None] * len(toks)
    # Expressions de plusieurs mots d'abord (les plus longues).
    for expr, id_ in sorted(multi.items(), key=lambda kv: -len(kv[0].split())):
        ew = expr.split()
        for i in range(len(low) - len(ew) + 1):
            if low[i:i + len(ew)] == ew and all(r is None for r in refs[i:i + len(ew)]):
                for j in range(i, i + len(ew)): refs[j] = [id_]
    for i, w in enumerate(low):
        if refs[i] is not None: continue
        if w in FREE or w in NAMES or w.isdigit(): refs[i] = 0; continue
        if w in single: refs[i] = single[w]; continue
        if w in ALIAS and ALIAS[w] in ids: refs[i] = [ALIAS[w]]; continue
        if w in TRANSPARENT: refs[i] = 0; continue
        if '-' in w:
            head, *rest = w.split('-')
            if head in single and all(p in FREE for p in rest): refs[i] = single[head]; continue
            if head in FREE and all(p in single or p in FREE for p in rest): refs[i] = next((single[p] for p in rest if p in single), 0); continue
        refs[i] = 1
    return [[t, r] for (t, _), r in zip(toks, refs)]


def build(items, verbs, gloss):
    single, multi = index(items, verbs)
    out, texts, missing = [], set(), []
    rank = {it['id']: it['rank'] for it in items}
    assert not set(ALIAS.values()) - rank.keys(), set(ALIAS.values()) - rank.keys()
    for n, (id_, title, title_fr, sents) in enumerate(H):
        story = {'id': id_, 'order': n + 1, 'title': title, 'titleFr': title_fr, 'sentences': []}
        for pt, fr in sents:
            toks = annotate(pt, single, multi, rank.keys())
            story['sentences'].append({'pt': pt, 'fr': fr, 'w': toks})
            texts.add(pt)
            for t, r in toks:
                if r == 1 and norm(t) not in gloss: missing.append((id_, t))
        texts.add(title)
        out.append(story)
    return out, texts, missing, rank


def report(stories, rank):
    for s in stories:
        toks = [r for se in s['sentences'] for _, r in se['w']]
        new = sorted({t for se in s['sentences'] for t, r in se['w'] if r == 1})
        ranks = [min(rank[i] for i in r) if isinstance(r, list) else (0 if r == 0 else 10**9) for r in toks]
        # Nombre de mots du catalogue à connaître (les premiers) pour comprendre 90 % / 95 % des mots.
        def need(p):
            srt = sorted(ranks)
            k = srt[max(0, int(len(srt) * p + 0.999) - 1)]
            return '—' if k >= 10**9 else k // 10
        late = sorted({t for se in s['sentences'] for t, r in se['w'] if isinstance(r, list) and min(rank[i] for i in r) > 2500}, key=str.lower)
        print(f"{s['id']} {len(toks):3d} mots · 90 %: {need(.9)} · 95 %: {need(.95)} · nouveaux: {', '.join(new)} · après 250: {', '.join(late)}")


if __name__ == '__main__':
    D = os.path.join(os.path.dirname(__file__), '..', 'public', 'data')
    items = json.load(open(os.path.join(D, 'vocabulaire.json')))['items'] + json.load(open(os.path.join(D, 'conjugaisons.json')))['items']
    verbs = json.load(open(os.path.join(D, 'verbes.json')))['verbs']
    gloss = json.load(open(os.path.join(D, 'glossaire.json')))
    stories, texts, missing, rank = build(items, verbs, gloss)
    report(stories, rank)
    print('Sans traduction :', sorted({t for _, t in missing}))
