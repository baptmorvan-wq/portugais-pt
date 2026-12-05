# Tables de conjugaison (portugais européen) de tous les verbes du vocabulaire.
# Personnes : eu, tu, ele/ela/você, nós, eles/elas/vocês (vós n'est plus utilisé).
TENSES = ['Présent', 'Passé (pretérito perfeito)', 'Imparfait', 'Futur', 'Conditionnel',
          'Subjonctif présent', 'Subjonctif imparfait', 'Subjonctif futur', 'Impératif']
# Les quatre derniers temps se déduisent d'une forme déjà connue : ce sont les « ponts ».
BRIDGES = {
    'Subjonctif présent': {'from': ['Présent', 0], 'rule': 'Forme « eu » du présent sans le -o, puis -e (verbes en -ar) ou -a (en -er/-ir) : faço → faça, fico → fique.'},
    'Subjonctif imparfait': {'from': ['Passé (pretérito perfeito)', 4], 'rule': 'Forme « eles » du passé sans -ram, puis -sse : fizeram → fizesse.'},
    'Subjonctif futur': {'from': ['Passé (pretérito perfeito)', 4], 'rule': 'Forme « eles » du passé sans -am : fizeram → fizer (quando fizeres, se puderes).'},
    'Impératif': {'from': ['Présent', 1], 'rule': 'Tu : forme « tu » du présent sans le -s (falas → fala). Você, nós, vocês : le subjonctif présent.'},
    'Futur': {'from': ['infinitif', -1], 'rule': 'L’infinitif entier + -ei, -ás, -á, -emos, -ão (sauf fazer → far-, dizer → dir-, trazer → trar-).'},
    'Conditionnel': {'from': ['infinitif', -1], 'rule': 'L’infinitif entier + -ia, -ias, -ia, -íamos, -iam (mêmes exceptions que le futur).'},
}
PERSONS = ['eu', 'tu', 'ele / ela / você', 'nós', 'eles / elas / vocês']
# Pronoms dits avec la forme dans l'exercice oral, et temps travaillés en priorité (A2).
SAY_PRONOUNS = ['eu', 'tu', 'ele', 'nós', 'eles']
PRACTICE_TENSES = ['Présent', 'Passé (pretérito perfeito)', 'Imparfait']

END = {
    'ar': (['o', 'as', 'a', 'amos', 'am'], ['ei', 'aste', 'ou', 'ámos', 'aram'], ['ava', 'avas', 'ava', 'ávamos', 'avam']),
    'er': (['o', 'es', 'e', 'emos', 'em'], ['i', 'este', 'eu', 'emos', 'eram'], ['ia', 'ias', 'ia', 'íamos', 'iam']),
    'ir': (['o', 'es', 'e', 'imos', 'em'], ['i', 'iste', 'iu', 'imos', 'iram'], ['ia', 'ias', 'ia', 'íamos', 'iam']),
}
FUT = ['ei', 'ás', 'á', 'emos', 'ão']
COND = ['ia', 'ias', 'ia', 'íamos', 'iam']


def spell(g, stem, ending):
    """Changements orthographiques réguliers (fiquei, paguei, comecei, conheço)."""
    if g == 'ar' and ending[0] in 'eé':
        if stem.endswith('c'): return stem[:-1] + 'qu' + ending
        if stem.endswith('g'): return stem + 'u' + ending
        if stem.endswith('ç'): return stem[:-1] + 'c' + ending
    if g != 'ar' and ending[0] in 'oa' and stem.endswith('c'):
        return stem[:-1] + 'ç' + ending
    return stem + ending


def regular(inf):
    g = inf[-2:]
    stem = inf[:-2]
    pres, perf, impf = END[g]
    return {
        'Présent': [spell(g, stem, e) for e in pres],
        'Passé (pretérito perfeito)': [spell(g, stem, e) for e in perf],
        'Imparfait': [stem + e for e in impf],
        'Futur': [inf + e for e in FUT],
        'Conditionnel': [inf + e for e in COND],
    }


def table(pres=None, perf=None, impf=None, fut_stem=None, base=None):
    t = regular(base) if base[-2:] in END else {}
    if pres: t['Présent'] = pres.split()
    if perf: t['Passé (pretérito perfeito)'] = perf.split()
    if impf: t['Imparfait'] = impf.split()
    if fut_stem:
        t['Futur'] = [fut_stem + e for e in FUT]
        t['Conditionnel'] = [fut_stem + e for e in COND]
    return t


