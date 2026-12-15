# Branche Conjugaison : les unités, dans l'ordre où elles s'ouvrent.
#
# Une unité = un temps × un groupe régulier (reg) ou une famille d'irréguliers (verbs).
# Elle possède les cartes de ses cases : toutes les cartes « motif » du temps si reg,
# et les cases irrégulières de ses verbes à ce temps. Chaque case irrégulière des temps
# de base appartient à exactement une unité (vérifié au build).
#
# Découverte (1 à 3 min, à l'ouverture) :
#   pairs  paires à écouter, en contraste : [[verbe, personne], [verbe, personne]] (ou textes pour les structures)
#   ask    « qu'est-ce qui change ? » : la bonne réponse puis deux fausses
#   rule   la règle en une ligne
#   fr     pont avec le passé simple français (familles fortes), facultatif
#   build  formes à construire soi-même : [verbe, personne] (+ un verbe jamais vu pour les réguliers)
# Sources : rapport « Branche Conjugaison et verbes irréguliers » (15/12), familles F1 à F10.

P, PS, I = 'Présent', 'Passé (pretérito perfeito)', 'Imparfait'
FP, EC = 'Futur proche (ir + infinitif)', 'En cours (estar a + infinitif)'
IMP, SF = 'Impératif', 'Subjonctif futur'

ASK = 'Qu’est-ce qui change ?'

