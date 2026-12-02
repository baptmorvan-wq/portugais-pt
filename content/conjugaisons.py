# Formes conjuguées des 17 verbes prioritaires, apprises dans des phrases.
# (verbe, temps, forme, sens en français, ex_pt, ex_fr, distracteurs imposés, note)
PRES = 'présent'
PERF = 'passé simple (pretérito perfeito)'
IMPF = 'imparfait'
FUT = 'futur proche (ir + infinitif)'
IMP = 'impératif'
COMP = 'passé composé portugais'
POL = 'imparfait de politesse'

# Verbe -> identifiant du mot de base (prérequis)
VERB_ITEM = {
    'ser': 'v.ser', 'estar': 'v.estar', 'ter': 'v.ter', 'fazer': 'v.fazer', 'ir': 'v.ir', 'vir': 'v.vir',
    'querer': 'v.querer', 'poder': 'v.poder', 'saber': 'v.saber', 'dizer': 'v.dizer', 'pôr': 'v.por',
    'dar': 'v.dar', 'ver': 'v.ver', 'ficar': 'v.ficar', 'precisar': 'v.precisarde', 'achar': 'v.acharque',
    'conseguir': 'v.conseguir',
}

PARADIGMS = {
    'ser': 'sou és é somos são fui foste foi fomos foram era eras era éramos eram',
    'estar': 'estou estás está estamos estão estive estiveste esteve estivemos estiveram estava estavas estava estávamos estavam',
    'ter': 'tenho tens tem temos têm tive tiveste teve tivemos tiveram tinha tinhas tinha tínhamos tinham',
    'fazer': 'faço fazes faz fazemos fazem fiz fizeste fez fizemos fizeram fazia fazias fazia fazíamos faziam',
    'ir': 'vou vais vai vamos vão fui foste foi fomos foram ia ias ia íamos iam',
    'vir': 'venho vens vem vimos vêm vim vieste veio viemos vieram vinha vinhas vinha vínhamos vinham',
    'querer': 'quero queres quer queremos querem quis quiseste quis quisemos quiseram queria querias queria queríamos queriam',
    'poder': 'posso podes pode podemos podem pude pudeste pôde pudemos puderam podia podias podia podíamos podiam',
    'saber': 'sei sabes sabe sabemos sabem soube soubeste soube soubemos souberam sabia sabias sabia sabíamos sabiam',
    'dizer': 'digo dizes diz dizemos dizem disse disseste disse dissemos disseram dizia dizias dizia dizíamos diziam',
    'pôr': 'ponho pões põe pomos põem pus puseste pôs pusemos puseram punha punhas punha púnhamos punham',
    'dar': 'dou dás dá damos dão dei deste deu demos deram dava davas dava dávamos davam',
    'ver': 'vejo vês vê vemos veem vi viste viu vimos viram via vias via víamos viam',
    'ficar': 'fico ficas fica ficamos ficam fiquei ficaste ficou ficámos ficaram ficava ficavas ficava ficávamos ficavam',
    'precisar': 'preciso precisas precisa precisamos precisam precisei precisaste precisou precisámos precisaram precisava precisavas precisava precisávamos precisavam',
    'achar': 'acho achas acha achamos acham achei achaste achou achámos acharam achava achavas achava achávamos achavam',
    'conseguir': 'consigo consegues consegue conseguimos conseguem consegui conseguiste conseguiu conseguimos conseguiram conseguia conseguias conseguia conseguíamos conseguiam',
}

