# Phrases de la section Verbes : le temps se déduit d'un repère (ontem, todos os dias,
# antigamente…), jamais d'une étiquette de grammaire. Une phrase par verbe × temps × personne.
#
# FRAMES[verbe] = liste de cadres (complément pt, sens en français, options) :
#   t       temps couverts (P = présent, PS = passé, I = imparfait ; par défaut les trois)
#   etat    verbe d'état : au présent, repère « hoje em dia / agora » plutôt qu'une habitude
#   m       repères propres au cadre, par temps (remplacent ceux par défaut)
# « {a|b} » = accord : a au singulier (eu, tu, ele), b au pluriel (nós, eles).
# Pas de repère qui attire le pronom avant le verbe (já, sempre, também, não…) :
# les verbes pronominaux restent en enclise (levanto-me), comme à l'oral pt-PT.

import json
import os

P, PS, I = 'Présent', 'Passé (pretérito perfeito)', 'Imparfait'
# Structures de l'oral : auxiliaire au présent + infinitif (vou fazer, estou a fazer).
FP, EC = 'Futur proche (ir + infinitif)', 'En cours (estar a + infinitif)'
IMP, SF = 'Impératif', 'Subjonctif futur'
STRUCTURES = {FP: {'key': 'fp', 'aux': 'ir', 'link': ''}, EC: {'key': 'ea', 'aux': 'estar', 'link': 'a '}}
# Paliers : on avance par phrases utiles, pas par tableaux. Un palier s'ouvre seul, puis se mélange aux autres.
LEVELS = [
    {'name': 'Ce que tu fais', 'tenses': [P], 'ex': 'moro, trabalho, gosto'},
    {'name': 'Bientôt et en ce moment', 'tenses': [FP, EC], 'ex': 'vou fazer, estou a fazer'},
    {'name': 'Ce qui s’est passé', 'tenses': [PS], 'ex': 'fiz, fui, falámos'},
    {'name': 'Avant, et poliment', 'tenses': [I], 'ex': 'era, tinha, queria'},
    {'name': 'Demander à un ami', 'tenses': [IMP], 'ex': 'diz-me, fecha, senta-te'},
    {'name': 'Si, quand… plus tard', 'tenses': [SF], 'ex': 'se puderes, quando chegares'},
]
# Impératif « tu » : seulement les actions qu'on demande vraiment à quelqu'un.
IMP_NO = {'ter', 'conseguir', 'poder', 'querer', 'saber', 'perder', 'cair', 'parecer', 'achar', 'ganhar', 'sentir', 'chegar',
          'partir', 'reparar', 'mudar', 'precisar', 'morar', 'conhecer', 'gostar', 'preferir', 'estar', 'usar', 'preocupar', 'ir'}
# Après se / quando, le pronom passe avant le verbe (se te levantares) ; la principale répond.
SF_MAIN = ['aviso-te', 'avisa-me', 'avisa-me', 'avisamos-te', 'avisa-me']
SF_MARK = [('Se', 'Si'), ('Quando', 'Quand')]

# Sans « en cours » naturel (estar a ter de…) : en plus des verbes d'état.
NO_PROG = {'ter', 'conseguir', 'lembrar', 'reparar', 'mudar', 'achar', 'partir', 'ganhar', 'perceber', 'ir', 'vir', 'cair', 'sair', 'chegar', 'acordar', 'levantar', 'acabar', 'começar', 'perder', 'esquecer', 'receber', 'entrar', 'subir', 'descer', 'abrir', 'fechar', 'pagar', 'encontrar', 'ligar', 'apanhar'}
NO_FUT = {'ir'}
FUT_ETAT = {'estar', 'ser', 'precisar', 'poder'}  # verbes d'état qui se disent bien au futur proche  # « vou ir » ne se dit pas : amanhã vou à praia.