IRREG = {
    'ser': dict(pres='sou és é somos são', perf='fui foste foi fomos foram', impf='era eras era éramos eram'),
    'estar': dict(pres='estou estás está estamos estão', perf='estive estiveste esteve estivemos estiveram'),
    'ter': dict(pres='tenho tens tem temos têm', perf='tive tiveste teve tivemos tiveram', impf='tinha tinhas tinha tínhamos tinham'),
    'fazer': dict(pres='faço fazes faz fazemos fazem', perf='fiz fizeste fez fizemos fizeram', fut_stem='far'),
    'ir': dict(pres='vou vais vai vamos vão', perf='fui foste foi fomos foram', impf='ia ias ia íamos iam'),
    'vir': dict(pres='venho vens vem vimos vêm', perf='vim vieste veio viemos vieram', impf='vinha vinhas vinha vínhamos vinham'),
    'querer': dict(pres='quero queres quer queremos querem', perf='quis quiseste quis quisemos quiseram'),
    'poder': dict(pres='posso podes pode podemos podem', perf='pude pudeste pôde pudemos puderam'),
    'saber': dict(pres='sei sabes sabe sabemos sabem', perf='soube soubeste soube soubemos souberam'),
    'dizer': dict(pres='digo dizes diz dizemos dizem', perf='disse disseste disse dissemos disseram', fut_stem='dir'),
    'pôr': dict(pres='ponho pões põe pomos põem', perf='pus puseste pôs pusemos puseram', impf='punha punhas punha púnhamos punham', fut_stem='por'),
    'dar': dict(pres='dou dás dá damos dão', perf='dei deste deu demos deram'),
    'ver': dict(pres='vejo vês vê vemos veem', perf='vi viste viu vimos viram'),
    'trazer': dict(pres='trago trazes traz trazemos trazem', perf='trouxe trouxeste trouxe trouxemos trouxeram', fut_stem='trar'),
    'ler': dict(pres='leio lês lê lemos leem', perf='li leste leu lemos leram'),
    'ouvir': dict(pres='ouço ouves ouve ouvimos ouvem'),
    'pedir': dict(pres='peço pedes pede pedimos pedem'),
    'perder': dict(pres='perco perdes perde perdemos perdem'),
    'sair': dict(pres='saio sais sai saímos saem', perf='saí saíste saiu saímos saíram', impf='saía saías saía saíamos saíam'),
    'dormir': dict(pres='durmo dormes dorme dormimos dormem'),
    'conseguir': dict(pres='consigo consegues consegue conseguimos conseguem'),
    'sentir': dict(pres='sinto sentes sente sentimos sentem'),
    'divertir': dict(pres='divirto divertes diverte divertimos divertem'),
    'conduzir': dict(pres='conduzo conduzes conduz conduzimos conduzem'),
    'subir': dict(pres='subo sobes sobe subimos sobem'),
    'vestir': dict(pres='visto vestes veste vestimos vestem'),
    'preferir': dict(pres='prefiro preferes prefere preferimos preferem'),
    'cair': dict(pres='caio cais cai caímos caem', perf='caí caíste caiu caímos caíram', impf='caía caías caía caíamos caíam'),
    'esquecer': None, 'conhecer': None, 'parecer': None,  # réguliers avec ç
}

