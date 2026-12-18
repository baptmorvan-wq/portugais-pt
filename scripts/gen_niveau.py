#!/usr/bin/env python3
"""Données du repère « Mon niveau » → public/data/niveau.json.

- Fréquences : FrequencyWords (sous-titres OpenSubtitles 2018, liste « pt », surtout pt-PT ;
  CC BY-SA 4.0, https://github.com/hermitdave/FrequencyWords). Formes regroupées en lemmes :
  verbes via UniMorph « por » (CC BY-SA 3.0), pluriels par règles simples.
- couverture : part des mots d'une conversation (sous-titres) portée par chaque mot du catalogue
  (formes de public/data/lemmes.json) et par les mots-outils (« free »), pour dire « tu comprends
  environ N mots sur 10 ».
- test éclair : vivier de vrais mots par tranche de fréquence (lemmes 1-5000, comme X_Lex de
  Milton & Alexiou 2009 qui donne les repères A1-B2) + faux mots, pour le test oui/non.

Lancer après `npm run contenu` (il lit lemmes.json) : python3 scripts/gen_niveau.py
"""
import collections
import json
import os
import re
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, '.cache-niveau')
SRC = {
    'pt.txt': 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/pt/pt_50k.txt',
    'pt_br.txt': 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/pt_br/pt_br_50k.txt',
    'por.tsv': 'https://raw.githubusercontent.com/unimorph/por/master/por',
}