MARKERS = {
    P: [('Todos os dias', 'Tous les jours'), ('Normalmente', 'D’habitude'), ('Ao fim de semana', 'Le week-end')],
    'etat': [('Hoje em dia', 'De nos jours'), ('Agora', 'Maintenant')],
    FP: [('Amanhã', 'Demain'), ('Logo à noite', 'Ce soir'), ('No próximo fim de semana', 'Le week-end prochain')],
    EC: [('Neste momento', 'En ce moment même'), ('Agora mesmo', 'Là, maintenant')],
    PS: [('Ontem', 'Hier'), ('No sábado passado', 'Samedi dernier'), ('Ontem à noite', 'Hier soir'), ('Na semana passada', 'La semaine dernière')],
    I: [('Antigamente', 'Autrefois'), ('Naquela altura', 'À cette époque-là'), ('Dantes', 'Avant')],
}

PT_SUBJ = ['', '', 'ele ', '', 'eles ']
FR_SUBJ = ['je', 'tu', 'il', 'nous', 'ils']
CLITIC = ['me', 'te', 'se', 'nos', 'se']

_ALL = (P, PS, I)

FRAMES = {
    # Irréguliers : chaque temps travaillé doit avoir une phrase.
    'pôr': [('a mesa', 'mettre la table', {})],
    'fazer': [('o jantar', 'faire le dîner', {})],
    'querer': [('ir à praia', 'vouloir aller à la plage', {'t': (P, PS), 'etat': True}),
               ('um café, se faz favor', 'vouloir un café (poliment)', {'t': (I,), 'm': {I: [('Ao balcão', 'Au comptoir')]}})],
    'poder': [('sair mais cedo', 'pouvoir partir plus tôt', {'etat': True})],
    'ter': [('de trabalhar até tarde', 'devoir travailler tard', {})],
    'conseguir': [('dormir bem', 'réussir à bien dormir', {})],
    'trazer': [('o vinho', 'apporter le vin', {})],
    'ser': [('muito {pontual|pontuais}', 'être très ponctuel', {'etat': True})],
    'estar': [('em casa', 'être à la maison', {'etat': True})],
    'ir': [('à praia', 'aller à la plage', {})],
    'vir': [('de comboio', 'venir en train', {})],
    'saber': [('nadar', 'savoir nager', {'t': (P, I), 'etat': True}),
              ('a notícia', 'apprendre la nouvelle', {'t': (PS,)})],
    'dizer': [('a verdade', 'dire la vérité', {})],
    'dar': [('uma festa', 'faire une fête', {})],
    'ver': [('o jogo', 'regarder le match', {})],
    'sair': [('com os amigos', 'sortir avec les amis', {})],
    'ouvir': [('música', 'écouter de la musique', {})],
    'sentir': [('{cansado|cansados}', 'se sentir fatigué', {'etat': True})],
    'pedir': [('a conta', 'demander l’addition', {})],
    'perder': [('o comboio', 'rater le train', {})],
    'dormir': [('bem', 'bien dormir', {})],
    'conduzir': [('até ao trabalho', 'conduire jusqu’au travail', {})],
    'divertir': [('imenso', 's’amuser énormément', {})],
    'ler': [('o jornal', 'lire le journal', {})],
    'subir': [('as escadas', 'monter les escaliers', {})],
    'vestir': [('um casaco', 'mettre un manteau', {})],
    'cair': [('na rua', 'tomber dans la rue', {'m': {P: [('Às vezes', 'Parfois')]}})],
    'preferir': [('ficar em casa', 'préférer rester à la maison', {'etat': True})],
    # Réguliers : servent aux cartes « motif » (un verbe différent à chaque fois).
    'precisar': [('de ajuda', 'avoir besoin d’aide', {'etat': True})],
    'tentar': [('ligar à Ana', 'essayer d’appeler Ana', {})],
    'achar': [('o filme ótimo', 'trouver le film génial', {'t': (PS,)})],
    'esperar': [('pelo autocarro', 'attendre le bus', {})],
    'levar': [('o guarda-chuva', 'emporter le parapluie', {})],
    'tirar': [('fotografias', 'prendre des photos', {})],
    'deixar': [('o carro na garagem', 'laisser la voiture au garage', {})],
    'lembrar': [('do nome dela', 'se souvenir de son nom', {'t': (PS, I)})],
    'esquecer': [('as chaves', 'oublier les clés', {})],
    'falar': [('com a vizinha', 'parler avec la voisine', {})],
    'gostar': [('de peixe', 'aimer le poisson', {'t': (P,), 'etat': True}),
               ('de marcar uma mesa', 'aimer réserver une table (poliment)', {'t': (I,), 'm': {I: [('Ao telefone', 'Au téléphone')]}}),
               ('do jantar', 'aimer le dîner', {'t': (PS,)})],
    'perceber': [('a pergunta', 'comprendre la question', {})],
    'ficar': [('em casa', 'rester à la maison', {})],
    'chegar': [('{atrasado|atrasados}', 'arriver en retard', {})],
    'voltar': [('tarde para casa', 'rentrer tard à la maison', {})],
    'começar': [('a trabalhar às nove', 'commencer à travailler à neuf heures', {})],
    'acabar': [('o trabalho cedo', 'finir le travail tôt', {})],
    'pensar': [('nas férias', 'penser aux vacances', {})],
    'encontrar': [('a Rita no café', 'retrouver Rita au café', {})],
    'perguntar': [('o caminho', 'demander le chemin', {})],
    'pagar': [('a conta', 'payer l’addition', {})],
    'comprar': [('pão', 'acheter du pain', {})],
    'trabalhar': [('em casa', 'travailler à la maison', {})],
    'estudar': [('português', 'étudier le portugais', {})],
    'morar': [('em Lisboa', 'habiter à Lisbonne', {'t': (P, I), 'etat': True})],
    'conhecer': [('toda a gente', 'connaître tout le monde', {'t': (P, I), 'etat': True}),
                 ('a Marta', 'faire la connaissance de Marta', {'t': (PS,)})],
    'parecer': [('{cansado|cansados}', 'avoir l’air fatigué', {'etat': True})],
    'ajudar': [('a vizinha', 'aider la voisine', {})],
    'ligar': [('à mãe', 'appeler maman', {})],
    'apanhar': [('o autocarro', 'prendre le bus', {})],
    'passar': [('o fim de semana em Sintra', 'passer le week-end à Sintra',
                {'m': {P: [('Normalmente', 'D’habitude')], PS: [('No mês passado', 'Le mois dernier')]}})],
    'jantar': [('fora', 'dîner dehors', {})],
    'almoçar': [('no escritório', 'déjeuner au bureau', {})],
    'beber': [('um café', 'boire un café', {})],
    'comer': [('sopa', 'manger de la soupe', {})],
    'acordar': [('cedo', 'se réveiller tôt', {})],
    'levantar': [('às sete', 'se lever à sept heures', {})],
    'abrir': [('a janela', 'ouvrir la fenêtre', {})],
    'fechar': [('a porta à chave', 'fermer la porte à clé', {})],
    'arranjar': [('a bicicleta', 'réparer le vélo', {})],
    'marcar': [('uma mesa', 'réserver une table', {})],
    'combinar': [('um jantar com amigos', 'prévoir un dîner entre amis', {})],
    'aproveitar': [('o sol', 'profiter du soleil', {})],
    'mudar': [('de casa', 'déménager', {'t': (PS,)})],
    'preocupar': [('com o trabalho', 's’inquiéter pour le travail', {'etat': True})],
    'escrever': [('à avó', 'écrire à mamie', {})],
    'jogar': [('futebol', 'jouer au foot', {})],
    'alugar': [('um carro', 'louer une voiture', {})],
    'ganhar': [('o jogo', 'gagner le match', {})],
    'andar': [('a pé', 'aller à pied', {})],
    'tomar': [('um duche', 'prendre une douche', {})],
    'vender': [('fruta no mercado', 'vendre des fruits au marché', {})],
    'lavar': [('a loiça', 'faire la vaisselle', {})],
    'cozinhar': [('para os amigos', 'cuisiner pour les amis', {})],
    'limpar': [('a casa', 'nettoyer la maison', {})],
    'entrar': [('pela porta de trás', 'entrer par la porte de derrière', {})],
    'descer': [('as escadas', 'descendre les escaliers', {})],
    'mostrar': [('a cidade aos amigos', 'montrer la ville aux amis', {})],
    'usar': [('óculos', 'porter des lunettes', {'etat': True})],
    'nadar': [('no mar', 'nager dans la mer', {})],
    'cantar': [('no duche', 'chanter sous la douche', {})],
    'dançar': [('a noite toda', 'danser toute la nuit', {})],
    'viajar': [('de comboio', 'voyager en train', {})],
    'explicar': [('a regra', 'expliquer la règle', {})],
    'aprender': [('palavras novas', 'apprendre des mots nouveaux', {})],
    'ensinar': [('francês', 'enseigner le français', {})],
    'responder': [('à mensagem', 'répondre au message', {})],
    'receber': [('uma encomenda', 'recevoir un colis', {})],
    'partir': [('um copo', 'casser un verre', {})],
    'mandar': [('uma mensagem', 'envoyer un message', {})],
    'procurar': [('casa', 'chercher un logement', {})],
    'puxar': [('a porta', 'tirer la porte', {})],
    'empurrar': [('a porta', 'pousser la porte', {})],
    'atender': [('o telefone', 'répondre au téléphone', {})],
    'reparar': [('num pormenor', 'remarquer un détail', {'t': (PS,)})],
}
# Sans phrase naturelle à toutes les personnes : chamar-se, acontecer, chover, alinhar.
# Autres situations pour les verbes les plus courants (présent, passé, imparfait) : la question
# entendue change d'une fois à l'autre, plutôt que toujours « faire le dîner ».
MORE = {
    'fazer': [('compras no mercado', 'faire les courses au marché'), ('desporto', 'faire du sport')],
    'ir': [('ao cinema', 'aller au cinéma'), ('ao supermercado', 'aller au supermarché')],
    'ter': [('aulas de português', 'avoir des cours de portugais')],
    'vir': [('a pé', 'venir à pied')],
    'dizer': [('olá aos vizinhos', 'dire bonjour aux voisins')],
    'ver': [('um filme', 'regarder un film'), ('os amigos', 'voir les amis')],
    'dar': [('um passeio', 'faire une promenade')],
    'sair': [('cedo de casa', 'partir tôt de la maison')],
    'trazer': [('o almoço de casa', 'apporter son déjeuner de la maison')],
    'pôr': [('a loiça na máquina', 'mettre la vaisselle dans la machine')],
    'pedir': [('um café', 'commander un café')],
    'perder': [('as chaves', 'perdre les clés')],
    'ler': [('um livro', 'lire un livre')],
    'ouvir': [('rádio no carro', 'écouter la radio dans la voiture')],
    'comer': [('peixe grelhado', 'manger du poisson grillé'), ('fora', 'manger dehors')],
    'beber': [('vinho ao jantar', 'boire du vin au dîner')],
    'falar': [('português com os colegas', 'parler portugais avec les collègues'), ('ao telefone', 'parler au téléphone')],
    'comprar': [('fruta no mercado', 'acheter des fruits au marché'), ('o jornal', 'acheter le journal')],
    'trabalhar': [('até tarde', 'travailler tard')],
    'estudar': [('à noite', 'étudier le soir')],
    'chegar': [('cedo ao trabalho', 'arriver tôt au travail')],
    'voltar': [('de autocarro', 'rentrer en bus')],
    'ligar': [('ao meu irmão', 'appeler mon frère')],
    'apanhar': [('o metro', 'prendre le métro')],
    'levar': [('os miúdos à escola', 'emmener les enfants à l’école')],
    'pagar': [('com cartão', 'payer par carte')],
    'encontrar': [('os amigos na esplanada', 'retrouver les amis en terrasse')],
    'jantar': [('em casa', 'dîner à la maison')],
    'almoçar': [('com os colegas', 'déjeuner avec les collègues')],
    'escrever': [('mensagens', 'écrire des messages')],
    'tomar': [('o pequeno-almoço', 'prendre le petit-déjeuner')],
    'lavar': [('o carro', 'laver la voiture')],
    'cozinhar': [('o almoço', 'cuisiner le déjeuner')],
    'jogar': [('às cartas', 'jouer aux cartes')],
    'andar': [('de bicicleta', 'faire du vélo')],
    'esperar': [('pelos amigos', 'attendre les amis')],
    'dormir': [('a sesta', 'faire la sieste')],
}
# Écoute éclair : la phrase sans repère de temps (Ele fez o jantar.), pour « eu », « ele » et « nós ».
BARE_PERSONS = (0, 2, 3)
BARE_SUBJ = ['Eu', 'Tu', 'Ele', 'Nós', 'Eles']


