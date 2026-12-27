# ⚡ Widget Linky

Affiche la consommation électrique de la maison dans un widget **iPhone**, **iPad** et sur le **bureau du Mac**.

Un seul script, `Linky.js`, à coller dans l'app [Scriptable](https://apps.apple.com/fr/app/scriptable/id1405459188). Les données du compteur Linky viennent d'Enedis, par l'intermédiaire de [Conso API](https://conso.boris.sh).

![Aperçu des trois tailles, avec des données d'exemple](apercu.png)

> Aperçu simulé avec des données d'exemple. Le grand widget a été validé sur iPhone avec les données réelles d'un compteur.

## Sommaire

- [Ce que montre le widget](#ce-que-montre-le-widget)
- [Prérequis](#prérequis)
- [Installation sur iPhone et iPad](#installation-sur-iphone-et-ipad)
- [Installation sur Mac](#installation-sur-mac)
- [Le menu du script](#le-menu-du-script)
- [Choisir son offre et son tarif](#choisir-son-offre-et-son-tarif)
- [Quand les données arrivent](#quand-les-données-arrivent)
- [Mettre à jour le script](#mettre-à-jour-le-script)
- [Dépannage](#dépannage)
- [Sécurité et vie privée](#sécurité-et-vie-privée)
- [Fonctionnement technique](#fonctionnement-technique)
- [Tests](#tests)
- [Limites et pistes](#limites-et-pistes)
- [Licence](#licence)

## Ce que montre le widget

| Taille | Contenu |
| --- | --- |
| Petit | Consommation de la veille, écart avec la moyenne des 7 jours précédents, coût, total et coût du mois |
| Moyen | La même chose, avec la puissance moyenne heure par heure |
| Grand | La même chose, avec la moyenne sur 7 jours, l'abonnement, le nom de l'offre et l'historique des 14 derniers jours |

- Sans courbe horaire, le widget moyen affiche les 7 derniers jours à la place.
- Le coût du jour est hors abonnement. Celui du mois comprend l'abonnement mensuel entier. Voir [le réglage du tarif](#choisir-son-offre-et-son-tarif).
- Si les données de la veille ne sont pas encore publiées, le titre « Hier » devient « Dernier relevé », avec la date.
- « (partiel) » à côté du mois signifie qu'il manque au moins un jour dans le total.

## Prérequis

1. Un compteur **Linky** et un compte client **Enedis**.
2. Un **token Conso API**, obtenu sur [conso.boris.sh](https://conso.boris.sh) après avoir donné son consentement à Enedis. Il est valable environ trois ans.
3. L'app **[Scriptable](https://apps.apple.com/fr/app/scriptable/id1405459188)** sur l'iPhone ou l'iPad.
4. Pour la courbe heure par heure : la **collecte horaire** activée dans l'espace client Enedis. Sans elle, les totaux par jour fonctionnent quand même.

## Installation sur iPhone et iPad

### 1. Créer le script

1. Ouvre [`Linky.js`](Linky.js) et copie **tout** son contenu.
2. Dans Scriptable, touche **+**, colle, puis renomme le script **Linky**.
3. Lance-le avec ▶.

### 2. Enregistrer le token

1. Colle le token dans le champ masqué, puis touche **Enregistrer**. Le presse-papiers est vidé juste après.
2. Le numéro de PRM (14 chiffres) est lu dans le token. S'il n'y figure pas, le script le demande. S'il y en a plusieurs, il propose de choisir le compteur.
3. Choisis ton offre d'électricité dans la liste, ou annule pour le faire plus tard.
4. Un aperçu du widget s'affiche.

### 3. Ajouter le widget

1. Appuie longuement sur une zone vide de l'écran d'accueil, puis touche **Modifier** > **Ajouter un widget**.
2. Cherche **Scriptable**, choisis la taille et ajoute-le.
3. Appuie longuement sur le widget, touche **Modifier le widget** et choisis **Linky** dans **Script**.

Sur un deuxième appareil, il faut en principe saisir de nouveau le token et le tarif : ils sont enregistrés sur chaque appareil.

## Installation sur Mac

Aucune app à installer : le Mac affiche les widgets de l'iPhone.

**Conditions** : iOS 17 ou plus récent, le même compte Apple sur les deux appareils, et l'iPhone à proximité du Mac ou sur le même réseau Wi-Fi.

1. Ouvre **Réglages Système** > **Bureau et Dock** > **Widgets** et active **Utiliser des widgets pour iPhone**.
2. Fais un clic droit sur le bureau, puis **Modifier les widgets**.
3. Cherche **Scriptable** et glisse la taille voulue sur le bureau.
4. Si le widget est vide, fais un clic droit dessus, choisis **Modifier le widget**, puis **Linky**.

## Le menu du script

Lancer le script dans Scriptable ouvre ce menu :

| Action | Effet |
| --- | --- |
| Aperçu petit, moyen, grand | Affiche le widget dans la taille choisie |
| Actualiser maintenant | Interroge Conso API sans attendre, une fois par minute au plus |
| Mon tarif | Choisit l'offre dans une liste, ou règle les prix à la main |
| Changer le token | Remplace le token et vide le cache |
| Tout effacer | Supprime le token, le PRM, le tarif et les consommations de l'appareil |

## Choisir son offre et son tarif

Le script le demande à la première installation. Pour en changer, ouvre **Mon tarif** dans le menu. Sans tarif, le widget affiche les kWh, sans coût et sur fond noir.

### Dans la liste

**Choisir mon offre dans la liste** ouvre trois listes à la suite :

1. le **fournisseur** (EDF, Engie, TotalEnergies, Octopus, Ekwateur, etc.) ;
2. l'**offre**, en Base ou en Heures pleines / creuses ;
3. la **puissance souscrite**, avec le prix de l'abonnement et du kWh.

En heures creuses, le script demande ensuite tes plages horaires, propres à chaque logement : elles figurent sur la facture. Le format `1H00-7H00 12H30-14H30` est accepté.

Il reste à choisir ce que deviennent les prix :

| Choix | Pour quelle offre | Effet |
| --- | --- | --- |
| Suivre les prix | Tarif réglementé ou offre indexée | Les prix et l'abonnement sont revérifiés chaque jour |
| Garder ces prix | Offre à prix fixe | Les prix ne bougent plus |

Compare toujours les prix proposés à ceux de ta facture : à offre égale, ils dépendent parfois de la date de signature.

### À la main

**Saisir un tarif Base** ou **Heures creuses** permet d'entrer des prix absents de la liste. Tous les prix sont **TTC**.

### Les couleurs du fournisseur

Le widget prend automatiquement les couleurs du fournisseur choisi.

![Le grand widget aux couleurs de chaque fournisseur](couleurs.png)

- Les teintes s'inspirent des logos. Elles sont parfois foncées pour que le texte reste lisible.
- Avec un tarif saisi à la main, la couleur dépend du début du **nom de l'offre** : « EDF… », « Engie… », etc.
- LLUM et les fournisseurs inconnus gardent le fond noir d'origine.
- Si l'iPhone ou le Mac affiche les widgets teintés ou en monochrome, le système remplace ces couleurs.

### D'où viennent les prix

Du catalogue collectif [linky-tic-offres](https://github.com/Marlboro62/linky-tic-offres). Les prix sont donnés à titre indicatif : seule la grille officielle du fournisseur fait foi.

Les offres Tempo, EJP, saisonnières et week-end ne sont pas proposées : leur prix dépend du jour, ce que le script ne calcule pas encore.

### Calcul du coût

- Le coût en heures creuses utilise la courbe de charge de chaque jour du mois. Le script la récupère par semaine.
- S'il manque la courbe de quelques jours, ils sont estimés avec la répartition des autres et le montant est précédé de « ≈ ». S'il en manque plus de la moitié, le coût du mois est masqué.
- Avec une courbe à l'heure, une plage qui commence à 22:30 coupe un point en deux : sa consommation est répartie au prorata.
- Si le prix change en cours de mois, tout le mois est calculé au dernier prix.

Le résultat est une bonne estimation, pas un montant de facture.

## Quand les données arrivent

Un Linky ne transmet pas sa consommation en direct : Enedis publie les données **de la veille, dans la matinée**, parfois plus tard.

| Situation | Prochain essai |
| --- | --- |
| Tout est à jour | Le lendemain, entre 6 h et 7 h 30 |
| Données de la veille pas encore publiées | Le matin entre 6 h et 7 h 30, puis toutes les 90 minutes |
| Courbe horaire manquante | 3 heures plus tard, puis le lendemain si l'on est après 15 h |
| Hors ligne | 20 minutes plus tard |
| Token refusé ou expiré, accès refusé | 12 heures plus tard |

Ces délais sont des minimums : c'est iOS qui décide du moment exact où un widget se réveille. Le cache évite les appels inutiles, car les quotas de Conso API sont partagés entre tous ses utilisateurs.

## Mettre à jour le script

1. Copie le nouveau contenu de [`Linky.js`](Linky.js).
2. Dans Scriptable, remplace **tout** le texte du script « Linky ».

Le token, le tarif et l'historique sont conservés. Le numéro de version s'affiche en haut du menu.

## Dépannage

| Message | Cause probable | Que faire |
| --- | --- | --- |
| À configurer, Token à renseigner | Aucun token sur cet appareil | Lancer le script dans Scriptable |
| Token refusé | Token faux, ou sans accès à ce PRM | Menu > Changer le token |
| Token expiré | Le token a dépassé sa durée de validité | Refaire le consentement sur [conso.boris.sh](https://conso.boris.sh) |
| Accès refusé par Enedis | Consentement retiré ou expiré | Vérifier le consentement |
| Pas de donnée Enedis | Rien de publié pour ce compteur | Attendre, ou vérifier la collecte dans l'espace client |
| Courbe horaire pas encore disponible | Collecte horaire récente ou inactive | Attendre le lendemain matin, sinon vérifier l'espace client |
| Hors ligne | Pas de réseau | Rien, le dernier relevé reste affiché |
| Trop d'appels, pause | Quota de Conso API atteint | Attendre |
| Service indisponible | Panne chez Conso API ou Enedis | Attendre |
| Requête refusée, Réponse inattendue | Le format de l'API a peut-être changé | Chercher une mise à jour du script |
| Trousseau verrouillé | iPhone pas encore déverrouillé | Déverrouiller l'iPhone |

Le widget est vide ? Vérifie que **Linky** est bien choisi dans **Modifier le widget**.

## Sécurité et vie privée

**Le token**
- Il est rangé dans le **trousseau**, avec le PRM. Il n'est jamais écrit dans le code, le cache, les journaux ou ce dépôt.
- Il n'est envoyé qu'à `https://conso.boris.sh`. Les redirections sont refusées, pour qu'il ne parte pas vers un autre serveur.

**Le catalogue des offres**
- Il est téléchargé depuis `raw.githubusercontent.com`, sans token, PRM ni consommation. Pour le suivi quotidien, seul le fichier du fournisseur est demandé.
- Il est tenu par des tiers : les prix hors bornes, ou qui doublent d'un coup, sont ignorés.

**Les données**
- Les consommations et le tarif restent sur l'appareil, hors iCloud Drive. Ils révèlent les habitudes de la maison : mieux vaut éviter de publier des captures.
- Toute donnée reçue ou relue du cache est contrôlée (format, dates, unités, bornes) avant d'être affichée.
- Le contenu des réponses d'erreur n'est ni affiché ni enregistré.

**Limites connues**
- Les scripts installés dans Scriptable partagent le même trousseau : n'y ajoute que des scripts de confiance.
- Conso API est un service tiers : il voit passer le token, le PRM et les consommations.
- Ne mets jamais ton token dans un fichier, une capture, un commit ou une issue. S'il a fuité, retire le consentement dans l'espace client Enedis.

## Fonctionnement technique

```mermaid
flowchart LR
    A[Compteur Linky] --> B[Enedis] --> C[Conso API]
    C -->|HTTPS| D[Linky.js dans Scriptable]
    H[Catalogue des offres] -->|HTTPS, sans token| D
    D <--> E[(Cache local)]
    D --> F[Widget iPhone et iPad]
    F --> G[Bureau du Mac]
```

**Appels à Conso API**, au format en vigueur depuis l'automne 2026 :

| Type | Période demandée | Unité |
| --- | --- | --- |
| `consommation_quotidienne` | 62 derniers jours | Wh |
| `courbe_de_charge_consommation` | Dernier jour publié, et les jours manquants du mois en heures creuses, 7 jours par appel | W |

- Paramètres : `pointId`, `dateDebut` (inclus) et `dateFin` (exclu).
- Les valeurs se trouvent dans `grandeur[].points` : `d` pour la date, `v` pour la valeur, `p` pour le pas (`PT30M`, `PT60M`).
- Chaque point de la courbe est daté à la **fin** de son intervalle. `00:30` couvre donc 00:00 à 00:30, et le `00:00` du lendemain clôt la journée.
- Une valeur absente n'est jamais comptée comme un zéro.
- Si Enedis refuse les 62 jours (compteur récent), le script réessaie avec 7 jours.
- Les dates sont calculées à l'heure de Paris.

**Fichiers du dépôt**

| Fichier | Rôle |
| --- | --- |
| `Linky.js` | Le script complet, à coller dans Scriptable |
| `apercu.png`, `couleurs.png` | Les images de ce README |
| `LICENSE` | La licence MIT |
| `tests/simulateur.js` | Une imitation de Scriptable pour Node.js |
| `tests/tests.js` | Les 63 tests |

## Tests

Avec Node.js, sans rien installer et sans réseau :

```sh
node tests/tests.js
```

Les tests couvrent les trois tailles avec et sans courbe, le token refusé, le mode hors ligne, les réponses anormales, un cache abîmé, les changements d'heure, les coûts, le choix de l'offre, le suivi des prix, la lisibilité de chaque couleur et la protection du token. Ils produisent `tests/rendus.html`, qui montre les widgets simulés dans un navigateur.

La simulation ne remplace pas un essai réel : polices, marges et réveils des widgets dépendent d'iOS.

## Limites et pistes

**Limites**
- Pas de consommation en direct.
- Pas de coût pour les offres Tempo, EJP, saisonnières et week-end.
- Le token et la collecte horaire Enedis ne durent que quelques années. Le grand widget prévient 60 jours avant la fin du token. Pense à renouveler la collecte horaire en même temps.

**Pistes**
- Offre Tempo, couleurs des jours et signal Ecowatt.
- Puissance en direct, avec un module branché sur la prise TIC du compteur.
- Plugin `homebridge-linky` pour l'app Maison.

## Crédits

Offres et prix : [Marlboro62 / linky-tic-offres](https://github.com/Marlboro62/linky-tic-offres), licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr), filtrés par le script. [Conso API et @bokub/linky](https://github.com/bokub/conso-api), par bokub. [Scriptable](https://scriptable.app), par Simon B. Støvring. Projet personnel, sans lien avec Enedis ni avec les fournisseurs cités.

## Licence

Le code est publié sous [licence MIT](LICENSE) : tu peux l'utiliser, le modifier et le partager librement, à condition de conserver la mention de licence. Il est fourni sans garantie.

Le catalogue des offres n'est pas inclus dans ce dépôt et garde sa propre licence, CC BY 4.0. Les noms des fournisseurs appartiennent à leurs propriétaires.