F = [
# ser
('ser', PRES, 'Sou', 'je suis', 'Sou de Lyon, mas moro em Lisboa.', 'Je suis de Lyon, mais j’habite à Lisbonne.', ['Estou'], 'Ser pour l’origine, l’identité, la profession.'),
('ser', PRES, 'és', 'tu es', 'Tu és muito simpático!', 'Tu es très sympa !', ['estás'], None),
('ser', PRES, 'é', 'il / elle est', 'Ela é professora de matemática.', 'Elle est professeure de maths.', ['está', 'sou', 'és'], None),
('ser', PRES, 'são', 'ils / elles sont', 'Eles são do Porto.', 'Ils sont de Porto.', ['estão', 'somos', 'é'], None),
('ser', PERF, 'foi', 'c’était (moment précis)', 'Ontem foi o meu aniversário.', 'Hier, c’était mon anniversaire.', ['é', 'sou', 'fomos'], 'Pour un événement terminé : foi. Pour une description dans le passé : era.'),
('ser', IMPF, 'era', 'j’étais (description, habitude)', 'Quando era pequeno, morava no campo.', 'Quand j’étais petit, j’habitais à la campagne.', ['fui'], None),
# estar
('estar', PRES, 'Estou', 'je suis (lieu, état)', 'Estou em casa, queres vir?', 'Je suis à la maison, tu veux venir ?', ['Sou'], 'Estar pour un lieu ou un état passager.'),
('estar', PRES, 'estás', 'tu vas / tu es (état)', 'Olá! Como estás?', 'Salut ! Comment vas-tu ?', ['és'], None),
('estar', PRES, 'está', 'il fait / c’est (météo, état)', 'Hoje está muito calor.', 'Aujourd’hui il fait très chaud.', ['é', 'estão', 'estou'], None),
('estar', PRES, 'Estamos', 'nous sommes', 'Estamos à tua espera!', 'On t’attend !', ['Somos'], None),
('estar', PERF, 'Estive', 'j’ai été (quelque part)', 'Estive em Coimbra no fim de semana.', 'J’ai été à Coimbra ce week-end.', ['Estava'], None),
('estar', IMPF, 'Estava', 'j’étais en train de', 'Estava a dormir quando ligaste.', 'Je dormais quand tu as appelé.', ['Estive'], 'Estava a + infinitif = j’étais en train de.'),
# ter
('ter', PRES, 'Tenho', 'j’ai', 'Tenho vinte e cinco anos.', 'J’ai vingt-cinq ans.', ['Sou'], 'L’âge se dit avec ter.'),
('ter', PRES, 'Tens', 'tu as', 'Tens irmãos?', 'Tu as des frères et sœurs ?', ['Tem'], None),
('ter', PRES, 'tem', 'il / elle a', 'A casa tem dois quartos.', 'La maison a deux chambres.', ['têm'], None),
('ter', PRES, 'Temos', 'nous avons / on doit', 'Temos de ir embora.', 'On doit partir.', ['Tenho'], None),
('ter', PERF, 'Tive', 'j’ai eu', 'Tive um dia horrível.', 'J’ai eu une journée horrible.', ['Tinha'], None),
('ter', PERF, 'teve', 'il / elle a eu', 'Ela teve muita sorte.', 'Elle a eu beaucoup de chance.', ['tinha'], None),
('ter', IMPF, 'tinha', 'j’avais', 'Eu tinha um carro, mas vendi-o.', 'J’avais une voiture, mais je l’ai vendue.', ['tive'], None),
('ter', COMP, 'Tenho trabalhado', 'j’ai beaucoup travaillé (ces derniers temps)', 'Tenho trabalhado muito ultimamente.', 'J’ai beaucoup travaillé ces derniers temps.', ['Trabalhei', 'Trabalhava'], 'Au Portugal, ter + participe = action répétée jusqu’à maintenant. Pour une action ponctuelle : trabalhei.'),
# fazer
('fazer', PRES, 'Faço', 'je fais', 'Faço desporto três vezes por semana.', 'Je fais du sport trois fois par semaine.', [], 'Desporto (pt-PT) = sport. Au Brésil : esporte.'),
('fazer', PRES, 'fazes', 'tu fais', 'O que é que fazes na vida?', 'Qu’est-ce que tu fais dans la vie ?', [], None),
('fazer', PRES, 'Faz', 'il fait (météo)', 'Faz frio hoje.', 'Il fait froid aujourd’hui.', ['Fazes', 'Fiz', 'Faço'], 'On dit aussi « está frio ».'),
('fazer', PERF, 'Fiz', 'j’ai fait', 'Fiz o jantar para todos.', 'J’ai fait le dîner pour tout le monde.', [], None),
('fazer', PERF, 'fizeste', 'tu as fait', 'O que é que fizeste ontem?', 'Qu’est-ce que tu as fait hier ?', [], None),
('fazer', PERF, 'fez', 'il / elle a fait', 'O Rui fez anos ontem.', 'C’était l’anniversaire de Rui hier.', [], '« Fazer anos » = avoir son anniversaire.'),
('fazer', IMPF, 'fazia', 'je faisais', 'Antigamente fazia muito surf.', 'Avant, je faisais beaucoup de surf.', [], None),
# ir
('ir', PRES, 'Vou', 'je vais', 'Vou ao supermercado, precisas de alguma coisa?', 'Je vais au supermarché, tu as besoin de quelque chose ?', [], None),
('ir', PRES, 'Vais', 'tu vas', 'Vais sair hoje à noite?', 'Tu sors ce soir ?', [], None),
('ir', PRES, 'Vamos', 'allons-y / nous allons', 'Vamos embora!', 'On s’en va !', [], None),
('ir', PERF, 'fui', 'je suis allé(e)', 'Ontem fui ao cinema com a Marta.', 'Hier je suis allé au cinéma avec Marta.', ['ia', 'vou'], 'Fui = je suis allé ET j’ai été (ser). Le contexte fait la différence.'),
('ir', PERF, 'Foste', 'tu es allé(e)', 'Foste à festa do Miguel?', 'Tu es allé à la fête de Miguel ?', [], None),
('ir', PERF, 'fomos', 'nous sommes allés', 'Ontem fomos jantar a um restaurante novo.', 'Hier on est allés dîner dans un nouveau restaurant.', ['vamos', 'íamos'], None),
('ir', IMPF, 'ia', 'j’allais', 'Eu ia ligar-te agora mesmo!', 'J’allais t’appeler à l’instant !', ['fui'], None),
('ir', FUT, 'vou visitar', 'je vais rendre visite', 'Amanhã vou visitar os meus avós.', 'Demain je vais rendre visite à mes grands-parents.', ['visitei', 'visitava'], 'Pour parler du futur à l’oral : ir + infinitif.'),
('ir', FUT, 'Vamos ver', 'on va voir', 'Vamos ver o que acontece.', 'On va voir ce qui se passe.', ['Vimos', 'Víamos'], None),
('ir', IMP, 'Vai', 'vas-y', 'Vai lá, eu espero aqui.', 'Vas-y, j’attends ici.', ['Vais'], None),
# vir
('vir', PRES, 'Venho', 'je viens', 'Venho de França.', 'Je viens de France.', [], None),
('vir', PRES, 'vem', 'il / elle vient', 'O autocarro vem aí.', 'Le bus arrive.', [], None),
('vir', PRES, 'vêm', 'ils viennent', 'Os meus pais vêm cá no Natal.', 'Mes parents viennent ici à Noël.', ['vem'], 'Pluriel avec accent circonflexe : vêm (prononcé « vèiãi »).'),
('vir', PERF, 'Vim', 'je suis venu(e)', 'Vim de comboio.', 'Je suis venu en train.', [], None),
('vir', PERF, 'veio', 'il / elle est venu(e)', 'Ele não veio à aula.', 'Il n’est pas venu en cours.', [], None),
('vir', IMP, 'Vem', 'viens', 'Vem cá!', 'Viens ici !', ['Vens'], None),
# querer
('querer', PRES, 'Quero', 'je veux', 'Quero ir a Sintra este fim de semana.', 'Je veux aller à Sintra ce week-end.', [], None),
('querer', PRES, 'queres', 'tu veux', 'O que é que queres beber?', 'Qu’est-ce que tu veux boire ?', [], None),
('querer', PERF, 'quis', 'je n’ai pas voulu', 'Não quis incomodar.', 'Je n’ai pas voulu déranger.', ['quero', 'quiseste', 'quer'], None),
('querer', POL, 'Queria', 'je voudrais', 'Queria uma imperial, se faz favor.', 'Je voudrais une bière pression, s’il vous plaît.', ['Quero', 'Quis'], 'Au Portugal, l’imparfait sert à demander poliment.'),
# poder
('poder', PRES, 'Posso', 'je peux', 'Posso ajudar?', 'Je peux aider ?', [], None),
('poder', PRES, 'Pode', 'vous pouvez', 'Pode trazer a conta, se faz favor?', 'Vous pouvez apporter l’addition, s’il vous plaît ?', [], 'Au vouvoiement, le verbe est à la 3e personne.'),
('poder', PRES, 'podemos', 'nous pouvons', 'Se quiseres, podemos ir amanhã.', 'Si tu veux, on peut y aller demain.', [], None),
('poder', PERF, 'pude', 'je n’ai pas pu', 'Não pude ir à reunião.', 'Je n’ai pas pu aller à la réunion.', ['posso', 'pudeste', 'pode'], None),
('poder', POL, 'Podias', 'tu pourrais', 'Podias ajudar-me com isto?', 'Tu pourrais m’aider avec ça ?', ['Podes', 'Pudeste'], 'Demande polie.'),
# saber
('saber', PRES, 'sei', 'je sais', 'Não sei onde ele mora.', 'Je ne sais pas où il habite.', [], None),
('saber', PRES, 'sabe', 'il / elle sait', 'Ela sabe falar alemão.', 'Elle sait parler allemand.', [], None),
('saber', PERF, 'Soube', 'j’ai appris (une nouvelle)', 'Soube ontem que ele vai casar.', 'J’ai appris hier qu’il va se marier.', ['Sabia'], 'Au passé simple, saber = apprendre une nouvelle.'),
('saber', IMPF, 'sabia', 'je ne savais pas', 'Não sabia que eras vegetariano.', 'Je ne savais pas que tu étais végétarien.', ['soube'], None),
# dizer
('dizer', PRES, 'Digo', 'je (te) dis', 'Digo-te amanhã.', 'Je te dis demain.', [], None),
('dizer', PRES, 'diz', 'il / elle dit', 'Ele diz que está doente.', 'Il dit qu’il est malade.', [], None),
('dizer', PERF, 'disse', 'elle a dit', 'Ela disse que vinha.', 'Elle a dit qu’elle venait.', [], None),
('dizer', PERF, 'disseste', 'tu as dit', 'Desculpa, o que é que disseste?', 'Pardon, qu’est-ce que tu as dit ?', [], None),
('dizer', IMP, 'Diga', 'je vous écoute / dites', 'Diga, em que posso ajudar?', 'Je vous écoute, en quoi puis-je vous aider ?', ['Diz', 'Digo'], 'Formule typique au téléphone ou au comptoir.'),
# pôr
('pôr', PRES, 'ponho', 'je mets', 'Onde é que ponho isto?', 'Où est-ce que je mets ça ?', [], None),
('pôr', PRES, 'Pões', 'tu mets', 'Pões a mesa, por favor?', 'Tu mets la table, s’il te plaît ?', [], None),
('pôr', PERF, 'Pus', 'j’ai mis', 'Pus o leite no frigorífico.', 'J’ai mis le lait au frigo.', [], None),
('pôr', PERF, 'pôs', 'il / elle a mis', 'Quem pôs o meu livro aqui?', 'Qui a mis mon livre ici ?', [], 'Pôs (passé) avec accent, pos sans accent n’existe pas.'),
('pôr', IMP, 'Põe', 'mets', 'Põe música!', 'Mets de la musique !', ['Pões'], None),
# dar
('dar', PRES, 'Dou', 'je donne / je te ramène', 'Dou-te boleia até casa.', 'Je te ramène à la maison.', [], None),
('dar', PRES, 'Dá', 'c’est possible', 'Dá para ir a pé?', 'On peut y aller à pied ?', [], '« Dá para… » = c’est possible de…'),
('dar', PERF, 'Dei', 'j’ai donné', 'Dei-lhe os parabéns.', 'Je l’ai félicité.', [], '« Dar os parabéns » = féliciter / souhaiter bon anniversaire.'),
('dar', PERF, 'deu', 'ça n’a pas été possible', 'Desculpa, não deu para ir.', 'Désolé, je n’ai pas pu y aller.', [], None),
# ver
('ver', PRES, 'Vejo', 'je (te) vois', 'Vejo-te amanhã!', 'À demain !', [], 'Littéralement « je te vois demain ».'),
('ver', PRES, 'Vês', 'tu vois', 'Vês aquele prédio amarelo?', 'Tu vois cet immeuble jaune ?', [], None),
('ver', PERF, 'Vi', 'j’ai vu', 'Vi um filme ótimo ontem.', 'J’ai vu un super film hier.', [], None),
('ver', PERF, 'viu', 'quelqu’un a vu', 'Alguém viu o meu telemóvel?', 'Quelqu’un a vu mon portable ?', [], None),
('ver', IMP, 'Vê', 'fais attention / fais en sorte', 'Vê lá se chegas a horas!', 'Fais en sorte d’arriver à l’heure !', ['Vês'], '« Vê lá » = fais attention, fais en sorte.'),
# ficar
('ficar', PRES, 'fico', 'je reste', 'Hoje fico em casa.', 'Aujourd’hui je reste à la maison.', [], None),
('ficar', PRES, 'Ficas', 'tu restes', 'Ficas para jantar?', 'Tu restes dîner ?', [], None),
('ficar', PRES, 'fica', 'se trouve', 'O museu fica perto daqui.', 'Le musée se trouve près d’ici.', ['fico', 'ficou', 'ficas'], None),
('ficar', PERF, 'Fiquei', 'j’ai été (devenu)', 'Fiquei muito contente com a notícia.', 'J’ai été très content de la nouvelle.', ['Ficava'], None),
('ficar', PERF, 'Ficámos', 'nous sommes restés', 'Ficámos num hotel no centro.', 'On est restés dans un hôtel du centre.', ['Ficamos'], 'Au Portugal, le passé de nós prend un accent : ficámos (présent : ficamos).'),
('ficar', IMP, 'Fica', 'fais comme chez toi', 'Fica à vontade.', 'Fais comme chez toi.', ['Ficas'], None),
# precisar
('precisar', PRES, 'Precisas', 'tu as besoin', 'Precisas de alguma coisa?', 'Tu as besoin de quelque chose ?', [], None),
('precisar', PRES, 'precisa', 'il / elle a besoin', 'Ele precisa de descansar.', 'Il a besoin de se reposer.', [], None),
('precisar', PERF, 'Precisei', 'j’ai eu besoin', 'Precisei de ajuda para a mudança.', 'J’ai eu besoin d’aide pour le déménagement.', [], None),
('precisar', POL, 'Precisava', 'j’aurais besoin', 'Precisava de falar contigo.', 'J’aurais besoin de te parler.', ['Preciso', 'Precisei'], None),
# achar
('achar', PRES, 'achas', 'tu penses', 'O que é que achas?', 'Qu’en penses-tu ?', [], None),
('achar', PRES, 'acha', 'il / elle trouve', 'Ela acha que é tarde demais.', 'Elle trouve qu’il est trop tard.', [], None),
('achar', PERF, 'Achei', 'j’ai trouvé (avis)', 'Achei o filme muito chato.', 'J’ai trouvé le film très ennuyeux.', ['Achava'], None),
('achar', IMPF, 'achava', 'je pensais', 'Eu achava que ele era espanhol.', 'Je pensais qu’il était espagnol.', ['achei'], None),
# conseguir
('conseguir', PRES, 'Consegues', 'tu arrives à', 'Consegues ver o palco daí?', 'Tu arrives à voir la scène de là ?', [], None),
('conseguir', PRES, 'consegue', 'il / elle arrive à', 'Ela consegue sempre o que quer.', 'Elle obtient toujours ce qu’elle veut.', [], None),
('conseguir', PERF, 'consegui', 'j’ai réussi', 'Finalmente consegui o emprego!', 'J’ai enfin décroché le poste !', ['conseguia'], None),
('conseguir', PERF, 'Conseguiste', 'tu as réussi à', 'Conseguiste dormir?', 'Tu as réussi à dormir ?', [], None),
('conseguir', IMPF, 'conseguia', 'je n’arrivais pas', 'Antes não conseguia perceber nada.', 'Avant, je n’arrivais à rien comprendre.', ['consegui'], None),
]
