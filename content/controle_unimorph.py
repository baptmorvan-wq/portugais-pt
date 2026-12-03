"""Contrôle croisé : compare les tables générées par verbes.py à UniMorph (Wiktionnaire).
Chaque désaccord doit être expliqué dans KNOWN, sinon la génération du contenu échoue."""
import collections, os

TAG = {
    'Présent': 'IND;PRS', 'Passé (pretérito perfeito)': 'IND;PST;PFV', 'Imparfait': 'IND;PST;IPFV',
    'Futur': 'IND;FUT', 'Conditionnel': 'COND', 'Subjonctif présent': 'SBJV;PRS',
    'Subjonctif imparfait': 'SBJV;PST;IPFV', 'Subjonctif futur': 'SBJV;FUT', 'Impératif': 'IMP;POS',
}
PERS = ['1;SG', '2;SG', '3;SG', '1;PL', '3;PL']

# (verbe, temps, personne) -> raison : erreurs connues d'UniMorph, ou choix pt-PT délibéré.
KNOWN = {
    ('estar', 'Présent', 3): 'UniMorph colle deux formes (estamosestámos)',
    ('estar', 'Imparfait', 4): 'UniMorph : faute d’accent (estávam)',
    ('estar', 'Futur', 1): 'UniMorph : forme vós à la place de tu (estareis)',
    ('ir', 'Présent', 3): 'UniMorph colle deux formes (vamosimos)',
    ('dar', 'Subjonctif présent', 4): 'deem sans accent depuis la réforme de 1990 (UniMorph : dêem)',
    ('dizer', 'Impératif', 1): 'UniMorph colle deux formes (dizediz) ; au Portugal on dit diz',
    ('fazer', 'Impératif', 1): 'UniMorph colle deux formes (fazefaz) ; au Portugal on dit faz',
    ('trazer', 'Impératif', 1): 'UniMorph : traze, forme rare ; au Portugal on dit traz',
    ('querer', 'Impératif', 1): 'UniMorph : quere, forme rare',
    ('ter', 'Impératif', 1): 'UniMorph donne tenhas (négatif) ; l’affirmatif est tem',
    ('trazer', 'Impératif', 3): 'UniMorph : trazamos, faute (subjonctif tragamos)',
    ('saber', 'Subjonctif imparfait', 3): 'UniMorph : accent mal placé (soubessémos)',
    ('dar', 'Impératif', 4): 'deem sans accent depuis la réforme de 1990 (UniMorph : dêem)',
    ('ouvir', 'Impératif', 2): 'UniMorph donne ouças (négatif) ; l’affirmatif você est ouça',
    ('ouvir', 'Impératif', 1): 'UniMorph donne ouça (você) ; l’affirmatif tu est ouve',
}


def load():
    um = collections.defaultdict(lambda: collections.defaultdict(set))
    path = os.path.join(os.path.dirname(__file__), 'unimorph_por.tsv')
    with open(path, encoding='utf-8') as f:
        for line in f:
            if line.startswith('#'):
                continue
            lemma, form, feats = line.rstrip('\n').split('\t')
            um[lemma][feats].add(form)
    return um


def check(verbs):
    um = load()
    errors, checked = [], 0
    for inf, v in verbs.items():
        for tense, tag in TAG.items():
            for p, form in enumerate(v['tenses'][tense]):
                if not form:
                    continue
                ref = um[inf].get(f'V;{PERS[p]};{tag}')
                if not ref:
                    continue
                checked += 1
                if form not in ref and (inf, tense, p) not in KNOWN:
                    errors.append(f'{inf} / {tense} / {PERS[p]} : Fala « {form} », UniMorph {sorted(ref)}')
        ref = um[inf].get('V.PTCP;MASC;SG;PST')
        if ref and v['participle'] not in ref and inf not in ('abrir',):
            errors.append(f'{inf} / participe : Fala « {v["participle"]} », UniMorph {sorted(ref)}')
    return checked, errors