UNITS = [
    # ---------- Présent ----------
    {'id': 'p-reg', 'tense': P, 'reg': True, 'verbs': [], 'name': 'Les réguliers', 'ex': 'falo, como, abro',
     'pairs': [[['falar', 0], ['falar', 2]], [['comer', 0], ['comer', 2]], [['abrir', 0], ['abrir', 2]]],
     'ask': ['Seule la fin change, selon la personne', 'Tout le mot change', 'Rien ne change'],
     'rule': 'On enlève -ar, -er, -ir et on ajoute la fin de la personne : -o, -s, -a ou -e, -mos, -m.',
     'build': [['falar', 3], ['comer', 4], ['abrir', 1], ['vender', 0], ['morar', 2]]},
    {'id': 'p-base', 'tense': P, 'verbs': ['ser', 'estar', 'ter', 'ir'], 'name': 'Les 4 piliers', 'ex': 'sou, estou, tenho, vou',
     'pairs': [[['ser', 0], ['estar', 0]], [['ter', 0], ['ir', 0]]],
     'rule': 'Les quatre verbes les plus fréquents : à retenir tels quels, ils reviennent dans chaque phrase.',
     'build': [['ser', 2], ['estar', 1], ['ter', 4], ['ir', 3], ['ser', 0], ['ir', 2]]},
    {'id': 'p-eu', 'tense': P, 'verbs': ['fazer', 'dizer', 'trazer', 'poder', 'saber', 'pedir', 'ouvir', 'perder', 'querer', 'conduzir'],
     'name': 'Seul « eu » change', 'ex': 'faço, digo, posso, sei',
     'pairs': [[['fazer', 0], ['fazer', 1]], [['poder', 0], ['poder', 1]], [['pedir', 0], ['pedir', 1]]],
     'ask': ['Seule la forme « eu » est spéciale', 'Toutes les personnes changent', 'Seule la forme « nós » change'],
     'rule': 'Seul « eu » change : faço, digo, trago, posso, sei, peço, ouço, perco. Et faz, diz, traz, quer perdent le -e.',
     'build': [['fazer', 0], ['dizer', 0], ['saber', 0], ['poder', 0], ['fazer', 2], ['pedir', 0]]},
    {'id': 'p-nh', 'tense': P, 'verbs': ['vir', 'pôr'], 'name': 'Comme tenho', 'ex': 'venho, ponho',
     'pairs': [[['ter', 0], ['vir', 0]], [['ter', 0], ['pôr', 0]]],
     'ask': ['Même fin en -nho', 'Même début', 'Aucun point commun'],
     'rule': 'Comme tenho : venho, ponho. Ensuite vens, vem, vêm et pões, põe, põem.',
     'build': [['vir', 0], ['pôr', 0], ['vir', 2], ['pôr', 2], ['vir', 4]]},
    {'id': 'p-court', 'tense': P, 'verbs': ['ver', 'ler', 'dar'], 'name': 'Les verbes courts', 'ex': 'vejo, leio, dou',
     'pairs': [[['ver', 0], ['ver', 2]], [['ler', 0], ['ler', 2]], [['dar', 0], ['dar', 2]]],
     'ask': ['« eu » est spécial, « ele » est tout court', 'Toutes les formes sont longues', 'Rien ne change'],
     'rule': 'eu : vejo, leio, dou. Ensuite très court : vê, lê, dá. Eles : veem, leem, dão.',
     'build': [['ver', 0], ['ler', 2], ['dar', 0], ['ver', 4], ['dar', 2]]},
    {'id': 'p-voy', 'tense': P, 'verbs': ['sentir', 'vestir', 'preferir', 'conseguir', 'divertir', 'dormir', 'subir'],
     'name': 'La voyelle de « eu »', 'ex': 'sinto, consigo, durmo',
     'pairs': [[['sentir', 0], ['sentir', 2]], [['conseguir', 0], ['conseguir', 2]], [['dormir', 0], ['dormir', 2]]],
     'ask': ['Pour « eu », la voyelle se ferme : e → i, o → u', 'La fin du mot change', 'Tout le mot change'],
     'rule': 'Verbes en -ir : à « eu », e devient i et o devient u. Sinto, visto, prefiro, consigo, durmo.',
     'build': [['sentir', 0], ['conseguir', 0], ['preferir', 0], ['dormir', 0], ['vestir', 2]]},
    {'id': 'p-air', 'tense': P, 'verbs': ['sair', 'cair'], 'name': 'Les verbes en -air', 'ex': 'saio, caio',
     'pairs': [[['sair', 0], ['sair', 2]], [['sair', 3], ['cair', 3]]],
     'ask': ['Un i apparaît, et un accent quand il se dit seul', 'La fin disparaît', 'Rien ne change'],
     'rule': 'Un i à « eu » : saio, caio. Un accent quand le i se dit seul : saímos, caímos.',
     'build': [['sair', 0], ['cair', 2], ['sair', 3], ['sair', 4]]},
    # ---------- Futur proche ----------
    {'id': 'fp', 'tense': FP, 'reg': True, 'verbs': [], 'name': 'Bientôt', 'ex': 'vou fazer, vamos sair',
     'pairs': [['eu faço', 'eu vou fazer'], ['nós saímos', 'nós vamos sair']],
     'ask': ['On ajoute « ir » au présent, le verbe reste entier', 'On change la fin du verbe', 'On ajoute « estar »'],
     'rule': 'Ir au présent + le verbe entier : vou fazer, vais comer, vamos sair. Comme « je vais faire ».',
     'build': []},
    {'id': 'ec', 'tense': EC, 'reg': True, 'verbs': [], 'name': 'En ce moment', 'ex': 'estou a trabalhar',
     'pairs': [['eu trabalho', 'eu estou a trabalhar'], ['ele come', 'ele está a comer']],
     'ask': ['On ajoute « estar a », le verbe reste entier', 'On ajoute « ir »', 'On change la fin du verbe'],
     'rule': 'Estar au présent + a + le verbe entier : estou a trabalhar. Comme « je suis en train de ».',
     'build': []},
    # ---------- Passé ----------
    {'id': 'ps-reg', 'tense': PS, 'reg': True, 'verbs': [], 'name': 'Les réguliers', 'ex': 'falei, comi, abri',
     'pairs': [[['falar', 0], ['falar', 2]], [['comer', 0], ['comer', 2]], [['abrir', 0], ['abrir', 2]]],
     'ask': ['eu finit par -ei ou -i, ele par -ou, -eu ou -iu', 'eu et ele sont pareils', 'Seul le début change'],
     'rule': 'eu : -ei, -i · ele : -ou, -eu, -iu · eles : -aram, -eram, -iram. Tu et nós viennent de eles : falaram → falaste, falámos.',
     'build': [['falar', 0], ['comer', 2], ['abrir', 4], ['falar', 1], ['comer', 3], ['vender', 0]]},
    {'id': 'ps-fui', 'tense': PS, 'verbs': ['ser', 'ir'], 'name': 'Ser = ir', 'ex': 'fui, foi, fomos',
     'pairs': [['Fui ao café.', 'Fui simpático.'], [['ir', 2], ['ser', 2]]],
     'ask': ['Le même mot pour « aller » et « être »', 'Deux mots différents', 'Seul l’accent change'],
     'rule': 'Ser et ir ont le même passé : fui, foste, foi, fomos, foram. Le contexte tranche.',
     'fr': 'Comme « je fus » : fui.',
     'build': [['ir', 0], ['ser', 2], ['ir', 3], ['ir', 1], ['ser', 4]]},
    {'id': 'ps-ive', 'tense': PS, 'verbs': ['ter', 'estar'], 'name': 'Tive, estive', 'ex': 'tive, estive',
     'pairs': [[['ter', 0], ['estar', 0]], [['ter', 2], ['estar', 2]]],
     'ask': ['estar = es + ter', 'Deux mots sans rapport', 'Seule la fin change'],
     'rule': 'tive, teve, tivemos. Estar, c’est es + ter : estive, esteve, estivemos.',
     'fr': 'Comme « je tins » : tive.',
     'build': [['ter', 0], ['estar', 0], ['ter', 2], ['estar', 2], ['estar', 3]]},
    {'id': 'ps-fiz', 'tense': PS, 'verbs': ['fazer', 'dizer', 'querer'], 'name': 'Fiz, disse, quis', 'ex': 'fiz, fez, disse, quis',
     'pairs': [[['fazer', 0], ['fazer', 2]], [['dizer', 0], ['dizer', 2]], [['querer', 0], ['querer', 2]]],
     'ask': ['fiz → fez ; disse et quis ne changent pas', 'Tous changent de la même façon', 'Seul « eu » a une forme spéciale'],
     'rule': 'eu fiz → ele fez. Disse et quis : eu = ele. Tu et nós viennent de eles : fizeram → fizeste, fizemos.',
     'fr': 'Comme en français : je fis → fiz, je dis → disse.',
     'build': [['fazer', 0], ['fazer', 2], ['dizer', 0], ['querer', 2], ['fazer', 1], ['dizer', 3]]},
    {'id': 'ps-court', 'tense': PS, 'verbs': ['ver', 'dar'], 'name': 'Vi, dei', 'ex': 'vi, viu, dei, deu',
     'pairs': [[['ver', 0], ['ver', 2]], [['dar', 0], ['dar', 2]]],
     'ask': ['Ver fait comme -ir, dar fait comme -er', 'Les deux font comme -ar', 'Rien ne change'],
     'rule': 'Ver : vi, viu, vimos, viram. Dar prend les fins de -er : dei, deu, demos, deram.',
     'build': [['ver', 0], ['ver', 2], ['dar', 2], ['dar', 3], ['ver', 1]]},
    {'id': 'ps-vir', 'tense': PS, 'verbs': ['vir'], 'name': 'Vim, veio', 'ex': 'vim, veio, viemos',
     'pairs': [[['vir', 0], ['vir', 2]], [['ver', 0], ['vir', 0]]],
     'ask': ['vim = je suis venu, vi = j’ai vu', 'vim et vi veulent dire pareil', 'vim est un présent'],
     'rule': 'vim, vieste, veio, viemos, vieram. Attention : vi (j’ai vu) ≠ vim (je suis venu).',
     'fr': 'Comme « je vins » : vim.',
     'build': [['vir', 0], ['vir', 2], ['vir', 3], ['vir', 4]]},
    {'id': 'ps-ou', 'tense': PS, 'verbs': ['saber', 'trazer'], 'name': 'Soube, trouxe', 'ex': 'soube, trouxe',
     'pairs': [[['saber', 0], ['saber', 2]], [['trazer', 0], ['trazer', 2]]],
     'ask': ['Le son « ou », et eu = ele', 'eu et ele sont différents', 'La fin en -ei'],
     'rule': 'Le son « ou » : soube, trouxe. Eu = ele. Puis souberam, trouxeram.',
     'fr': 'Comme « je sus » : soube.',
     'build': [['saber', 0], ['trazer', 2], ['saber', 4], ['trazer', 3]]},
    {'id': 'ps-pude', 'tense': PS, 'verbs': ['poder'], 'name': 'Pude, pôde', 'ex': 'pude, pôde',
     'pairs': [[['poder', 0], ['poder', 2]]],
     'ask': ['u (eu) devient ô (ele)', 'Rien ne change', 'Seul « nós » change'],
     'rule': 'eu pude → ele pôde, avec accent. Puis pudemos, puderam.',
     'fr': 'Comme « je pus » (pouvoir) : pude.',
     'build': [['poder', 0], ['poder', 2], ['poder', 3], ['poder', 4]]},
    {'id': 'ps-pus', 'tense': PS, 'verbs': ['pôr'], 'name': 'Pus, pôs', 'ex': 'pus, pôs',
     'pairs': [[['pôr', 0], ['pôr', 2]], [['poder', 0], ['pôr', 0]]],
     'ask': ['pus = j’ai mis, pude = j’ai pu', 'pus et pude veulent dire pareil', 'pus vient de poder'],
     'rule': 'eu pus → ele pôs (pôr, mettre). Piège : « je pus » se dit pude ; pus veut dire « je mis ».',
     'build': [['pôr', 0], ['pôr', 2], ['pôr', 3], ['pôr', 4]]},
    {'id': 'ps-air', 'tense': PS, 'verbs': ['sair', 'cair'], 'name': 'Saí, caí', 'ex': 'saí, saiu',
     'pairs': [[['sair', 0], ['sair', 2]], [['cair', 0], ['cair', 3]]],
     'ask': ['Un accent quand le i se dit seul', 'Aucun accent', 'La fin change complètement'],
     'rule': 'Comme les -ir, avec un accent quand le i se dit seul : saí, saíste, saiu, saímos.',
     'build': [['sair', 0], ['sair', 2], ['cair', 0], ['sair', 3]]},
    # ---------- Imparfait ----------
    {'id': 'i-reg', 'tense': I, 'reg': True, 'verbs': ['sair', 'cair'], 'name': 'Les réguliers', 'ex': 'falava, comia',
     'pairs': [[['falar', 0], ['comer', 0]], [['falar', 3], ['abrir', 3]]],
     'ask': ['-ar donne -ava, -er et -ir donnent -ia', 'Tous font -ava', 'Tous font -ia'],
     'rule': '-ar : falava, falávamos. -er et -ir : comia, abria, comíamos. Eu = ele.',
     'build': [['falar', 0], ['comer', 2], ['abrir', 3], ['falar', 4], ['vender', 0]]},
    {'id': 'i-irr', 'tense': I, 'verbs': ['ser', 'ter', 'vir', 'pôr'], 'name': 'Era, tinha', 'ex': 'era, tinha, vinha, punha',
     'pairs': [[['ser', 0], ['ter', 0]], [['vir', 0], ['pôr', 0]]],
     'ask': ['Seuls 4 verbes sont irréguliers', 'Tous les verbes sont irréguliers', 'Ils finissent tous en -ava'],
     'rule': 'Seuls 4 irréguliers à l’imparfait : era, tinha, vinha, punha.',
     'build': [['ser', 0], ['ter', 2], ['vir', 0], ['pôr', 2], ['ser', 3]]},
    # ---------- Plus tard ----------
    {'id': 'imp', 'tense': IMP, 'reg': True, 'verbs': [], 'later': True, 'name': 'Demander à un ami', 'ex': 'diz-me, fecha',
     'pairs': [['tu falas', 'fala!'], ['tu comes', 'come!']],
     'ask': ['On enlève le -s de « tu »', 'On ajoute -s', 'On change tout'],
     'rule': 'Pour demander à un ami : la forme « tu » sans le -s. Falas → fala!',
     'build': []},
    {'id': 'sf', 'tense': SF, 'reg': True, 'verbs': [], 'later': True, 'name': 'Si, quand… plus tard', 'ex': 'se puderes',
     'pairs': [['eles puderam', 'se puderes'], ['eles fizeram', 'quando fizeres']],
     'ask': ['On part de « eles » au passé, sans -am', 'On part du présent', 'On part de l’infinitif'],
     'rule': 'Eles au passé sans -am, puis la personne : puderam → se puderes, quando fizer.',
     'build': []},
]