def fetch(name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        urllib.request.urlretrieve(SRC[name], path)
    return open(path, encoding='utf-8')


pt = [(w, int(c)) for w, c in (l.split() for l in fetch('pt.txt'))]
ptd = dict(pt)
TOTAL = sum(ptd.values())

verb = {}
for line in fetch('por.tsv'):
    p = line.rstrip('\n').split('\t')
    if len(p) >= 2 and p[0] and ' ' not in p[1]:
        verb.setdefault(p[1].lower(), set()).add(p[0].lower())

# Formes courantes qui sont d'abord autre chose qu'un verbe (para ≠ parar, casa ≠ casar…).
KEEP = set('''sua suas tua tuas nossa nossas toda todas essa essas dela sinto para casa nada coisa pela pelo como
sobre caso cara conta volta forma falta ajuda pena porta lado fim calma obrigado obrigada certo claro morte vida
sorte mesmo fora tanto tipo senhora jantar olá sério espera pronto ideia hora meio resto cena vista parte ordem
prova luta venda compra chamada saída entrada escola dúvida mão dia mas mais depois nós vós pois menos antes três
após atrás através lápis país vez'''.split())


def lemma(w):
    if w in KEEP:
        return w
    if w in verb:
        return max(verb[w], key=lambda v: ptd.get(v, 0))
    for a, b in (('ões', 'ão'), ('ães', 'ão'), ('ais', 'al'), ('éis', 'el'), ('eis', 'el'), ('óis', 'ol'), ('ns', 'm'),
                 ('res', 'r'), ('zes', 'z'), ('ses', 's'), ('s', '')):
        if w.endswith(a) and len(w) > len(a) + 1 and (w[: -len(a)] + b) in ptd:
            return w[: -len(a)] + b
    return w


lem = collections.Counter()
for w, c in pt:
    if re.fullmatch(r'[a-záàâãéêíóôõúç-]+', w):
        lem[lemma(w)] += c
rank = {l: i for i, (l, _) in enumerate(lem.most_common())}

# ---------- Couverture portée par les mots du catalogue ----------
L = json.load(open(os.path.join(ROOT, 'public/data/lemmes.json'), encoding='utf-8'))
free = set(L['free'])
groups = collections.Counter()
free_share = 0
for w, c in pt:
    if w in free:
        free_share += c
        continue
    ids = L['single'].get(w) or ([L['alias'][w]] if w in L['alias'] else None)
    if ids:
        groups['|'.join(sorted(set(ids)))] += c

# ---------- Test éclair : tranches de fréquence (lemmes) ----------
BANDS = [(0, 500), (500, 1000), (1000, 2000), (2000, 3000), (3000, 4000), (4000, 5000)]
# Vivier choisi à la main parmi les lemmes de chaque tranche : mots pleins, sans noms propres,
# sans brésilianismes, à l'orthographe pt-PT actuelle. La tranche réelle est recalculée plus bas.
POOL = '''
trabalhar pessoa entrar mulher filho problema hoje perguntar procurar ligar acordar semana história gente morrer
rapariga comprar corpo olho difícil velho sozinho mostrar cair menina
notícia sítio oportunidade escutar desejar bola proteger chave demorar trocar visitar agradecer concordar escritório
mesa vontade convidar reunião permitir assustar sofrer ameaçar inimigo surpresa estrada respirar custar assinar
esperança perigo despedir memória
jornal bilhete peixe livro cadeira apagar ladrão anel ponte secar desenhar calor perseguir jardim negar sábado
brincadeira empurrar telefonema passagem misturar terreno dificuldade explicação silêncio cofre
atitude proibir sobrar lábio estabelecer sono remédio desastre calcular burro palácio estacionar aquecer cabana
chover pintura primavera gastar engolir egoísta cinza caneta bosque recomendar fornecer confuso
hemorragia algemar insultar invejar grato lutador trono circo voluntário aranha nervo cumprimento fugitivo cúmplice
balançar águia cortina salsicha afundar atmosfera centímetro comprador bondade arroz espancar sincero
fralda tornozelo discoteca partícula gatinho despejar deslizar sepultura tímido vaso sacerdote esvaziar calendário
carinho tossir exausto rastejar escavar pobreza homenagem isolamento trilho
pulseira crença jaula lavagem hesitar sanita cesto pântano lucro faixa escovar cozinheiro raposa
campainha herança arranhão esfregar morcego degrau prateleira cogumelo colchão terramoto polegar anedota
trégua implacável deprimente moldar plantação mercearia analgésico subterrâneo desempregado eixo trigo vereador
iminente traço assédio sogro ciumento sucata esgoto mosteiro roxo averiguar estimativa
'''.split()
# Faux mots à l'allure portugaise (vérifiés absents des listes) : dire « je connais » baisse le score.
PSEUDO = '''pelantar cobrisca rançoar esmuldo fariscar tropejo alvinhar brosqueta desculmar garreto lumbrisa
envolhar pescanho trimoso carmelhão solfrear abrunço mevertar quilastro fondilha'''.split()

pool = [[] for _ in BANDS]
for w in POOL:
    r = rank.get(w)
    if r is None:
        continue
    for i, (a, b) in enumerate(BANDS):
        if a <= r < b:
            pool[i].append(w)
br = dict((w, int(c)) for w, c in (l.split() for l in fetch('pt_br.txt')))
for w in PSEUDO:
    assert w not in ptd and w not in br and w not in verb and lemma(w) not in rank, w

# Part des mots d'une conversation portée par chaque tranche (hors mots-outils, déjà comptés).
band_share = [0.0] * len(BANDS)
for w, c in pt:
    if w in free:
        continue
    r = rank.get(lemma(w))
    if r is None:
        continue
    for i, (a, b) in enumerate(BANDS):
        if a <= r < b:
            band_share[i] += c

out = {
    'source': 'FrequencyWords pt 2018 (OpenSubtitles, CC BY-SA 4.0) + UniMorph por (CC BY-SA 3.0)',
    'free': round(free_share / TOTAL, 5),
    'items': {k: round(v / TOTAL, 6) for k, v in sorted(groups.items()) if v / TOTAL >= 1e-6},
    'bands': [{'from': a, 'to': b, 'share': round(s / TOTAL, 5), 'words': sorted(p)} for (a, b), s, p in zip(BANDS, band_share, pool)],
    'pseudo': PSEUDO,
}
with open(os.path.join(ROOT, 'public/data/niveau.json'), 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print('free', out['free'], 'catalogue', round(sum(out['items'].values()), 4))
for b in out['bands']:
    print(b['from'], b['to'], b['share'], len(b['words']))
