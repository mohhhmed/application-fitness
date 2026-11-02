# Prise en main du projet

Ce document explique comment lancer le projet sur ta machine, comment le code est organisé, dans quels fichiers travailler selon ta fonctionnalité, et comment ajouter une route, un champ, un écran ou une dépendance.

Documents complémentaires :

- [docs/architecture.md](docs/architecture.md) : organisation technique et conventions de l'API (routes, codes HTTP, nommage, variables d'environnement).
- [docs/database.md](docs/database.md) : les collections MongoDB, le détail de chaque champ et l'emplacement des règles de gestion.
- [README.md](README.md) : présentation du dépôt, commandes utiles, problèmes fréquents liés à Expo Go.

## Sommaire

1. [Installer et lancer le projet](#1-installer-et-lancer-le-projet)
2. [Organisation du code](#2-organisation-du-code)
3. [Qui travaille où](#3-qui-travaille-où)
4. [Marches à suivre](#4-marches-à-suivre)
5. [Ajouter une dépendance](#5-ajouter-une-dépendance)
6. [Travailler avec la base de données](#6-travailler-avec-la-base-de-données)
7. [Travailler avec Git](#7-travailler-avec-git)
8. [Problèmes fréquents](#8-problèmes-fréquents)

---

## 1. Installer et lancer le projet

Tout tourne dans Docker : l'API, la base de données, l'admin et le serveur de l'app mobile. Tu n'as besoin d'installer ni Python, ni Node, ni MongoDB.

### 1.1 Ce qu'il faut installer (une seule fois)

Sur ton ordinateur :

1. **Git** : https://git-scm.com/downloads
2. **Docker Desktop** : https://www.docker.com/products/docker-desktop/ (sous Windows, accepte l'option WSL 2 pendant l'installation).

Sur ton téléphone :

3. **Expo Go**, depuis l'App Store ou le Play Store.

Un compte Expo (gratuit) :

4. Crée-le sur https://expo.dev/signup et envoie ton nom d'utilisateur au responsable du projet. Il t'invitera dans l'organisation **chirontrackapp**. Accepte l'invitation reçue par e-mail.
5. Connecte-toi avec ce compte dans Expo Go, sur ton téléphone.

### 1.2 Récupérer le projet et le configurer (une seule fois)

```bash
git clone <url-du-depot>
cd application-fitness
cp .env.example .env
```

Sous Windows PowerShell, la dernière commande est `copy .env.example .env`.

Ouvre le fichier `.env` et remplis deux valeurs :

| Variable | Valeur | Comment la trouver |
|---|---|---|
| `HOST_IP` | l'adresse IP de ton ordinateur sur le Wi-Fi, par exemple `192.168.1.24` | Windows : `ipconfig`, ligne « Adresse IPv4 » de la carte Wi-Fi. macOS : `ipconfig getifaddr en0`. Linux : `hostname -I` |
| `EXPO_TOKEN` | ton jeton d'accès Expo | expo.dev, ton avatar, Account settings, Access tokens, Create token |

Les autres valeurs (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) peuvent rester telles quelles.

Le fichier `.env` est personnel : il n'est jamais commité et tu ne dois pas partager ton `EXPO_TOKEN`.

### 1.3 Lancer le projet (à chaque fois)

Démarre Docker Desktop, puis, à la racine du projet :

```bash
docker compose up --build
```

Le premier lancement télécharge les images et installe les dépendances : compte quelques minutes. Les suivants sont beaucoup plus rapides.

Au premier démarrage, l'API crée les collections et y insère des données de départ (voir [section 6](#6-travailler-avec-la-base-de-données)). Tu as donc tout de suite des données à afficher.

### 1.4 Vérifier que tout fonctionne

| Adresse | Ce que tu dois voir |
|---|---|
| http://localhost:8000/health | `{"status":"ok","database":"ok"}` : l'API répond et joint la base |
| http://localhost:8000/docs | la documentation interactive de l'API, où l'on peut tester chaque route |
| http://localhost:5173 | l'admin, qui affiche « API : ok · base de données : ok » |
| http://localhost:8082 | mongo-express, l'interface web de la base : ouvre la base `fitness` |

Pour l'app mobile :

1. Le téléphone et l'ordinateur doivent être sur le même réseau Wi-Fi.
2. Ouvre l'image `mobile/qr-code.png`, générée au démarrage. Le QR code affiché dans le terminal est souvent illisible.
3. Scanne-la : avec l'appareil photo sur iPhone, ou depuis Expo Go (« Scan QR code ») sur Android.
4. L'app affiche « API : ok · base de données : ok ».

### 1.5 Comptes de démonstration

Ils sont créés automatiquement et ne servent qu'au développement.

| Rôle | E-mail | Mot de passe |
|---|---|---|
| Administrateur | `admin@chirontrack.fr` | `admin12345` |
| Sportive (avec 3 séances et 1 objectif) | `lea.martin@demo.fr` | `demo12345` |

### 1.6 Pendant que tu codes

Chaque fichier enregistré est pris en compte sans relancer quoi que ce soit :

- l'API redémarre toute seule ;
- l'admin se met à jour dans le navigateur ;
- l'app se recharge sur le téléphone.

Commandes du quotidien :

```bash
docker compose up -d                  # lancer en arrière-plan
docker compose logs -f backend        # suivre les logs de l'API (remplace backend par admin, mobile, mongo)
docker compose down                   # tout arrêter
```

---

## 2. Organisation du code

```
application-fitness/
├── backend/                API (Python, FastAPI)
│   └── app/
│       ├── api/            routes : reçoivent les requêtes HTTP
│       ├── schemas/        format des données reçues et renvoyées par l'API
│       ├── services/       règles métier
│       ├── crud/           lecture et écriture dans MongoDB
│       ├── models/         collections MongoDB
│       ├── main.py         création de l'application, branchement des routes
│       ├── config.py       variables d'environnement
│       ├── database.py     connexion à MongoDB
│       ├── core/           security.py (mots de passe, JWT) et deps.py (utilisateur connecté, rôle admin)
│       └── seed.py         données de départ
├── admin/                  site d'administration (React)
│   └── src/
│       ├── App.tsx         liste des pages et de leur adresse
│       ├── pages/          une page par fichier
│       ├── components/     composants réutilisables
│       └── services/api.ts tous les appels à l'API
├── mobile/                 application du sportif (React Native, Expo)
│   └── src/
│       ├── app/            un écran par fichier, le nom du fichier donne l'adresse
│       ├── components/     composants réutilisables
│       └── services/api.ts tous les appels à l'API
├── docs/                   documentation technique
└── docker-compose.yml      description des conteneurs
```

### 2.1 Le trajet d'une requête

Prenons l'enregistrement d'une séance depuis le téléphone :

1. L'écran appelle une fonction de `mobile/src/services/api.ts`, qui envoie `POST /api/exercise-logs` à l'API.
2. Dans le backend, la route (`api/exercise_logs.py`) reçoit la requête. FastAPI vérifie que les données correspondent au schéma (`schemas/exercise_log.py`). Si ce n'est pas le cas, il répond 422 sans aller plus loin.
3. La route appelle le service (`services/exercise_log.py`), qui applique les règles de gestion.
4. Le service appelle le crud (`crud/exercise_log.py`), qui enregistre le document dans MongoDB à l'aide du modèle (`models/exercise_log.py`).
5. La réponse remonte dans l'autre sens jusqu'à l'écran.

Pourquoi séparer ainsi ? Chaque fichier n'a qu'un rôle, ce qui permet de savoir où chercher. Une règle de gestion est toujours dans `services/`. Une requête MongoDB est toujours dans `crud/`.

### 2.2 Ce qui existe déjà

| Élément | État |
|---|---|
| Les 4 collections (`users`, `sport_activities`, `exercise_logs`, `objectives`) | Créées, avec des données de départ. Détail dans [docs/database.md](docs/database.md) |
| Règles RG2 (séance pas dans le futur) et RG3 (fin d'objectif après le début) | Vérifiées par les modèles |
| Route `/health` | Fonctionne, appelée par l'admin et le mobile |
| Fonctions `hash_password()` et `verify_password()` | Dans `backend/app/core/security.py` (avec les jetons JWT) |
| Client HTTP des deux fronts (`services/api.ts`) | Prêt, avec l'envoi du jeton de session prévu |
| Routage des fronts | React Router (admin) et Expo Router (mobile), avec une page d'accueil chacun |

Aucune autre route n'existe : chaque équipe crée les siennes en suivant la [section 4.1](#41-ajouter-une-route-à-lapi).

---

## 3. Qui travaille où

### 3.1 Par fonctionnalité

Chaque fonctionnalité a ses propres fichiers dans chaque couche du backend. Le nom de base est indiqué dans la deuxième colonne : `exercise_log` veut dire `api/exercise_logs.py`, `schemas/exercise_log.py`, `services/exercise_log.py`, `crud/exercise_log.py`. Les modèles existent déjà.

| Fonctionnalité | Fichiers backend | Écrans mobile (maquettes Figma) | Pages admin |
|---|---|---|---|
| Authentification, compte, profil sportif | `user` (ou `auth` pour la connexion), et `core/security.py` | 01 Bienvenue, 02 Inscription, 03 Connexion, 04 Mot de passe oublié, 05 Profil sportif, 19 Profil et compte | |
| Activités | `sport_activity` | 06 Choix des activités, 12 Mes activités, 13 Créer une activité, 14 Détail d'une activité | 23 Catalogue |
| Séances | `exercise_log` | 07 Tableau de bord, 08 et 09 Nouvelle séance, 10 Journal, 11 Détail d'une séance | |
| Objectifs | `objective` | 15 Mes objectifs, 16 Nouvel objectif, 17 Détail d'un objectif, 18 Objectif en retard | |
| Administration | `admin` (routes `/api/admin/...`), en s'appuyant sur les services ci-dessus | | 20 Vue globale, 21 Utilisateurs, 22 Fiche utilisateur, 23 Catalogue |

Les fichiers d'écrans :

- **mobile** : un fichier par écran dans `mobile/src/app/` ;
- **admin** : un fichier par page dans `admin/src/pages/`, plus une ligne dans `admin/src/App.tsx`.

### 3.2 Par type de tâche

| Je veux | Fichiers à modifier | Marche à suivre |
|---|---|---|
| ajouter une route à l'API | `api/`, `schemas/`, `services/`, `crud/`, puis une ligne dans `main.py` | [4.1](#41-ajouter-une-route-à-lapi) |
| ajouter un champ à une collection | `models/<nom>.py`, et `schemas/<nom>.py` si l'API l'expose | [4.2](#42-ajouter-un-champ-à-une-collection) |
| ajouter une collection | un fichier dans `models/`, et une ligne dans `models/__init__.py` | [4.3](#43-ajouter-une-collection) |
| coder une règle de gestion | `services/<nom>.py` | [4.4](#44-coder-une-règle-de-gestion) |
| ajouter un écran mobile | un fichier dans `mobile/src/app/` | [4.5](#45-ajouter-un-écran-mobile) |
| ajouter une page admin | un fichier dans `admin/src/pages/`, et une ligne dans `admin/src/App.tsx` | [4.6](#46-ajouter-une-page-admin) |
| appeler l'API depuis un front | `services/api.ts` du front concerné | [4.7](#47-appeler-lapi-depuis-un-front) |
| ajouter des données de départ | `backend/app/seed.py` | [6](#6-travailler-avec-la-base-de-données) |
| ajouter une dépendance | dépend de la partie | [5](#5-ajouter-une-dépendance) |

### 3.3 Fichiers partagés

Quatre fichiers sont modifiés par tout le monde :

| Fichier | Ce qu'on y ajoute |
|---|---|
| `backend/app/main.py` | une ligne par fichier de routes |
| `backend/app/models/__init__.py` | une ligne par nouvelle collection |
| `admin/src/App.tsx` | une ligne par page |
| `services/api.ts` (admin et mobile) | les fonctions d'appel |

Dans ces fichiers, ajoute uniquement les lignes dont tu as besoin et ne réorganise pas le reste. Deux personnes qui ajoutent chacune une ligne provoquent au pire un conflit Git simple à résoudre. Une réorganisation en provoque beaucoup.

Dans `services/api.ts`, si ta fonctionnalité demande beaucoup de fonctions d'appel, tu peux les mettre dans un fichier à part (par exemple `services/exerciseLogs.ts`) qui importe `api` depuis `services/api.ts`.

---

## 4. Marches à suivre

### 4.1 Ajouter une route à l'API

L'exemple suivant crée deux routes pour les séances : lister les séances d'un utilisateur (`GET /api/exercise-logs`) et en enregistrer une (`POST /api/exercise-logs`). On écrit quatre fichiers, en partant de la base de données vers la route, puis on branche le tout.

**Étape 1. Le schéma : `backend/app/schemas/exercise_log.py`**

Il décrit ce que l'API reçoit et ce qu'elle renvoie. FastAPI s'en sert pour refuser automatiquement les données mal formées (code 422) et pour générer la documentation.

```python
from datetime import datetime

from beanie import PydanticObjectId
from pydantic import BaseModel

from app.models import RecordedMetric


class ExerciseLogCreate(BaseModel):
    """Ce que l'API reçoit pour créer une séance."""

    user_id: PydanticObjectId  # temporaire : viendra de l'utilisateur connecté une fois l'authentification en place
    activity_id: PydanticObjectId
    date: datetime
    difficulty: int | None = None
    note: str | None = None
    metrics: list[RecordedMetric] = []


class ExerciseLogRead(ExerciseLogCreate):
    """Ce que l'API renvoie : les mêmes champs, plus l'identifiant."""

    id: PydanticObjectId
```

**Étape 2. Le crud : `backend/app/crud/exercise_log.py`**

Il contient uniquement les lectures et écritures en base, sans aucune règle.

```python
from beanie import PydanticObjectId

from app.models import ExerciseLog


async def list_by_user(user_id: PydanticObjectId) -> list[ExerciseLog]:
    # Le signe moins devant le champ trie du plus récent au plus ancien
    return await ExerciseLog.find(ExerciseLog.user_id == user_id).sort(-ExerciseLog.date).to_list()


async def create(log: ExerciseLog) -> ExerciseLog:
    return await log.insert()
```

**Étape 3. Le service : `backend/app/services/exercise_log.py`**

C'est ici que vont les règles de gestion (voir [4.4](#44-coder-une-règle-de-gestion)). Dans cet exemple, il se contente de faire le lien avec le crud.

```python
from beanie import PydanticObjectId

from app.crud import exercise_log as crud
from app.models import ExerciseLog
from app.schemas.exercise_log import ExerciseLogCreate


async def get_user_logs(user_id: PydanticObjectId) -> list[ExerciseLog]:
    return await crud.list_by_user(user_id)


async def create_log(data: ExerciseLogCreate) -> ExerciseLog:
    log = ExerciseLog(**data.model_dump())  # le modèle vérifie RG2 à ce moment-là
    return await crud.create(log)
```

**Étape 4. La route : `backend/app/api/exercise_logs.py`**

Une route reste courte : elle reçoit les données, appelle le service et renvoie le résultat.

```python
from beanie import PydanticObjectId
from fastapi import APIRouter

from app.schemas.exercise_log import ExerciseLogCreate, ExerciseLogRead
from app.services import exercise_log as service

router = APIRouter(prefix="/api/exercise-logs", tags=["exercise-logs"])


@router.get("", response_model=list[ExerciseLogRead])
async def list_logs(user_id: PydanticObjectId) -> list[ExerciseLogRead]:
    """Séances d'un utilisateur, de la plus récente à la plus ancienne."""
    logs = await service.get_user_logs(user_id)
    return [ExerciseLogRead(**log.model_dump()) for log in logs]


@router.post("", response_model=ExerciseLogRead, status_code=201)
async def create_log(data: ExerciseLogCreate) -> ExerciseLogRead:
    """Enregistre une séance."""
    log = await service.create_log(data)
    return ExerciseLogRead(**log.model_dump())
```

Dans `list_logs`, `user_id` n'apparaît pas dans le chemin : FastAPI le lit donc dans l'adresse, sous la forme `?user_id=...`.

**Étape 5. Brancher la route dans `backend/app/main.py`**

Ajoute le nom du fichier dans l'import, et une ligne `include_router` en bas du fichier :

```python
from app.api import exercise_logs, health

...

app.include_router(health.router)
app.include_router(exercise_logs.router)
```

**Étape 6. Tester**

1. Ouvre http://localhost:8000/docs. La section « exercise-logs » apparaît avec les deux routes.
2. Récupère l'identifiant de la sportive de démo et celui d'une activité dans mongo-express (http://localhost:8082, base `fitness`, collections `users` et `sport_activities`). L'identifiant est la valeur de `_id`, sans `ObjectId(...)` autour.
3. Sur `POST /api/exercise-logs`, clique sur « Try it out », colle par exemple :
   ```json
   {
     "user_id": "<id de la sportive>",
     "activity_id": "<id d'une activité>",
     "date": "2026-10-10T08:00:00Z",
     "difficulty": 2,
     "metrics": [{ "name": "Distance", "value": 1500, "unit": "m" }]
   }
   ```
   puis « Execute ». La réponse doit avoir le code 201.
4. Recommence avec une date future : la réponse a le code 422 et le message « Une séance ne peut pas être datée dans le futur. » (RG2).

### 4.2 Ajouter un champ à une collection

Exemple : ajouter une icône aux activités.

1. Dans `backend/app/models/sport_activity.py`, ajoute le champ dans la classe :
   ```python
   icon: str | None = None  # nom de l'icône affichée dans l'app
   ```
   Donne toujours une valeur par défaut (`= None`, `= False`, `= []`…). Les documents déjà enregistrés n'ont pas ce champ : ils prendront cette valeur à la lecture.
2. Si l'API doit recevoir ou renvoyer ce champ, ajoute-le aussi dans les classes de `backend/app/schemas/sport_activity.py`.
3. Mets à jour le tableau de la collection dans [docs/database.md](docs/database.md).

Il n'y a pas de script de migration à écrire. MongoDB n'impose pas de structure : c'est la classe Python qui définit les champs.

Si tu ajoutes un champ **obligatoire** (sans valeur par défaut), la lecture des documents existants qui ne l'ont pas provoquera une erreur. Dans ce cas, mets à jour `seed.py`, préviens l'équipe, et chacun repart d'une base vide (voir [section 6](#6-travailler-avec-la-base-de-données)).

### 4.3 Ajouter une collection

1. Crée un fichier dans `backend/app/models/`, sur le modèle des fichiers existants :
   ```python
   from beanie import Document, PydanticObjectId


   class Reminder(Document):
       """Un rappel envoyé à un utilisateur. Collection « reminders »."""

       user_id: PydanticObjectId
       message: str

       class Settings:
           name = "reminders"  # nom de la collection dans MongoDB
   ```
2. Dans `backend/app/models/__init__.py`, importe la classe et ajoute-la dans la liste `ALL_MODELS`. Sans cela, Beanie ne la connaît pas.
3. Enregistre : l'API redémarre et crée la collection et ses index.
4. Ajoute la collection dans [docs/database.md](docs/database.md).

### 4.4 Coder une règle de gestion

Les règles de gestion se codent dans le service de la fonctionnalité. Pour refuser une action, on lève une `HTTPException` avec un code HTTP et un message compréhensible par l'utilisateur. Le front recevra `{"detail": "le message"}` et pourra l'afficher tel quel.

Exemple : RG4, « deux objectifs sur la même activité ne peuvent pas avoir de périodes qui se chevauchent ». Dans `backend/app/services/objective.py` :

```python
from fastapi import HTTPException

from app.models import Objective


async def check_no_overlap(user_id, activity_id, start_date, end_date) -> None:
    """RG4 : deux objectifs sur la même activité ne peuvent pas se chevaucher."""
    conflict = await Objective.find_one(
        Objective.user_id == user_id,
        Objective.activity_id == activity_id,
        Objective.start_date <= end_date,
        Objective.end_date >= start_date,
    )
    if conflict:
        raise HTTPException(
            status_code=409,
            detail=f"Période en conflit avec l'objectif « {conflict.name} ».",
        )
```

Le service de création d'un objectif appelle `check_no_overlap(...)` avant d'enregistrer. Pour rester dans le découpage en couches, la requête `Objective.find_one(...)` peut être déplacée dans `crud/objective.py`.

Quel code HTTP choisir :

| Situation | Code |
|---|---|
| la ressource demandée n'existe pas | 404 |
| l'action entre en conflit avec une donnée existante (chevauchement, e-mail déjà pris) | 409 |
| une valeur est invalide | 422 |
| l'utilisateur n'a pas le droit (pas admin, données d'un autre) | 403 |

Une règle qui ne dépend que des valeurs d'un seul document peut aussi être placée dans le modèle, sous forme de validateur. C'est le cas de RG2 dans `models/exercise_log.py` et de RG3 dans `models/objective.py`.

Liste des règles de gestion et emplacement prévu :

| Règle | Énoncé | État | Où la coder |
|---|---|---|---|
| RG1 | Un utilisateur ne voit et ne modifie que ses propres données ; l'administrateur a une vue globale. | À faire | tous les services |
| RG2 | Une séance ne peut pas être datée dans le futur. | Fait | `models/exercise_log.py` |
| RG3 | Un objectif a une date de fin strictement postérieure à sa date de début. | Fait | `models/objective.py` |
| RG4 | Deux objectifs sur la même activité ne peuvent pas avoir de périodes qui se chevauchent. | À faire | `services/objective.py` |
| RG5 | Objectif actif alors métriques de l'objectif obligatoires dans les séances ; sinon saisie libre. | À faire | `services/exercise_log.py` |
| RG6 | L'avancement d'un objectif se calcule uniquement sur les séances comprises dans sa période. | À faire | `services/objective.py` |
| RG7 | Un objectif passe à « atteint » dès la cible franchie, à « échoué » à la date de fin sinon. | À faire | `services/objective.py` |
| RG8 | Supprimer une activité n'efface pas l'historique : elle est archivée. | Champ `is_archived` prévu | `services/sport_activity.py` |
| RG9 | Une métrique a une unité unique, non modifiable une fois des données saisies. | Fait | `services/metric.py` |

Avant de coder une règle, lis sa fiche dans [docs/database.md](docs/database.md#règles-de-gestion). Chaque fiche détaille ce que la règle implique, donne un exemple chiffré, et indique le code HTTP et le message à renvoyer.

### 4.5 Ajouter un écran mobile

Le mobile utilise Expo Router : chaque fichier de `mobile/src/app/` est un écran, et son nom donne son adresse.

1. Crée `mobile/src/app/journal.tsx` :
   ```tsx
   import { StyleSheet, Text, View } from 'react-native';

   export default function JournalScreen() {
     return (
       <View style={styles.container}>
         <Text>Journal des séances</Text>
       </View>
     );
   }

   const styles = StyleSheet.create({
     container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
   });
   ```
2. Pour y accéder depuis un autre écran, utilise `Link` :
   ```tsx
   import { Link } from 'expo-router';

   <Link href="/journal">Voir le journal</Link>
   ```
3. Enregistre : l'app se recharge sur le téléphone.

Correspondance entre fichiers et adresses :

| Fichier | Adresse |
|---|---|
| `src/app/index.tsx` | `/` (premier écran affiché) |
| `src/app/journal.tsx` | `/journal` |
| `src/app/seance/nouvelle.tsx` | `/seance/nouvelle` |
| `src/app/seance/[id].tsx` | `/seance/42`, `/seance/abc`… L'écran lit l'identifiant avec `useLocalSearchParams()` |
| `src/app/_layout.tsx` | ce n'est pas un écran : c'est la mise en page commune (pile d'écrans, en-tête) |

Les composants réutilisés par plusieurs écrans (bouton, carte de séance…) vont dans `mobile/src/components/`, jamais dans `src/app/`. Tout fichier placé dans `src/app/` est considéré comme un écran.

Pour les onglets du bas, les fenêtres modales ou les en-têtes, la documentation est ici : https://docs.expo.dev/router/introduction/. Le projet utilise le **SDK 58** d'Expo : vérifie que la documentation consultée correspond à cette version.

### 4.6 Ajouter une page admin

1. Crée `admin/src/pages/CataloguePage.tsx` :
   ```tsx
   function CataloguePage() {
     return (
       <main>
         <h1>Catalogue</h1>
       </main>
     )
   }

   export default CataloguePage
   ```
2. Déclare-la dans `admin/src/App.tsx`, à côté de la route existante :
   ```tsx
   import CataloguePage from './pages/CataloguePage'

   // dans <Routes> :
   <Route path="/catalogue" element={<CataloguePage />} />
   ```
3. Ouvre http://localhost:5173/catalogue.
4. Pour un lien vers cette page depuis une autre :
   ```tsx
   import { Link } from 'react-router'

   <Link to="/catalogue">Catalogue</Link>
   ```

Les composants réutilisés par plusieurs pages vont dans `admin/src/components/`.

### 4.7 Appeler l'API depuis un front

Les deux fronts ont le même fichier `services/api.ts`. La fonction `api()` s'occupe de l'adresse de l'API, du jeton de session et des erreurs. Les pages et les écrans n'appellent jamais `fetch` directement.

1. Dans `services/api.ts`, déclare le type de données et la fonction d'appel :
   ```ts
   export type ExerciseLog = {
     id: string
     activity_id: string
     date: string
     difficulty: number | null
     note: string | null
     metrics: { name: string; value: number; unit: string }[]
   }

   export const getExerciseLogs = (userId: string) =>
     api<ExerciseLog[]>(`/api/exercise-logs?user_id=${userId}`)

   export const createExerciseLog = (log: Omit<ExerciseLog, 'id'> & { user_id: string }) =>
     api<ExerciseLog>('/api/exercise-logs', { method: 'POST', body: JSON.stringify(log) })
   ```
2. Utilise la fonction dans une page ou un écran :
   ```tsx
   import { useEffect, useState } from 'react'
   import { ApiError, getExerciseLogs, type ExerciseLog } from '../services/api'

   const [logs, setLogs] = useState<ExerciseLog[]>([])
   const [error, setError] = useState<string | null>(null)

   useEffect(() => {
     getExerciseLogs(userId)
       .then(setLogs)
       .catch((e) => setError(e instanceof ApiError ? e.message : 'API injoignable'))
   }, [userId])
   ```
3. En cas d'erreur, `api()` lève une `ApiError` :
   - `error.message` contient le message envoyé par l'API (le champ `detail`) ;
   - `error.status` contient le code HTTP.
   Si l'API est éteinte ou injoignable, c'est une erreur réseau ordinaire, et non une `ApiError`.

Le jeton de session sera ajouté à chaque appel dès que la partie authentification appellera `setToken(jeton)` après la connexion. Il n'y a rien à faire de plus dans les autres pages.

Sur le mobile, les chemins d'import sont les mêmes (`../services/api`). Les points-virgules sont la convention de ce dossier.

---

## 5. Ajouter une dépendance

Les dépendances s'installent toujours **dans le conteneur**, jamais directement sur ta machine. Ainsi, les fichiers de versions (`package-lock.json`, `requirements.txt`) sont identiques pour tout le monde.

### 5.1 Mobile (Expo)

```bash
docker compose exec mobile npx expo install <paquet>
```

- Utilise `npx expo install`, pas `npm install`. `expo install` choisit la version compatible avec le SDK 58 du projet, alors que `npm install` prend la dernière version, souvent incompatible.
- La commande modifie `mobile/package.json` et `mobile/package-lock.json`.
- Certains paquets ont besoin d'une configuration native (caméra, notifications, polices…), appelée « plugin de configuration ». `expo install` l'ajoute alors dans la liste `"plugins"` de `mobile/app.json` et l'indique par le message « Added config plugin ». Si ce n'est pas fait automatiquement, la documentation du paquet indique la ligne à ajouter. Pour tous les autres paquets, `app.json` ne change pas.
- Vérifie ensuite que les versions sont cohérentes :
  ```bash
  docker compose exec mobile npx expo-doctor
  ```
  Si l'outil signale un paquet en double ou d'une version d'Expo différente, installe ce paquet explicitement avec `npx expo install <paquet>` : il sera ramené à la version du SDK 58. Cela arrive quand un paquet en tire un autre sans préciser de version : c'est arrivé avec `expo-font` lors de l'installation d'Expo Router.

Deux précautions :

1. **Expo Go ne contient qu'une liste fixe de modules natifs.** Un paquet qui en demande un autre ne fonctionnera pas dans Expo Go. Il faudrait alors une « development build », plus lourde à mettre en place. Avant d'ajouter un paquet, vérifie sur sa page de documentation Expo qu'il est compatible avec Expo Go. En cas de doute, demande à l'équipe avant de l'installer.
2. **Ne change jamais la version du SDK** (pas de `npx expo upgrade` ni de mise à jour du paquet `expo`) sans l'accord de l'équipe. Le projet doit rester sur la version prise en charge par l'Expo Go des stores.

### 5.2 Admin (React)

```bash
docker compose exec admin npm install <paquet>
```

La commande modifie `admin/package.json` et `admin/package-lock.json`.

### 5.3 Backend (Python)

1. Ajoute une ligne dans `backend/requirements.txt`, avec la version exacte, et un commentaire qui dit à quoi sert le paquet :
   ```
   # À quoi sert ce paquet
   nom-du-paquet==1.2.3
   ```
2. Reconstruis le conteneur :
   ```bash
   docker compose up --build backend
   ```

### 5.4 Après l'ajout

- Commite les fichiers modifiés (`package.json`, `package-lock.json`, `app.json`, `requirements.txt`) **dans la même pull request** que le code qui utilise la dépendance.
- Préviens l'équipe dans la description de la pull request.
- Après avoir récupéré ces changements avec `git pull`, chaque membre lance une fois :
  ```bash
  docker compose up --build -V
  ```
  L'option `-V` recrée les dossiers `node_modules` des conteneurs. Sans elle, les conteneurs gardent les anciennes dépendances et l'app affiche une erreur « module introuvable ».

---

## 6. Travailler avec la base de données

### 6.1 Ce qu'il faut savoir sur MongoDB

| En SQL | En MongoDB |
|---|---|
| table | collection |
| ligne | document (un objet JSON) |
| colonne | champ |
| clé étrangère | champ `..._id` contenant l'identifiant d'un autre document. MongoDB ne vérifie pas que ce document existe : c'est au service de le faire si besoin |
| table de liaison | souvent une liste rangée directement dans le document, comme les `metrics` d'une séance |

La structure des collections est définie par les classes de `backend/app/models/` et expliquée dans [docs/database.md](docs/database.md).

### 6.2 Données de départ

Le fichier `backend/app/seed.py` remplit la base au démarrage de l'API, **uniquement si elle ne contient encore aucun utilisateur**. Il crée :

- six activités du catalogue : Course à pied, Musculation, Natation, Vélo, Randonnée, Yoga ;
- le compte administrateur, avec l'e-mail et le mot de passe définis dans `.env` ;
- la sportive de démonstration, avec trois séances et un objectif.

Pour ajouter des données de départ (une activité du catalogue, un autre compte de démo…), modifie `seed.py`. Vérifie avant d'insérer que la donnée n'existe pas déjà, comme le fait le code existant : le seed doit pouvoir être relancé sans créer de doublons.

### 6.3 Commandes utiles

| Je veux | Commande ou action |
|---|---|
| voir les données | http://localhost:8082, base `fitness`, puis cliquer sur une collection |
| modifier un document à la main | dans mongo-express, bouton « Edit » sur le document |
| relancer le seed (n'ajoute que ce qui manque) | `docker compose exec backend python -m app.seed` |
| repartir d'une base vide | `docker compose down -v`, puis `docker compose up`. Le seed se relance automatiquement |

`docker compose down -v` supprime toutes les données de **ta** base locale. Chaque membre de l'équipe a sa propre base, sur sa machine : cette commande n'a aucun effet chez les autres.

Tu peux aussi utiliser **MongoDB Compass**, une application gratuite à installer, avec l'adresse de connexion `mongodb://localhost:27017`.

---

## 7. Travailler avec Git

La branche `main` contient la version commune. On ne pousse jamais directement dessus.

1. Avant de commencer une tâche, récupère la dernière version de `main` et crée ta branche :
   ```bash
   git checkout main
   git pull
   git checkout -b feature/B13-enregistrer-seance
   ```
   Le nom de branche commence par `feature/` (nouvelle fonctionnalité) ou `fix/` (correction), suivi de l'identifiant du besoin et d'une description courte.
2. Fais des commits réguliers, avec un message qui dit ce qui a changé :
   ```bash
   git add backend/app/api/exercise_logs.py backend/app/services/exercise_log.py
   git commit -m "Séances : route de création et de liste"
   ```
3. Pousse ta branche et ouvre une pull request vers `main` sur GitHub :
   ```bash
   git push -u origin feature/B13-enregistrer-seance
   ```
   Un autre membre relit la pull request avant de la fusionner.
4. Ne commite jamais le fichier `.env`, ni `mobile/qr-code.png`. Ils sont déjà exclus par `.gitignore`.
5. Après un `git pull` qui modifie `package.json` ou `requirements.txt`, lance `docker compose up --build -V`.

Les identifiants de besoins (B1 à B34) et de règles de gestion (RG1 à RG9) viennent du document d'expression des besoins.

---

## 8. Problèmes fréquents

| Symptôme | Cause probable et solution |
|---|---|
| `/health` renvoie `"database": "injoignable"` | Le conteneur `mongo` est arrêté. Lance `docker compose up -d mongo`, puis regarde `docker compose logs mongo` |
| L'API ne démarre pas | Lance `docker compose logs backend` et lis la dernière erreur affichée. Le plus souvent, c'est une erreur de syntaxe dans un fichier Python, ou un champ obligatoire ajouté alors que des documents existants ne l'ont pas ([4.2](#42-ajouter-un-champ-à-une-collection)) |
| Ma nouvelle route n'apparaît pas dans `/docs` | La ligne `app.include_router(...)` manque dans `main.py` ([4.1](#41-ajouter-une-route-à-lapi), étape 5) |
| L'API répond 422 | Les données envoyées ne correspondent pas au schéma. Le champ `detail` de la réponse indique le champ en cause (`loc`) et la raison (`msg`) |
| L'API répond 500 « Erreur interne » | Erreur dans le code de l'API. Le détail complet est dans `docker compose logs backend` |
| « Cannot find module » ou « module introuvable » après un `git pull` | Les dépendances ont changé : `docker compose up --build -V` |
| L'admin affiche « injoignable » | L'API est arrêtée ou ne démarre pas : voir les lignes ci-dessus |
| Un nouvel écran mobile n'apparaît pas | Vérifie qu'il est bien dans `mobile/src/app/` et qu'il contient un `export default` |
| L'éditeur souligne les imports en rouge | Normal : les dépendances sont installées dans les conteneurs, pas sur ta machine. Pour avoir l'autocomplétion, tu peux lancer `npm install` dans `admin/` ou `mobile/` en local (Node 22 nécessaire), sans effet sur Docker |
| Expo Go, QR code, téléphone qui ne se connecte pas | Voir le tableau « Problèmes fréquents » du [README](README.md) |
| Un port est déjà utilisé (8000, 5173, 8081, 8082, 27017) | Un autre programme l'occupe. Arrête-le, ou lance `docker compose down` puis relance |
