# Architecture

## Vue d'ensemble

```mermaid
flowchart LR
    mobile["Mobile (sportif)<br/>React Native + Expo<br/>port 8081"]
    admin["Admin<br/>React + Vite<br/>port 5173"]
    api["API<br/>FastAPI (Python)<br/>port 8000"]
    db[("MongoDB<br/>port 27017")]
    me["mongo-express<br/>port 8082"]

    mobile -- "HTTP / JSON" --> api
    admin -- "HTTP / JSON" --> api
    api -- "Beanie (ODM)" --> db
    me --> db
```

Chaque bloc du schéma est un conteneur Docker, déclaré dans `docker-compose.yml`.

| Bloc | Techno | Dossier |
|---|---|---|
| API | FastAPI, Python 3.13 | `backend/` |
| Base de données | MongoDB 8 | aucun (conteneur `mongo`, données dans le volume `mongo-data`) |
| ODM (équivalent d'un ORM pour MongoDB) | Beanie : une classe Python correspond à une collection | `backend/app/models/` |
| Interface web de la base | mongo-express | aucun (conteneur `mongo-express`) |
| Admin | React, Vite, TypeScript, React Router | `admin/` |
| Mobile | React Native, Expo SDK 57, Expo Router | `mobile/` |

## Backend : quatre couches

Une requête traverse les dossiers de `backend/app/` dans cet ordre :

```mermaid
flowchart LR
    A["api/<br/>route"] --> S["services/<br/>règles métier"] --> C["crud/<br/>lecture / écriture"] --> M["models/<br/>collection"]
    SC["schemas/<br/>données reçues et renvoyées"] -.-> A
```

Ce découpage reprend celui du projet [fastapi_best_architecture](https://github.com/fastapi-practices/fastapi_best_architecture) :

| Rôle | Équivalent Java | Dossier | Contenu |
|---|---|---|---|
| view | controller | `api/` | Reçoit la requête HTTP, appelle le service, renvoie la réponse. Ne contient pas de logique. |
| data transmit | DTO | `schemas/` | Décrit les données que l'API reçoit et renvoie (classes Pydantic). Permet de ne jamais renvoyer `password_hash`. |
| business logic | service + impl | `services/` | Logique métier et règles de gestion (RG). En Python, un module de fonctions suffit : pas de couple interface + implémentation. |
| data access | DAO / mapper | `crud/` | Seul endroit qui lit et écrit dans MongoDB. |
| model | model / entity | `models/` | Les collections MongoDB (classes Beanie). |

Deux précisions pour ceux qui viennent de Java :

- **« mapper » désigne ici l'accès aux données**, au sens des *Mappers* de MyBatis (l'interface qui porte les requêtes SQL). C'est l'équivalent d'un DAO ou d'un *Repository* Spring. Il ne s'agit pas d'un convertisseur entité → DTO comme MapStruct.
- **La conversion entité → DTO se fait dans la route** (`api/`), en construisant le schéma de sortie à partir du modèle :
  ```python
  return ExerciseLogRead(**log.model_dump())   # entité (models) -> DTO (schemas)
  ```
  `crud/` ne manipule que des entités. La route décide de ce qu'elle expose, et c'est pour cela qu'un champ comme `password_hash` ne sort jamais de l'API.

Autres fichiers de `backend/app/` :

| Fichier | Rôle |
|---|---|
| `main.py` | Crée l'application, déclare les gestionnaires d'erreurs, branche les fichiers de routes |
| `config.py` | Lit les variables d'environnement |
| `database.py` | Connexion à MongoDB, initialisation de Beanie |
| `core/security.py` | `hash_password()`, `verify_password()` et les jetons JWT |
| `seed.py` | Données de départ |

Pour l'instant, seule la route `/health` existe. La marche à suivre pour en ajouter une est détaillée dans [PRISE-EN-MAIN.md](../PRISE-EN-MAIN.md), section 4.1.

## Fronts

```
admin/src/                         mobile/src/
├── main.tsx       démarrage       ├── app/            un fichier = un écran (Expo Router)
├── App.tsx        liste des pages │   ├── _layout.tsx mise en page commune
├── pages/         une page        │   └── index.tsx   écran d'accueil
├── components/    réutilisables   ├── components/     réutilisables
└── services/api.ts appels à l'API └── services/api.ts appels à l'API
```

`services/api.ts` est le seul endroit qui appelle l'API, dans chacun des deux fronts. Il :

- préfixe chaque chemin par l'URL de l'API (`VITE_API_URL` pour l'admin, `EXPO_PUBLIC_API_URL` pour le mobile) ;
- ajoute l'en-tête `Authorization: Bearer <jeton>` dès qu'un jeton a été fourni avec `setToken()` ;
- transforme une réponse en erreur (code 4xx ou 5xx) en `ApiError`, avec le message renvoyé par l'API dans `message` et le code HTTP dans `status`.

## Conventions de l'API

### Routes

- Ressources au pluriel, en kebab-case, sous le préfixe `/api` : `/api/exercise-logs`, `/api/objectives`, `/api/sport-activities/{id}`.
- `/health` reste à la racine : Docker et les fronts l'utilisent pour vérifier que l'API et la base répondent.
- La documentation interactive est générée automatiquement à partir du code : http://localhost:8000/docs

| Méthode | Usage | Code en cas de succès |
|---|---|---|
| `GET` | lire une ressource ou une liste | 200 |
| `POST` | créer | 201 |
| `PATCH` | modifier une partie des champs | 200 |
| `DELETE` | supprimer (ou archiver, pour les activités : RG8) | 204 |

### Format des réponses et des erreurs

On garde le format standard de FastAPI, sans enveloppe supplémentaire.

- Succès : l'objet ou la liste d'objets, en JSON.
- Erreur levée volontairement : `{"detail": "message lisible"}`. Dans un service :
  ```python
  raise HTTPException(status_code=404, detail="Activité introuvable.")
  ```
- Données invalides (champ manquant, mauvais type, RG2, RG3) : code 422, avec la liste des problèmes dans `detail`. FastAPI le fait automatiquement pour les données reçues. `main.py` fait de même quand un modèle refuse une valeur à l'intérieur d'un service.
- Erreur imprévue (bug) : code 500, `{"detail": "Erreur interne"}`. Le détail est écrit dans les logs : `docker compose logs backend`.

| Code | Signification |
|---|---|
| 200 | succès |
| 201 | ressource créée |
| 204 | succès, pas de contenu à renvoyer |
| 400 | requête incorrecte |
| 401 | utilisateur non connecté |
| 403 | action interdite (rôle insuffisant, compte désactivé) |
| 404 | ressource introuvable |
| 409 | conflit (e-mail déjà utilisé, objectifs qui se chevauchent) |
| 422 | données invalides |
| 500 | erreur interne |

### Nommage

| Où | Règle | Exemple |
|---|---|---|
| Python : variables, fonctions, fichiers | `snake_case` | `list_by_user()`, `exercise_log.py` |
| Python : classes | `PascalCase` | `ExerciseLog` |
| Fichiers de routes (`api/`) | nom de la ressource au pluriel | `api/exercise_logs.py` |
| Autres couches (`schemas/`, `services/`, `crud/`, `models/`) | nom de la ressource au singulier | `services/exercise_log.py` |
| Champs JSON et MongoDB | `snake_case` | `start_date` |
| Collections MongoDB | pluriel, `snake_case` | `exercise_logs` |
| TypeScript : variables, fonctions | `camelCase` | `getHealth()` |
| Composants React et leurs fichiers | `PascalCase` | `HomePage.tsx` |
| Écrans mobiles (`src/app/`) | minuscules, mots séparés par des tirets | `nouvelle-seance.tsx` |

### Variables d'environnement

- Le fichier `.env`, à la racine, contient les réglages propres à chaque machine. Il n'est jamais commité. Son modèle est `.env.example`.
- Le backend reçoit ses variables par `docker-compose.yml` (rubrique `environment`) et les lit dans `app/config.py`.
- Côté front, seules les variables préfixées sont lisibles : `VITE_` pour l'admin, `EXPO_PUBLIC_` pour le mobile. Leur valeur est intégrée au code envoyé au navigateur ou au téléphone : elles ne doivent jamais contenir de secret.
- Pour ajouter une variable :
  1. la documenter dans `.env.example` ;
  2. la transmettre au conteneur dans `docker-compose.yml` ;
  3. la déclarer dans `app/config.py` si c'est le backend qui la lit.

### Sécurité déjà prévue

- Les mots de passe ne sont jamais stockés, seulement leur empreinte (`users.hashed_password`, calculée par `app/core/security.py`).
- Le rôle de chaque compte est stocké dans `users.role` (`athlete` ou `admin`). Les routes d'administration devront le vérifier.
