# Pack « faux amis » : mots portugais (Portugal) qui ressemblent à un mot français
# mais veulent dire autre chose. Même format que vocab_base.BASE.
# La note commence toujours par « Faux ami » : l'app l'affiche alors en avertissement.
V = 'verbe'; N = 'nom'; A = 'adjectif'
FA = 'faux amis'

FAUX = [
('fa.puxar', 'Tirer (vers soi)', 'puxar', V, 'A1', [FA, 'ville'], 'Para abrir, puxa a porta.', 'Pour ouvrir, tire la porte.', 'puxa', [], 'Faux ami : « puxar » veut dire TIRER, pas pousser. Sur les portes : « Puxe » = tirez.'),
('fa.empurrar', 'Pousser', 'empurrar', V, 'A1', [FA, 'ville'], 'Empurra a porta com força.', 'Pousse fort la porte.', 'Empurra', [], 'Faux ami (piège inverse) : pousser = empurrar. Sur les portes : « Empurre » = poussez.'),
('fa.esquisito', 'Bizarre', 'esquisito', A, 'A2', [FA, 'adjectifs'], 'Este queijo tem um sabor esquisito.', 'Ce fromage a un goût bizarre.', 'esquisito', ['estranho'], 'Faux ami : « esquisito » = bizarre, pas exquis (exquis = delicioso).'),
('fa.apelido', 'Le nom de famille', 'o apelido', N, 'A1', [FA, 'famille'], 'Qual é o teu apelido?', 'Quel est ton nom de famille ?', 'apelido', [], 'Faux ami : au Portugal, « apelido » = nom de famille. Un surnom = uma alcunha.'),
('fa.atender', 'Répondre (au téléphone), servir (un client)', 'atender', V, 'A2', [FA, 'verbes essentiels'], 'Podes atender o telefone?', 'Tu peux répondre au téléphone ?', 'atender', [], 'Faux ami : « atender » = répondre / servir. Attendre = esperar.'),
('fa.balcao', 'Le comptoir, le guichet', 'o balcão', N, 'A2', [FA, 'ville'], 'Paga-se ao balcão.', 'On paie au comptoir.', 'balcão', [], 'Faux ami : « balcão » = comptoir. Un balcon = uma varanda.'),
('fa.talho', 'La boucherie', 'o talho', N, 'A2', [FA, 'nourriture'], 'Comprei carne no talho.', 'J’ai acheté de la viande à la boucherie.', 'talho', [], 'Faux ami : « talho » = boucherie (au Portugal). La taille = o tamanho.'),
('fa.presunto', 'Le jambon cru', 'o presunto', N, 'A1', [FA, 'nourriture'], 'Uma sandes de presunto, se faz favor.', 'Un sandwich au jambon cru, s’il vous plaît.', 'presunto', [], 'Faux ami : « presunto » = jambon cru, rien à voir avec « présumé ». Jambon cuit = fiambre.'),
('fa.salsa', 'Le persil', 'a salsa', N, 'A2', [FA, 'nourriture'], 'Põe um pouco de salsa na sopa.', 'Mets un peu de persil dans la soupe.', 'salsa', [], 'Faux ami : « salsa » = persil. La sauce = o molho.'),
('fa.garrafa', 'La bouteille', 'a garrafa', N, 'A1', [FA, 'nourriture'], 'Uma garrafa de água, se faz favor.', 'Une bouteille d’eau, s’il vous plaît.', 'garrafa', [], 'Faux ami : « garrafa » = bouteille. Une carafe = um jarro.'),
('fa.vaga', 'La place libre', 'a vaga', N, 'A2', [FA, 'voyage'], 'Ainda há vagas no hotel?', 'Il reste des chambres libres à l’hôtel ?', 'vagas', [], 'Faux ami : « vaga » = place libre (poste, chambre, parking). Une vague = uma onda.'),
('fa.carta', 'La lettre (courrier)', 'a carta', N, 'A1', [FA, 'ville'], 'Recebi uma carta do banco.', 'J’ai reçu une lettre de la banque.', 'carta', [], 'Faux ami : « carta » = lettre. Une carte = um cartão (bancaire), um mapa (géographique), a ementa (au restaurant).'),
('fa.pasta', 'Le cartable, le dossier', 'a pasta', N, 'A2', [FA, 'travail'], 'Pus os papéis na pasta.', 'J’ai mis les papiers dans le dossier.', 'pasta', [], 'Faux ami : « pasta » = cartable, porte-documents ou dossier (aussi sur l’ordinateur). Les pâtes = a massa.'),
('fa.ordenado', 'Le salaire', 'o ordenado', N, 'A2', [FA, 'travail'], 'Recebo o ordenado no fim do mês.', 'Je touche mon salaire à la fin du mois.', 'ordenado', ['o salário'], 'Faux ami : au Portugal, « o ordenado » = le salaire (synonyme : o salário).'),
('fa.reparar', 'Remarquer', 'reparar', V, 'A2', [FA, 'verbes essentiels'], 'Reparaste no café novo?', 'Tu as remarqué le nouveau café ?', 'Reparaste', ['reparar em'], 'Faux ami : remarquer, avec « em » (reparaste no café?). Réparer se dit plutôt arranjar.'),
('fa.fato', 'Le costume (vêtement)', 'o fato', N, 'A2', [FA, 'vêtements'], 'Ele levou um fato ao casamento.', 'Il a mis un costume pour le mariage.', 'fato', [], 'Faux ami : au Portugal, « fato » = costume. En fait = de facto. Maillot de bain = fato de banho.'),
('fa.propina', 'Les frais de scolarité', 'a propina', N, 'B1', [FA, 'travail'], 'A propina da faculdade é cara.', 'Les frais d’inscription de la fac sont chers.', 'propina', [], 'Faux ami : au Portugal, « propina » = frais d’inscription. Un pourboire = uma gorjeta.'),
]