# Subjonctif présent : les seules formes qui ne viennent pas de « eu » au présent.
SUBJ_IRREG = {
    'ser': 'seja sejas seja sejamos sejam', 'estar': 'esteja estejas esteja estejamos estejam',
    'ir': 'vá vás vá vamos vão', 'dar': 'dê dês dê demos deem', 'saber': 'saiba saibas saiba saibamos saibam',
    'querer': 'queira queiras queira queiramos queiram', 'haver': 'haja hajas haja hajamos hajam',
}
# Impératif « tu » qui ne suit pas la règle « forme tu sans -s ».
IMP_TU = {'ser': 'sê', 'fazer': 'faz', 'dizer': 'diz', 'trazer': 'traz', 'ter': 'tem', 'vir': 'vem', 'querer': 'quer'}
# Participes passés irréguliers (formes courtes utilisées avec ter au Portugal : ganho, gasto, pago, aceite).
PARTICIPLE = {
    'fazer': 'feito', 'dizer': 'dito', 'pôr': 'posto', 'ver': 'visto', 'vir': 'vindo', 'escrever': 'escrito',
    'abrir': 'aberto', 'ganhar': 'ganho', 'gastar': 'gasto', 'pagar': 'pago', 'aceitar': 'aceite',
    'entregar': 'entregue', 'cobrir': 'coberto', 'descobrir': 'descoberto', 'morrer': 'morto',
}
# Exemples de familles de verbes qui partagent la même irrégularité.
FAMILIES = {
    'fazer': 'prétérit fort', 'dizer': 'prétérit fort', 'trazer': 'prétérit fort', 'querer': 'prétérit fort',
    'poder': 'prétérit fort', 'saber': 'prétérit fort', 'pôr': 'prétérit fort', 'ter': 'prétérit fort',
    'estar': 'prétérit fort', 'vir': 'prétérit fort',
    'pedir': 'peço / ouço', 'ouvir': 'peço / ouço',
    'dormir': 'o → u (durmo)', 'cobrir': 'o → u (durmo)',
    'sentir': 'e → i (sinto)', 'vestir': 'e → i (sinto)', 'preferir': 'e → i (sinto)', 'divertir': 'e → i (sinto)', 'conseguir': 'e → i (sinto)',
    'subir': 'u → o (sobe)',
    'sair': '-air (saio)', 'cair': '-air (caio)',
    'ser': 'ser / ir', 'ir': 'ser / ir',
    'ver': 'ver / ler / dar', 'ler': 'ver / ler / dar', 'dar': 'ver / ler / dar',
}
FAMILY_INFO = {
    'prétérit fort': 'Au passé, le radical change et « eu » ne finit pas par -i : fiz, disse, trouxe, quis, pude, soube, pus, tive, estive, vim. Ce radical sert ensuite aux subjonctifs imparfait et futur (fizesse, fizer).',
    'peço / ouço': 'Seule la forme « eu » du présent change (peço, ouço), et donc tout le subjonctif présent (peça, ouça).',
    'o → u (durmo)': 'Le o devient u à la forme « eu » du présent (durmo), et donc au subjonctif présent (durma).',
    'e → i (sinto)': 'Le e devient i à la forme « eu » du présent (sinto, visto, prefiro, consigo), et donc au subjonctif présent (sinta).',
    'u → o (sobe)': 'Le u devient o ouvert à tu, ele et eles au présent : sobes, sobe, sobem (mais subo, subimos).',
    '-air (saio)': 'Un i apparaît à « eu » (saio, caio) et un accent sur í au passé et à l’imparfait : saí, saía.',
    'ser / ir': 'Ser et ir ont exactement le même passé : fui, foste, foi, fomos, foram. C’est le contexte qui tranche.',
    'ver / ler / dar': 'Verbes très courts : vê, lê, dá ; au pluriel veem, leem, dão (sans accent depuis la réforme de 1990).',
}

SPELLING = {'ficar', 'marcar', 'chegar', 'pagar', 'ligar', 'jogar', 'começar', 'almoçar', 'conhecer', 'esquecer', 'parecer', 'apanhar'}


def subj_present(inf, t, pure=False):
    if inf in SUBJ_IRREG and not pure:
        return SUBJ_IRREG[inf].split()
    eu = t['Présent'][0]
    g = 'er' if inf == 'pôr' else inf[-2:]
    if pure and not eu.endswith('o'):  # sou, estou, vou, dou, sei : pas de pont possible
        return ['?'] * 5
    assert eu.endswith('o'), (inf, eu)
    stem = eu[:-1]
    # Le c/ç/g de « eu » est déjà adapté à o ; on repart du radical de l'infinitif pour -ar.
    if g == 'ar':
        return [spell('ar', stem, e) for e in ['e', 'es', 'e', 'emos', 'em']]
    return [stem + e for e in ['a', 'as', 'a', 'amos', 'am']]


ACC = {'a': 'á', 'i': 'í', 'o': 'ô'}


