#!/usr/bin/env python3
"""
Extrait du fichier UniMorph « por » (https://github.com/unimorph/por, CC BY-SA 3.0,
données issues du Wiktionnaire) les conjugaisons des verbes du vocabulaire de Fala.
Usage : python3 scripts/extract_unimorph.py chemin/vers/por
Écrit content/unimorph_por.tsv (lemme, forme, traits), versionné dans le dépôt
pour que la génération du contenu ne dépende pas du réseau.
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEEP = {'V;NFIN', 'V.PTCP;MASC;SG;PST', 'V.PTCP;PRS'}
MOODS = ('IND;PRS', 'IND;PST;PFV', 'IND;PST;IPFV', 'IND;FUT', 'COND', 'SBJV;PRS', 'SBJV;PST;IPFV', 'SBJV;FUT', 'IMP;POS', 'IMP;NEG', 'NFIN')


def wanted(feats: str) -> bool:
    if feats in KEEP:
        return True
    parts = feats.split(';')
    if parts[0] != 'V' or '2;PL' in feats:  # vós : plus utilisé
        return False
    return any(feats.endswith(m) for m in MOODS)


def main():
    src = sys.argv[1]
    vocab = json.load(open(os.path.join(ROOT, 'public', 'data', 'verbes.json'), encoding='utf-8'))['verbs']
    lemmas = set(vocab)
    rows = []
    with open(src, encoding='utf-8') as f:
        for line in f:
            p = line.rstrip('\n').split('\t')
            if len(p) == 3 and p[0] in lemmas and wanted(p[2]):
                rows.append(p)
    rows.sort()
    missing = lemmas - {r[0] for r in rows}
    with open(os.path.join(ROOT, 'content', 'unimorph_por.tsv'), 'w', encoding='utf-8') as f:
        f.write('# Extrait de UniMorph « por » — https://github.com/unimorph/por — licence CC BY-SA 3.0 (source : Wiktionnaire).\n')
        for r in rows:
            f.write('\t'.join(r) + '\n')
    print(f'{len(rows)} formes, {len(lemmas) - len(missing)} verbes ; absents : {sorted(missing)}')


if __name__ == '__main__':
    main()