def _agree(s, p):
    out, i = '', 0
    while i < len(s):
        if s[i] == '{':
            j = s.index('}', i)
            a, b = s[i + 1:j].split('|')
            out += a if p < 3 else b
            i = j + 1
        else:
            out += s[i]
            i += 1
    return out


def _chunk(form, p, refl):
    """Forme + pronom en enclise (levantámo-nos : le -s de « nós » tombe)."""
    if not refl:
        return form
    if p == 3 and form.endswith('s'):
        return form[:-1] + '-nos'
    return f'{form}-{CLITIC[p]}'


with open(os.path.join(os.path.dirname(__file__), 'qa_fr.json'), encoding='utf-8') as _fh:
    QA_FR = json.load(_fh)


def _mark(text, chunk):
    """« Ontem fizeste o jantar? » → « [[Ontem]] **fizeste** o jantar? » (repère, verbe)."""
    i = text.find(chunk)
    assert i > 0, (text, chunk)
    return f'[[{text[:i]}]] **{chunk.strip()}**{text[i + len(chunk) - 1:]}'


def _qa(row, texts):
    """« Réponds » : la question vient de « tu » ou « vocês », on répond avec « eu » ou « nós »."""
    for p, asker in ((0, 1), (3, 4)):
        a_ph, me = row[asker], row[p]
        if not a_ph or not me:
            continue
        q = a_ph['pt'].replace(' eles ', ' vocês ')[:-1] + '?'
        said = a_ph['pt'].replace(f" {PT_SUBJ[asker]}{a_ph['ans']} ", f" {me['ans']} ", 1)
        me['q'] = q
        me['a'] = 'Sim, ' + said[0].lower() + said[1:]
        texts += [q, me['a']]
        # Bouton à garder appuyé : la même phrase en français, mêmes couleurs (repère, verbe).
        me['qc'] = _mark(q, f" {PT_SUBJ[asker].replace('eles', 'vocês')}{a_ph['ans']} ")
        me['ac'] = 'Sim, ' + _mark(me['a'][5:], f" {me['ans']} ")
        fr = QA_FR.get(q)
        if not fr and os.environ.get('QA_FR_SKIP'):
            continue
        assert fr, f'Traduction manquante pour « {q} » : lancer scripts/gen_qa_fr.py (voir son en-tête)'
        me['qf'], me['af'] = fr['q'], fr['a']


