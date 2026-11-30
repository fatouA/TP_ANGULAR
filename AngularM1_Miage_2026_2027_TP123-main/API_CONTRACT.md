# Contrat HTTP - TP1 et TP2

Base : `/api`. Sauf inscription et connexion, envoyer `Authorization: Bearer <token>`.

Le contrat HTTP ne dépend pas du choix de persistance : le backend fourni utilise Mongoose et MongoDB. MongoDB conserve les utilisateurs et métadonnées ; les octets des fichiers audio et des couvertures restent sur le disque du serveur.

| Méthode | Route | Requête | Réponse principale |
|---|---|---|---|
| GET | `/health` | - | `{ "status": "ok" }` |
| POST | `/auth/register` | `{name,email,password}` | `201 {token,user}` |
| POST | `/auth/login` | `{email,password}` | `200 {token,user}` |
| GET | `/users/me` | JWT | `200 User` |
| PUT | `/users/me` | `{name}` + JWT | `200 User` |
| GET | `/tracks?page=1&limit=5&search=blues&visibility=private` | JWT | `Page<Track>` des pistes du propriétaire, filtrée facultativement par titre et visibilité |
| GET | `/tracks/public?page=1&limit=5&search=blues&style=Afrobeats` | JWT | `Page<Track>` des pistes publiques, filtrée par titre et style |
| GET | `/tracks/favorites?page=1&limit=5` | JWT | `Page<Track>` des favoris publics du compte connecté |
| PUT | `/tracks/:id/favorite` | JWT | `{ "favorite": true }` (piste publique uniquement, idempotent) |
| DELETE | `/tracks/:id/favorite` | JWT | `{ "favorite": false }` |
| POST | `/tracks` | multipart : `audio`, `title`, `style` obligatoire, `country` facultatif, `visibility` facultatif, `cover` facultatif | `201 Track` |
| PATCH | `/tracks/:id/visibility` | `{visibility:"private"|"public"}` + JWT | `200 Track` (propriétaire uniquement) |
| GET | `/tracks/:id/audio` | JWT | flux audio (propriétaire, ou toute personne connectée si public) |
| GET | `/tracks/:id/download` | JWT | fichier audio en pièce jointe (propriétaire uniquement) |
| GET | `/tracks/:id/cover` | JWT | image de couverture (propriétaire, ou toute personne connectée si public) |
| DELETE | `/tracks/:id` | JWT | `204` (bonus) |

`Page<Track>` contient `items`, `page`, `limit`, `total` et `pages`. Le paramètre `search` est facultatif; s'il est fourni, la recherche partielle et insensible à la casse s'applique au titre avant la pagination. Sa longueur est limitée à 100 caractères. Le paramètre `style` est facultatif et filtre sur un style exact. Le pays est une information descriptive uniquement, jamais un filtre.

Les éléments de `/tracks/public` incluent `isFavorite` pour l'utilisateur connecté. Les favoris sont enregistrés en base dans une collection dédiée avec une contrainte d'unicité par utilisateur et piste. Seules les pistes publiques peuvent être ajoutées; celles rendues privées ou supprimées ne sont pas retournées par `/tracks/favorites`.

Sur `/tracks`, le paramètre facultatif `visibility` accepte `private` ou `public` et filtre les pistes du propriétaire avant pagination. Les anciennes pistes sans valeur stockée sont considérées privées.

L'upload audio utilise les champs multipart `audio`, `title`, `style`, `country` et `visibility`, ainsi que le champ image facultatif `cover`. Le style est requis (1 à 50 caractères), le pays est facultatif (80 caractères maximum) et la visibilité vaut `private` par défaut. Les anciennes pistes restent privées ; leur style manquant est exposé comme « Non renseigné ». Formats audio acceptés : MP3, WAV, OGG et M4A, 25 Mo maximum. Formats de couverture acceptés : JPEG, PNG et WebP, 5 Mo maximum. Les réponses `Track` exposent `coverMimeType` (ou `null` si aucune couverture); elles n'exposent jamais le nom de fichier privé stocké sur le serveur. Les pistes privées et leurs couvertures sont réservées au propriétaire. Les pistes publiques restent accessibles uniquement avec un JWT, et peuvent être consultées par tout utilisateur connecté. Supprimer une piste supprime aussi sa couverture éventuelle.

Erreurs courantes : `400` validation (fichier ou format incorrect), `401` authentification, `404` ressource ou couverture inconnue, `409` email déjà utilisé.