def from_perfect(inf, t):
    eles = t['Passé (pretérito perfeito)'][4]
    assert eles.endswith('ram'), (inf, eles)
    root = eles[:-3]  # fize-, fala-, come-, fo-
    v = root[-1]
    if v == 'e':
        regular_er = inf.endswith('er') and eles == inf[:-2] + 'eram'
        acc = 'ê' if regular_er else 'é'
    else:
        acc = ACC.get(v, v)  # saíram : déjà accentué
    aroot = root[:-1] + acc
    impf = [root + 'sse', root + 'sses', root + 'sse', aroot + 'ssemos', root + 'ssem']
    # saíram → sair, saíres, sair, sairmos, saírem : l'accent tombe quand le r ferme la syllabe.
    plain = root[:-1] + {'í': 'i'}.get(v, v)
    fut = [plain + 'r', root + 'res', plain + 'r', plain + 'rmos', root + 'rem']
    return impf, fut


def imperative(inf, t, subj, pure=False):
    tu = (None if pure else IMP_TU.get(inf)) or t['Présent'][1][:-1]
    # conduzes → conduz (comme faz, diz) : le e final tombe après z.
    if inf.endswith('uzir'):
        tu = t['Présent'][2]
    # Forme « eu » vide : on ne se donne pas d'ordre à soi-même.
    return ['', tu, subj[2], subj[3], subj[4]]


def participle(inf):
    if inf in PARTICIPLE:
        return PARTICIPLE[inf]
    if inf == 'pôr':
        return 'posto'
    g = inf[-2:]
    p = inf[:-2] + ('ado' if g == 'ar' else 'ido')
    # saído, caído : accent pour séparer les voyelles.
    if g == 'ir' and len(inf) > 3 and (inf[-3] in 'aeo' or (inf[-3] == 'u' and inf[-4] not in 'gq')):
        p = inf[:-2] + 'ído'
    return p


def add_derived(inf, t, pure=False):
    subj = subj_present(inf, t, pure)
    impf, fut = from_perfect(inf, t)
    t['Subjonctif présent'] = subj
    t['Subjonctif imparfait'] = impf
    t['Subjonctif futur'] = fut
    t['Impératif'] = imperative(inf, t, subj, pure)
    return t


def irregular_cells(inf, t):
    """Cases à surligner : temps simples qui s'écartent du modèle régulier, et temps dérivés
    qui ne suivent pas leur pont (seja, sê, faz). « durma » n'est pas surligné : il se déduit de « durmo »."""
    base = TENSES[:5]
    reg = regular(inf) if inf[-2:] in END else None
    bridged = add_derived(inf, {k: t[k] for k in base}, pure=True)
    out = []
    for k in TENSES:
        for p in range(5):
            if not t[k][p]:
                continue
            ref = (reg[k][p] if reg else None) if k in base else bridged[k][p]
            if t[k][p] != ref:
                out.append([k, p])
    return out


def base_inf(pt):
    """'achar que' -> achar ; 'levantar-se' -> levantar ; 'ir buscar' -> ir."""
    w = pt.split()[0]
    return w.split('-')[0]


def build(verb_items):
    out = {}
    for it in verb_items:
        inf = base_inf(it['pt'])
        if inf in out:
            # « ter de » peut arriver avant « ter » : le verbe seul donne le sens de base.
            if it['pt'] == inf: out[inf].update(label=it['pt'], fr=it['fr'])
            continue
        spec = IRREG.get(inf)
        t = table(base=inf, **spec) if spec else regular(inf)
        irr = bool(spec)
        if inf == 'pôr': irr = True
        note = None
        if irr: kind = 'irrégulier'
        elif inf in SPELLING and inf not in ('apanhar',):
            kind = 'régulier'
            note = 'Régulier, avec un petit changement d’orthographe pour garder le son (ex. fiquei, cheguei, comecei, conheço).'
        else: kind = 'régulier'
        if inf == 'pôr':
            t['Futur'] = ['porei', 'porás', 'porá', 'poremos', 'porão']
            t['Conditionnel'] = ['poria', 'porias', 'poria', 'poríamos', 'poriam']
        refl = '-se' in it['pt']
        add_derived(inf, t)
        e = {'inf': inf, 'label': it['pt'], 'fr': it['fr'], 'kind': kind, 'group': '-' + inf[-2:] if inf != 'pôr' else '-er (ancien)', 'refl': refl, 'note': note,
             'participle': participle(inf), 'tenses': t, 'irr': irregular_cells(inf, t)}
        if inf in FAMILIES:
            e['family'] = FAMILIES[inf]
        out[inf] = e
    return out