def _rows(v, inf, t, k, comp, gloss, marks, texts):
    """Une phrase par personne pour un temps : repère + forme + complément, et la question « Réponds »."""
    row = []
    for p, form in enumerate(v['tenses'][t]):
        m_pt, m_fr = marks[(p + k + len(inf)) % len(marks)]
        ans = _chunk(form, p, v['refl'])
        c = _agree(comp, p)
        pt = f'{m_pt} {PT_SUBJ[p]}{ans} {c}.'
        row.append({'pt': pt, 'ans': ans, 'cue': f'{m_fr}, {FR_SUBJ[p]}…', 'gloss': gloss})
        texts.append(pt)
    _qa(row, texts)
    return row


WHEN = {P: 'maintenant', EC: 'maintenant', PS: 'avant', I: 'avant', FP: 'bientot'}


def _bare(v, texts):
    """Écoute éclair : « Ele fez o jantar. » sans repère. Une forme identique dans deux moments
    différents (comemos = présent et passé) est écartée : on ne pourrait pas l'entendre."""
    ph = v['phrases']
    for t, when in WHEN.items():
        row = ph.get(t)
        # « Vou à praia » se comprend aussi comme « je vais aller » : pas assez net pour l'écoute.
        if not row or (v['inf'] == 'ir' and t == P):
            continue
        for p in BARE_PERSONS:
            r = row[p]
            if not r:
                continue
            clash = any(ph.get(o) and ph[o][p] and ph[o][p]['ans'] == r['ans'] and w2 != when for o, w2 in WHEN.items())
            if clash:
                continue
            i = r['pt'].find(f" {PT_SUBJ[p]}{r['ans']} ")
            assert i >= 0, (v['inf'], t, p, r['pt'])
            rest = r['pt'][i + 1 + len(PT_SUBJ[p]):]
            r['bare'] = f'{BARE_SUBJ[p]} {rest}'
            texts.append(r['bare'])


