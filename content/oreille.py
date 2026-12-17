"""Oreille portugaise : ce qu'on entend vraiment en portugais du Portugal (pt-PT, Lisbonne).

Chaque entrée : (mot ou groupe écrit, ce qu'un francophone entend, règle). La transcription est
une aide pour l'oreille d'un francophone, pas de l'API : l'apostrophe marque une voyelle avalée,
l'accent la syllabe forte. Seules les entrées présentes dans une phrase d'exemple du catalogue
servent (contrôlé à la construction). Sources : rapport « Méthodes apprentissage langue pour Fala »
(réduction vocalique, HVPT : identification + explication explicite).
"""

RULES = {
    'E': 'e sans accent : avalé',
    'O': 'o sans accent : « ou »',
    'S': 's ou z en fin de syllabe : « ch »',
    'SJ': 's devant b, d, g, l, m, n, v : « j »',
    'EI': 'ei se dit « aï »',
    'EM': 'em en fin de mot : « aïn »',
    'Z': 's devant une voyelle : « z », les mots se collent',
}

EAR = [
    # e sans accent avalé (ou « i » en début de mot)
    ('semana', "s'mana", 'E'),
    ('telemóvel', "tl'móvèl", 'E'),
    ('depois', "d'poïch", 'E'),
    ('pequeno', "p'kénou", 'E'),
    ('desculpa', "d'chkoulpa", 'E'),
    ('desculpe', "d'chkoulp'", 'E'),
    ('hoje', "ôj'", 'E'),
    ('noite', "noït'", 'E'),
    ('tarde', "tard'", 'E'),
    ('sete', "sèt'", 'E'),
    ('doente', "douènt'", 'E'),
    ('preciso', "pr'sizou", 'E'),
    ('precisas', "pr'sizach", 'E'),
    ('percebi', "p'rs'bi", 'E'),
    ('bilhete', "bilhét'", 'E'),
    ('depende', "d'pènd'", 'E'),
    ('devagar', "d'vagar", 'E'),
    ('chegar', "ch'gar", 'E'),
    ('melhor', "m'lhór", 'E'),
    ('vinte', "vint'", 'E'),
    ('filme', "film'", 'E'),
    ('exame', "izam'", 'E'),
    ('telefone', "tl'fón'", 'E'),
    ('cidade', "sidad'", 'E'),
    ('reunião', "riounyãou", 'E'),
    ('repetir', "r'p'tir", 'E'),
    # o sans accent : « ou »
    ('obrigado', 'obrigadou', 'O'),
    ('português', 'pourtouguéch', 'O'),
    ('Portugal', 'pourtougal', 'O'),
    ('comer', 'coumér', 'O'),
    ('dormir', 'dourmir', 'O'),
    ('bocado', 'boucadou', 'O'),
    ('domingo', 'doumingou', 'O'),
    ('cedo', 'sédou', 'O'),
    ('contigo', 'contigou', 'O'),
    ('almoço', 'almôssou', 'O'),
    ('comboio', 'combóiou', 'O'),
    ('jogo', 'jôgou', 'O'),
    ('novo', 'nôvou', 'O'),
    ('trabalho', 'trabalhou', 'O'),
    ('futebol', "fout'ból", 'E'),
    # s final : « ch »
    ('mais', 'maïch', 'S'),
    ('três', 'trêch', 'S'),
    ('dez', 'dèch', 'S'),
    ('vez', 'vèch', 'S'),
    ('estás', 'chtach', 'S'),
    ('está', 'chtá', 'S'),
    ('estou', 'chtô', 'S'),
    ('isto', 'ichtou', 'S'),
    ('estação', 'chtassãou', 'S'),
    ('férias', 'fériach', 'S'),
    ('horas', 'órach', 'S'),
    ('anos', 'anouch', 'S'),
    ('euros', 'éourouch', 'S'),
    ('chaves', "chav'ch", 'S'),
    ('festa', 'fèchta', 'S'),
    ('gosto', 'góchtou', 'S'),
    # s devant consonne douce : « j »
    ('mesmo', 'méjmou', 'SJ'),
    ('Lisboa', 'lijbôa', 'SJ'),
    # ei : « aï »
    ('peixe', "païch'", 'EI'),
    ('queijo', 'kaïjou', 'EI'),
    ('cadeira', 'kadaïra', 'EI'),
    ('primeira', 'primaïra', 'EI'),
    ('deixei', 'daïchaï', 'EI'),
    ('fiquei', 'fikaï', 'EI'),
    ('comprei', 'compraï', 'EI'),
    ('dinheiro', 'dinhaïrou', 'EI'),
    ('sei', 'saï', 'EI'),
    # em final : « aïn »
    ('bem', 'baïn', 'EM'),
    ('tem', 'taïn', 'EM'),
    ('também', 'tambaïn', 'EM'),
    ('sem', 'saïn', 'EM'),
    ('alguém', 'algaïn', 'EM'),
    ('vem', 'vaïn', 'EM'),
    ('mensagem', 'mènsajaïn', 'EM'),
    ('ninguém', 'ningaïn', 'EM'),
    # s + voyelle : « z », les mots se collent
    ('as aulas', 'azaoulach', 'Z'),
    ('às oito', 'azoïtou', 'Z'),
    ('dois anos', 'doïzanouch', 'Z'),
    ('três anos', 'trêzanouch', 'Z'),
]


# Paires d'accent (étape 2 du plan « Élargir Fala à toute la langue », 17/12) : deux mots qui ne
# diffèrent que par la syllabe forte ou l'ouverture d'une voyelle. Les apprenants sont souvent
# « sourds » à l'accent tonique, et c'est l'entraînement sur l'accent qui aide le plus (Tavares
# 2024). Chaque entrée : (mot A, ce qu'on entend, sens), (mot B, ce qu'on entend, sens). La syllabe
# forte est en majuscules.
PAIRS = [
    (('fábrica', 'FÁ·bri·ca', 'usine'), ('fabrica', 'fa·BRI·ca', 'il fabrique')),
    (('público', 'POU·bli·cou', 'public'), ('publico', 'pou·BLI·cou', 'je publie')),
    (('dúvida', 'DOU·vi·da', 'doute'), ('duvida', 'dou·VI·da', 'il doute')),
    (('número', 'NOU·m’rou', 'numéro'), ('numero', 'nou·MÉ·rou', 'je numérote')),
    (('sábia', 'SA·bia', 'savante'), ('sabia', 'sa·BI·a', 'je savais')),
    (('secretária', 's’cr’·TA·ria', 'bureau, secrétaire'), ('secretaria', 's’cr’ta·RI·a', 'secrétariat')),
    (('país', 'pa·ICH', 'pays'), ('pais', 'PAÏCH', 'parents')),
    (('está', 'ch·TÁ', 'il est'), ('esta', 'ÈCH·ta', 'cette')),
    (('avó', 'a·VÓ (o ouvert)', 'grand-mère'), ('avô', 'a·VÔ (o fermé)', 'grand-père')),
    (('pôde', 'PÔ·d’ (o fermé)', 'il a pu'), ('pode', 'PÓ·d’ (o ouvert)', 'il peut')),
    (('falámos', 'fa·LÁ·mouch (a ouvert)', 'nous avons parlé'), ('falamos', 'fa·LÂ·mouch (a fermé)', 'nous parlons')),
]
