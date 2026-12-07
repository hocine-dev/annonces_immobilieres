export const sources = {
  dvf: { label: 'Données DVF · DGFiP', href: 'https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees/' },
  notaires: { label: 'Méthode des Notaires de France', href: 'https://www.immobilier.notaires.fr/fr/articles/conseils-et-actualites/achat-vente/expert-en-evaluation-immobiliere-methode-devaluation-immobiliere' },
  rent: { label: 'Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin', href: 'https://www.ecologie.gouv.fr/politiques-publiques/carte-loyers' },
  lease: { label: 'Bail vide et meublé · Service Public', href: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1165' },
  regulation: { label: 'Règles de fixation du loyer · Service Public', href: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1310' },
  notice: { label: 'Préavis du locataire · Service Public', href: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1168' },
} as const

export type KnowledgeSource = keyof typeof sources

export const rentalKnowledge = [
  {
    matches: /\b(?:encadrement|plafond (?:du |de )?loyer|loyer (?:de reference|maximum|majore)|zone tendue|fixer librement (?:le|mon|un) loyer|regles pour fixer (?:le|mon|un) loyer|augmenter (?:le|mon) loyer|revision du loyer)\b/,
    answer: 'Le loyer de marché est un repère. Pour fixer le montant d’un bail, les règles dépendent de la commune et de la situation du logement. Certaines communes appliquent un plafond de loyer de base. La fiche officielle permet de vérifier les règles applicables avant de fixer le montant.',
    source: 'regulation',
  },
  {
    matches: /\b(?:preavis|donner (?:mon|son) conge|resilier (?:le|mon) bail)\b/,
    answer: 'Si vous êtes locataire, le préavis est généralement d’un mois en meublé et de trois mois en location vide. En location vide, il peut être ramené à un mois dans certains cas, notamment en zone tendue. La fiche officielle détaille les conditions et la démarche.',
    source: 'notice',
  },
  {
    matches: /\b(?:depot de garantie|montant (?:de la )?caution|combien (?:de|pour la|pour une) caution|quelle? est la caution)\b/,
    answer: 'Si vous parlez de la somme versée au début du bail, le dépôt de garantie est plafonné à un mois de loyer hors charges pour un logement vide et à deux mois pour un meublé. Le bail mobilité suit des règles différentes et ne prévoit pas de dépôt de garantie.',
    source: 'lease',
  },
  {
    matches: /\b(?:duree (?:du |d'un )?bail|combien (?:dure|de temps dure) (?:un|le) bail|(?:difference|choisir|avantages?)\b.*\b(?:meuble|non meuble|vide)|bail meuble ou vide)\b/,
    answer: 'Pour une résidence principale, un bail vide dure en général au moins trois ans si le bailleur est un particulier. En meublé, la durée ordinaire est d’un an, avec des durées spécifiques pour le bail étudiant et le bail mobilité. Le mobilier exigé, le dépôt de garantie et le préavis diffèrent également.',
    source: 'lease',
  },
] satisfies { matches: RegExp; answer: string; source: KnowledgeSource }[]

export const rentalMethod = 'Pour le loyer, j’utilise la Carte des loyers du ministère du Logement. Elle estime le prix des annonces, charges comprises, pour des logements non meublés. Quand les annonces locales sont trop peu nombreuses, le modèle s’appuie sur un groupe de communes comparables.'

export const knowledge = [
  {
    intent: 'methode',
    matches: /\b(?:dvf|donnees foncieres|ventes comparables|sources?|calcul(?:ez|e|er)?|methode|d'ou (?:vient|viennent|sort|sortent)|base(?:z|e|es|ent)? (?:sur|vous)|sur quoi|pourquoi ce montant|comment (?:arriv(?:ez|e)[ -]vous|estimer|estimez|evaluation))\b/,
    question: 'Comment calculez-vous le prix ?',
    answer: 'Je compare les ventes signées dans la commune, pour le même type de logement. Quand il y en a assez, je retiens les ventes de la même tranche de surface. La médiane donne le repère central et la fourchette couvre la moitié centrale des prix au m² retenus, ramenés à votre surface. La source est la base DVF de la DGFiP.',
  },
  {
    intent: 'prix',
    matches: /\b(?:prix (?:affiche|de mise en vente|d'annonce)|prix (?:signe|acte)|prix au m2|prix au metre carre|prix de vente ou)\b/,
    question: 'Prix affiché ou prix signé ?',
    answer: 'Je me base sur les montants des ventes enregistrées par la DGFiP. Un prix affiché dans une annonce peut évoluer avant la signature. Les ventes disponibles arrivent aussi avec un décalage de publication, donc je vous indique la période utilisée.',
  },
  {
    intent: 'travaux',
    matches: /\b(?:travaux|renovation|renove|dpe|passoire|energie|etage|ascenseur|terrasse|balcon|jardin|garage|parking|luminosite|exposition|charges|copropriete)\b/,
    question: 'Les travaux changent-ils le prix ?',
    answer: 'L’état du logement, le DPE et les prestations peuvent faire varier le prix à surface égale. Je les prends en note pour nuancer la lecture du résultat. Les ventes DVF utilisées ici ne me donnent pas assez de détails pour attribuer une prime ou une décote chiffrée à ces éléments.',
  },
  {
    intent: 'surface',
    matches: /\b(?:carrez|surface habitable|surface au sol|surface utile|surface du terrain|quelle surface)\b/,
    question: 'Quelle surface dois-je indiquer ?',
    answer: 'Indiquez la surface habitable du logement, en mètres carrés. Pour un appartement, la surface Carrez est un repère si c’est la seule mesure dont vous disposez. Gardez le terrain, la terrasse et le garage à part. La comparaison DVF utilise la surface réelle du bâti, qui peut différer de votre mesure.',
  },
  {
    intent: 'fiabilite',
    matches: /\b(?:fiable|fiabilite|exact(?:e|ement)?|garanti(?:e|r)?|marge d'erreur|incertitude|fourchette|officiel(?:le)?|expertise)\b/,
    question: 'La fourchette est-elle fiable ?',
    answer: 'La fourchette vous donne un ordre de grandeur fondé sur les ventes observées. Elle est plus utile lorsque les références sont nombreuses et de surfaces proches. Une visite, la rue et l’état réel du bien peuvent affiner le prix. La fourchette ne garantit pas le prix qui sera signé.',
  },
  {
    intent: 'couverture',
    matches: /\b(?:couverture|alsace|moselle|mayotte|combien de ventes|periode|recent(?:e|es|s)?|chiffres? (?:datent|date))\b/,
    question: 'De quand datent les ventes ?',
    answer: 'La source DVF est publiée par vagues, avec quelques mois de décalage. Chaque résultat affiche les dates des ventes retenues et leur nombre. L’Alsace, la Moselle et Mayotte ne sont pas couvertes par ce jeu de données.',
  },
  {
    intent: 'prevision',
    matches: /\b(?:va (?:monter|baisser|augmenter)|evolution (?:du marche|des prix)|prevoir|futur prix|attendre pour vendre)\b/,
    answer: 'Je peux situer votre bien à partir des ventes qui ont eu lieu. Pour décider du bon moment pour vendre, la tendance locale et les délais de vente sont aussi utiles. La fourchette ici repose sur les ventes observées et ne prédit pas leur évolution.',
  },
] as const
