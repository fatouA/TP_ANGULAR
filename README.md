# AfroSound

## Présentation du projet
AfroSound est une application web de gestion de pistes audio réalisée dans le cadre des TP 4-5-6 du cours de Programmation Web. Elle s'inscrit dans la continuité du projet développé lors des TP 1-2-3 avec Angular, Express et MongoDB.

Le projet s'inspire de la richesse et de la diversité des musiques africaines, allant des sonorités traditionnelles aux styles plus contemporains comme l'Afrobeats, l'Amapiano ou encore le Coupé-décalé.

L'idée est de proposer un espace qui permet à chacun de constituer sa propre bibliothèque musicale, mais aussi de découvrir de nouveaux sons, de nouveaux styles et de partager ses découvertes avec les autres utilisateurs.

## Objectif du projet

L'objectif d'AfroSound est d'associer la gestion d'une bibliothèque musicale personnelle à la découverte des musiques africaines, tout en laissant à chaque utilisateur le contrôle de ses fichiers.

Contrairement à un réseau social, AfroSound privilégie le partage sélectif et la découverte musicale, sans système de commentaires ni de messagerie. Chaque utilisateur peut choisir de garder ses pistes privées ou de les rendre publiques, tout en conservant l'exclusivité de leur téléchargement.

Cette identité musicale se retrouve également dans les choix visuels de l'application, à travers des couleurs chaudes, une ambiance vintage et des illustrations inspirées de l'univers musical africain.

## Ce qui distingue AfroSound

- **Le choix du partage appartient au propriétaire.** Une piste est privée par
  défaut. Son propriétaire peut la rendre publique ou la repasser en privé.
- **Découvrir sans perdre le contrôle.** Les membres connectés peuvent
  rechercher les pistes publiques par titre et style, les parcourir des plus
  récentes aux plus anciennes et les écouter.
- **Écouter n’est pas télécharger.** Une piste publique peut être écoutée par
  les autres membres; seul son propriétaire peut télécharger ou supprimer le
  fichier.
- **Une sélection personnelle et persistante.** Le cœur ajoute une piste
  publique aux favoris du membre. La page « Mes favoris » permet ensuite de la
  retrouver et de l’écouter. Les favoris sont enregistrés dans MongoDB.
- **Des informations adaptées à la musique.** Chaque piste possède un titre et
  un style; le pays et la pochette sont facultatifs.
- **Une identité visuelle dédiée.** La palette chaude et les illustrations
  musicales donnent à l’application une identité AfroSound.

## Choix visuels et ergonomie

L'interface d'AfroSound s'inspire de l'univers musical africain, avec des couleurs chaudes et une ambiance vintage. Le fond de l'application et l'illustration de la bannière « Découvrir » ont été générés à l'aide de l'outil de génération d'images de Codex.

Les pistes de la page « Découvrir » sont présentées sous forme de cartes, avec le style musical et le pays affichés sous forme de pastilles, ainsi que le format et la taille du fichier.

Lors de l'ajout ou du retrait d'une piste des favoris, une notification contenant son titre permet de confirmer l'action effectuée.

## Parcours dans l’application

1. Créer un compte ou se connecter.
2. Ajouter un fichier audio avec son titre et son style, puis compléter
   éventuellement le pays et la pochette.
3. Garder la piste privée dans sa bibliothèque ou la rendre publique pour la
   partager.
4. Explorer « Découvrir », rechercher par titre ou style et écouter les pistes
   publiques.
5. Ajouter une piste aux favoris avec le bouton avec le cœur, puis la retrouver dans
   « Mes favoris ».

## Fonctionnalités

### Ma bibliothèque

- Envoi de fichiers audio avec progression et validation du format.
- Recherche par titre et filtres de visibilité : toutes, privées ou publiques.
- Écoute des pistes, modification de leur visibilité et suppression.
- Téléchargement réservé au propriétaire.

### Découvrir

- Liste paginée des pistes publiques, les plus récentes en premier.
- Recherche par titre et par style musical.
- Boutons de styles populaires pour filtrer rapidement.
- Écoute des pistes publiques par les membres connectés.
- Ajout ou retrait des favoris avec un message de confirmation.

### Mes favoris

- Liste personnelle enregistrée en base de données.
- Écoute et retrait d’une piste favorite.
- Les pistes privées ne sont pas proposées dans cette page.

### Profil et authentification

- Inscription et connexion.
- Profil utilisateur modifiable.
- Routes et requêtes protégées par authentification JWT.

## Technologies et stockage

| Partie | Technologies |
|---|---|
| Frontend | Angular, TypeScript, Angular Material |
| API | Node.js, Express |
| Persistance | MongoDB et Mongoose |
| Authentification | JSON Web Token (JWT) |


### Frontend

Angular et TypeScript structurent les pages, les modèles et les services HTTP.
Les routes privées sont protégées et un intercepteur transmet le jeton JWT aux
requêtes authentifiées.

### Backend

L'API Express gère l'authentification, les pistes, la visibilité, les
téléchargements et les favoris. Mongoose définit les modèles MongoDB et leurs
relations.

### Stockage

MongoDB conserve les utilisateurs, les métadonnées des pistes et les favoris.
Les octets audio et les pochettes sont conservés sur le disque du serveur. Les
noms internes de stockage ne sont pas exposés par l’API.

### Formats et limites

- Audio : MP3, WAV, OGG ou M4A, jusqu’à 25 Mo.
- Couverture facultative : JPEG, PNG ou WebP, jusqu’à 5 Mo.
- Pays facultatif; style musical requis.

## Lancer le projet en local

### Prérequis

- Node.js 22 ou plus récent et npm.
- Une instance MongoDB accessible.
- Un navigateur récent.

### 1. Démarrer le backend

Depuis la racine du dépôt :

```powershell
cd .\AngularM1_Miage_2026_2027_TP123-main\backend
Copy-Item .env.example .env
```

Si `backend/.env` existe déjà, ne le remplace pas. Configure `MONGODB_URI` et
`JWT_SECRET` dans ce fichier, puis démarre l’API :

```powershell
npm install
npm start
```

L’API écoute par défaut sur `http://localhost:3000`.

### 2. Démarrer le frontend

Dans un second terminal, depuis la racine du dépôt :

```powershell
cd .\AngularM1_Miage_2026_2027_TP123-main\frontend-starter
npm install
npm start
```

Ouvre ensuite `http://localhost:4200`.

> Ne publie jamais `backend/.env` et ne partage pas les secrets MongoDB ou JWT.

## Tests

Depuis `backend/` :

```powershell
npm test
```

Depuis `frontend-starter/` :

```powershell
npm test
npm run build 
```

Les tests backend vérifient notamment les schémas, les règles d’accès et la
protection des routes. Ils ne nécessitent pas de connexion à une vraie base
MongoDB. Les tests frontend vérifient les requêtes HTTP avec
`HttpTestingController`.

| Partie | Commande | Résultat |
|---|---|---|
| Backend | `npm test` dans `backend/` | 12 tests réussis |
| Frontend | `npm test` dans `frontend-starter/` | 10 tests réussis |
| Build frontend | `npm run build` dans `frontend-starter/` | Build réussi |

## Dépôt et démonstration

- **Dépôt GitHub** : <https://github.com/fatouA/TP_ANGULAR>
- **Vidéo de démonstration** : https://drive.google.com/file/d/16dC1VknYQHP-lwGhP9bfloWxjyE5vHJk/view?usp=drive_link

## Contrat de l’API

Les routes, paramètres et formats échangés sont détaillés dans le
[contrat de l’API](./AngularM1_Miage_2026_2027_TP123-main/API_CONTRACT.md).
