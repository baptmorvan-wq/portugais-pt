# Tables de conjugaison (portugais européen) de tous les verbes du vocabulaire.
# Personnes : eu, tu, ele/ela/você, nós, eles/elas/vocês (vós n'est plus utilisé).
TENSES = ['Présent', 'Passé (pretérito perfeito)', 'Imparfait', 'Futur', 'Conditionnel']
PERSONS = ['eu', 'tu', 'ele / ela / você', 'nós', 'eles / elas / vocês']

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

SPELLING = {'ficar', 'marcar', 'chegar', 'pagar', 'ligar', 'jogar', 'começar', 'almoçar', 'conhecer', 'esquecer', 'parecer', 'apanhar'}


def base_inf(pt):
    """'achar que' -> achar ; 'levantar-se' -> levantar ; 'ir buscar' -> ir."""
    w = pt.split()[0]
    return w.split('-')[0]


def build(verb_items):
    out = {}
    for it in verb_items:
        inf = base_inf(it['pt'])
        if inf in out: continue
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
        out[inf] = {'inf': inf, 'label': it['pt'], 'fr': it['fr'], 'kind': kind, 'group': '-' + inf[-2:] if inf != 'pôr' else '-er (ancien)', 'refl': refl, 'note': note, 'tenses': t}
    return out