UNIT_TENSES = [P, PS, I]

# Paires pièges : deux formes proches de verbes ou de temps différents, à distinguer par le sens.
# Elles ne se travaillent qu'une fois chacune déjà réussie seule (jamais introduites ensemble).
TRAPS = [
    [['pôr', PS, 0], ['poder', PS, 0]],
    [['pôr', PS, 2], ['poder', PS, 2]],
    [['ver', PS, 0], ['vir', PS, 0]],
    [['ver', PS, 2], ['vir', PS, 2]],
    [['ver', PS, 3], ['vir', PS, 3]],
    [['fazer', PS, 0], ['fazer', PS, 2]],
    [['ter', PS, 0], ['ter', PS, 2]],
    [['estar', PS, 0], ['estar', PS, 2]],
    [['falar', P, 3], ['falar', PS, 3]],
]


def check(verbs, irr_of):
    """Chaque case irrégulière du présent, du passé et de l'imparfait appartient à une seule unité,
    et toutes les formes citées existent. Renvoie les textes à vocaliser."""
    seen = set()
    texts = set()
    pron = ['eu', 'tu', 'ele', 'nós', 'eles']
    for u in UNITS:
        assert u['id'] not in seen, u['id']
        seen.add(u['id'])
        assert u['rule'] and u['pairs'], u['id']
        if 'ask' in u:
            assert len(u['ask']) == 3, u['id']
        for pair in u['pairs']:
            for c in pair:
                if isinstance(c, str):
                    texts.add(c)
                    continue
                inf, p = c
                assert inf in verbs, (u['id'], inf)
                assert verbs[inf]['tenses'][u['tense']][p], (u['id'], c)
        for inf, p in u['build']:
            assert inf in verbs and verbs[inf]['tenses'][u['tense']][p], (u['id'], inf, p)
        for inf in u['verbs']:
            assert inf in verbs, (u['id'], inf)
    owner = {}
    for u in UNITS:
        for inf in u['verbs']:
            for t, p in irr_of(inf):
                if t == u['tense']:
                    assert (inf, t, p) not in owner, (inf, t, p, owner.get((inf, t, p)), u['id'])
                    owner[(inf, t, p)] = u['id']
    for inf in verbs:
        for t, p in irr_of(inf):
            if t in UNIT_TENSES:
                assert (inf, t, p) in owner, f'Case irrégulière sans unité : {inf} {t} {p}'
    return texts


def check_traps(verbs):
    for a, b in TRAPS:
        fa = verbs[a[0]]['tenses'][a[1]][a[2]]
        fb = verbs[b[0]]['tenses'][b[1]][b[2]]
        assert fa and fb and fa != fb, (a, b)
        for inf, t, p in (a, b):
            assert verbs[inf].get('phrases', {}).get(t, [None] * 5)[p], f'Paire piège sans phrase : {inf} {t} {p}'