def build(verbs):
    """Ajoute v['phrases'][temps] = 5 phrases (une par personne). Renvoie les textes à vocaliser."""
    texts = []
    for inf, v in verbs.items():
        frames = FRAMES.get(inf)
        if not frames:
            assert v['kind'] != 'irrégulier', f'phrase manquante pour {inf}'
            continue
        out = {}
        for k, t in enumerate(_ALL):
            fr_t = [f for f in frames if t in f[2].get('t', _ALL)]
            if not fr_t:
                assert v['kind'] != 'irrégulier', f'phrase manquante : {inf}, {t}'
                continue
            comp, gloss, opt = fr_t[0]
            marks = opt.get('m', {}).get(t) or (MARKERS['etat'] if t == P and opt.get('etat') else MARKERS[t])
            out[t] = _rows(v, inf, t, k, comp, gloss, marks, texts)
        # Autres situations (mêmes repères) : seulement pour les verbes d'action.
        extra = {}
        if inf in MORE:
            base_opt = frames[0][2]
            assert not base_opt.get('etat') and 't' not in base_opt, inf
            for t in _ALL:
                k = _ALL.index(t)
                extra[t] = [_rows(v, inf, t, k + 1 + j, comp, gloss, MARKERS[t], texts) for j, (comp, gloss) in enumerate(MORE[inf])]
        # Structures : l'auxiliaire porte la personne, l'infinitif ne bouge pas (pronom après l'infinitif).
        base = next((f for f in frames if P in f[2].get('t', _ALL)), frames[0])
        comp, gloss, opt = base
        for t, st in STRUCTURES.items():
            if (t == FP and (inf in NO_FUT or (opt.get('etat') and inf not in FUT_ETAT))) or (t == EC and (inf in NO_PROG or opt.get('etat'))):
                continue
            aux = verbs[st['aux']]['tenses'][P]
            marks = MARKERS[t]
            row = []
            for p in range(5):
                m_pt, m_fr = marks[(p + len(inf)) % len(marks)]
                verb = inf + (f"-{CLITIC[p]}" if v['refl'] else '')
                ans = f"{aux[p]} {st['link']}{verb}"
                pt = f'{m_pt} {PT_SUBJ[p]}{ans} {_agree(comp, p)}.'
                row.append({'pt': pt, 'ans': ans, 'cue': f'{m_fr}, {FR_SUBJ[p]}…', 'gloss': gloss})
                texts.append(pt)
                texts.append(f"{['eu', 'tu', 'ele', 'nós', 'eles'][p]} {ans}")  # écoute : « ele vai fazer »
            _qa(row, texts)
            out[t] = row
        # Palier 5 : impératif « tu » (phrase sans repère : on s'adresse à quelqu'un).
        if inf not in IMP_NO and not (opt.get('etat') and inf != 'ser'):
            form = v['tenses'][IMP][1]
            ans = f'{form}-te' if v['refl'] else form
            c = _agree(comp, 1)
            pt = f'{ans[0].upper()}{ans[1:]} {c}' + ('!' if v['refl'] else ', por favor.')
            out[IMP] = [None, {'pt': pt, 'ans': ans, 'cue': 'Demande à un ami…', 'gloss': gloss}, None, None, None]
            texts.append(pt)
        # Palier 6 : subjonctif futur après se / quando (un futur, sans équivalent en français).
        row = []
        for p, form in enumerate(v['tenses'][SF]):
            m_pt, m_fr = SF_MARK[(p + len(inf)) % 2]
            ans = f'{CLITIC[p]} {form}' if v['refl'] else form
            subj = ['eu ', '', 'ele ', '', 'eles '][p]
            pt = f'{m_pt} {subj}{ans} {_agree(comp, p)}, {SF_MAIN[p]}.'
            cue_fr = f'{m_fr} {FR_SUBJ[p]}'.replace('Si il', 'S’il')
            row.append({'pt': pt, 'ans': ans, 'cue': f'{cue_fr}… (plus tard)', 'gloss': gloss})
            texts.append(pt)
        out[SF] = row
        v['phrases'] = out
        if extra:
            v['more'] = extra
        _bare(v, texts)
    return texts
