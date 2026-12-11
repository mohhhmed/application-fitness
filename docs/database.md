# Base de données (MongoDB)

Base **minimale** : chaque équipe ajoute les champs dont sa fonctionnalité a besoin (voir la section 4.2 de [PRISE-EN-MAIN.md](../PRISE-EN-MAIN.md)).

## MongoDB en 30 secondes

| SQL | MongoDB |
|---|---|
| base | base (`fitness`) |
| table | **collection** |
| ligne | **document** (un objet JSON) |
| colonne | champ |
| clé étrangère | un champ `…_id` qui contient l'`_id` d'un autre document (MongoDB ne vérifie pas qu'il existe) |
| table de liaison | souvent une **liste intégrée** dans le document |

Il n'y a pas de schéma imposé par la base : c'est le **modèle Python** (Beanie) qui définit les champs et les vérifie.

## Schéma

```mermaid
classDiagram
    class User {
        <<collection users>>
        ObjectId _id
        str first_name
        str last_name
        str email (unique)
        str password_hash
        str role  "athlete | admin"
        bool is_active
        date birth_date ?
        str sex ?
        float height ? (cm)
        float weight ? (kg)
        datetime created_at
    }
    class SportActivity {
        <<collection sport_activities>>
        ObjectId _id
        str name
        ObjectId user_id ?  (vide = catalogue)
        bool is_archived
    }
    class ExerciseLog {
        <<collection exercise_logs — la séance>>
        ObjectId _id
        ObjectId user_id
        ObjectId activity_id
        datetime date
        int difficulty ?
        str note ?
        RecordedMetric[] metrics
    }
    class RecordedMetric {
        <<intégré>>
        str name
        float value
        str unit
    }
    class Objective {
        <<collection objectives>>
        ObjectId _id
        ObjectId user_id
        ObjectId activity_id
        str name
        str description ?
        date start_date
        date end_date
        ObjectiveMetric[] metrics
    }
    class ObjectiveMetric {
        <<intégré>>
        str name
        float target_value
        str unit
    }

    User "1" --> "*" SportActivity : activités personnelles
    User "1" --> "*" ExerciseLog
    User "1" --> "*" Objective
    SportActivity "1" --> "*" ExerciseLog
    SportActivity "1" --> "*" Objective
    ExerciseLog *-- "*" RecordedMetric
    Objective *-- "*" ObjectiveMetric

    class Metric {
        <<collection metrics — catalogue + métriques personnelles>>
        ObjectId _id
        str name (unique)
        ObjectId user_id  "vide = catalogue, sinon métrique personnelle"
        str unit
        str kind  "number | integer | duration | pace"
    }
    class TrackedMetrics {
        <<collection tracked_metrics>>
        ObjectId _id
        ObjectId user_id
        ObjectId activity_id
        ObjectId[] metric_ids
    }
    User "1" --> "*" TrackedMetrics
    SportActivity "1" --> "*" TrackedMetrics
    TrackedMetrics --> "*" Metric : métriques suivies
```

`?` = facultatif. **Intégré** = rangé à l'intérieur du document parent (pas de collection séparée).

## Détail des champs

### `users` : `app/models/user.py`

| Champ | Type | Note |
|---|---|---|
| `first_name`, `last_name` | texte | |
| `email` | e-mail | **unique** (index) |
| `hashed_password` | texte | Empreinte du mot de passe, **jamais le mot de passe lui-même**. Créer avec `hash_password()`, vérifier avec `verify_password()` (`app/core/security.py`) |
| `role` | `"athlete"` ou `"admin"` | `"athlete"` par défaut |
| `is_active` | booléen | `false` = compte désactivé par un admin |
| `birth_date` | date, facultatif | l'âge se calcule à partir de cette date |
| `sex` | texte, facultatif | |
| `height` / `weight` | nombre, facultatif | cm / kg |
| `chosen_activity_ids` | liste d'ids | Activités du catalogue cochées dans « Suggestions » : elles s'ajoutent à « Mes activités ». `GET /activities/chosen`, `POST /activities/{id}/choose` |
| `created_at` | date et heure | rempli automatiquement |

### `sport_activities` : `app/models/sport_activity.py`

| Champ | Type | Note |
|---|---|---|
| `name` | texte | |
| `user_id` | id, facultatif | **vide = activité du catalogue** (pour tous), rempli = activité personnelle |
| `is_archived` | booléen | **RG8** : on n'efface jamais une activité, on l'archive, pour ne pas casser l'historique des séances |

### `exercise_logs` (séances) : `app/models/exercise_log.py`

| Champ | Type | Note |
|---|---|---|
| `user_id` | id | |
| `activity_id` | id | **obligatoire** : une séance est toujours liée à une activité |
| `date` | date et heure | **RG2** : jamais dans le futur (vérifié par le modèle) |
| `difficulty` | entier, facultatif | ressenti : 1 = Facile, 2 = Correct, 3 = Difficile |
| `note` | texte, facultatif | commentaire |
| `metrics` | liste de `{ name, value, unit }` | **libre** : chaque utilisateur mesure ce qu'il veut (distance, durée, pas, fréquence cardiaque…). Aucune métrique n'est imposée ni calculée |

### `objectives` : `app/models/objective.py`

| Champ | Type | Note |
|---|---|---|
| `user_id`, `activity_id` | id | |
| `name` | texte | ex. « 100 km en octobre » |
| `description` | texte, facultatif | |
| `start_date`, `end_date` | date | **RG3** : fin strictement après début (vérifié par le modèle) |
| `metrics` | liste de `{ name, target_value, unit }` | les cibles, ex. `{ "Distance", 100, "km" }` |

### `metrics` (catalogue et métriques personnelles, B9) : `app/models/metric.py`

| Champ | Type | Note |
|---|---|---|
| `name` | texte | **unique** (index). Les séances retrouvent la métrique par ce nom (`metrics.name` dans `exercise_logs`) |
| `unit` | texte | ex. `km`, `min`, `reps`. **RG9** : ne change plus dès qu'une séance l'utilise |
| `user_id` | ObjectId, optionnel | vide : métrique du catalogue commun. Renseigné : métrique **personnelle** créée par cet utilisateur (`POST /metrics`), qu'il est le seul à voir et à pouvoir suivre ou modifier. Le nom reste unique pour toutes |
| `kind` | `"number"`, `"integer"`, `"duration"` ou `"pace"` | format de saisie. Une durée (`1:05:30`) ou une allure (`5:30`) est convertie en nombre dans l'unité : 65,5 min, 5,5 min/km |

### `tracked_metrics` (métriques suivies, B9) : `app/models/metric.py`

| Champ | Type | Note |
|---|---|---|
| `user_id`, `activity_id` | id | **un seul document** par utilisateur et par activité (index unique) |
| `metric_ids` | liste d'id | les métriques du catalogue suivies, dans l'ordre du formulaire de séance |

## Règles de gestion

Les énoncés ci-dessous sont repris tels quels du document d'expression des besoins (section 6). Pour chaque règle, on précise ce qu'elle implique concrètement, où elle doit être codée et ce qui est déjà fait.

### Récapitulatif

| Règle | Énoncé | État | Où |
|---|---|---|---|
| RG1 | Un utilisateur ne voit et ne modifie que ses propres données ; l'administrateur a une vue globale. | À faire | tous les services |
| RG2 | Une séance ne peut pas être datée dans le futur. | **Fait** | `models/exercise_log.py` |
| RG3 | Un objectif a une date de fin strictement postérieure à sa date de début. | **Fait** | `models/objective.py` |
| RG4 | Deux objectifs sur la même activité ne peuvent pas avoir de périodes qui se chevauchent. | À faire | `services/objective.py` |
| RG5 | Objectif actif alors métriques de l'objectif obligatoires dans les séances ; sinon saisie libre. | À faire | `services/exercise_log.py` |
| RG6 | L'avancement d'un objectif se calcule uniquement sur les séances comprises dans sa période. | À faire | `services/objective.py` |
| RG7 | Un objectif passe à « atteint » dès la cible franchie, à « échoué » à la date de fin sinon. | À faire | `services/objective.py` |
| RG8 | Supprimer une activité n'efface pas l'historique : elle est archivée. | Champ prévu, logique à faire | `services/sport_activity.py` |
| RG9 | Une métrique a une unité unique, non modifiable une fois des données saisies. | Fait | `services/metric.py` |

### RG1 : cloisonnement des données

**Énoncé** : un utilisateur ne voit et ne modifie que ses propres données ; l'administrateur a une vue globale.

**Ce que cela implique** :
- toute lecture de séances, d'objectifs ou d'activités personnelles est filtrée sur le `user_id` de l'utilisateur **connecté** ;
- toute modification ou suppression vérifie d'abord que le document appartient bien à l'utilisateur connecté ;
- seul un compte `role = "admin"` peut lire les données des autres, par les routes `/api/admin/...`.

**Exemple** : Léa demande la séance d'identifiant `X`, qui appartient à Thomas. L'API répond 404 (« Séance introuvable »), sans révéler que la séance existe.

**Où et comment** : dans chaque service. Le `user_id` ne doit jamais venir des données envoyées par le front : il vient du jeton de session, une fois l'authentification en place. Les activités du catalogue (`user_id` vide) sont visibles par tous.

**État** : à faire, dépend de l'authentification.

### RG2 : pas de séance dans le futur

**Énoncé** : une séance ne peut pas être datée dans le futur.

**Ce que cela implique** : à la création comme à la modification d'une séance, `exercise_logs.date` doit être inférieure ou égale à la date et l'heure actuelles. Saisir une séance passée (a posteriori, B14) reste autorisé.

**Exemple** : nous sommes le 16/10/2026 à 18 h. Une séance datée du 14/10/2026 est acceptée. Une séance datée du 17/10/2026 est refusée avec le message « Une séance ne peut pas être datée dans le futur. »

**Où et comment** : validateur `date_not_in_future` du modèle `ExerciseLog` (`models/exercise_log.py`). Il s'applique dès qu'un objet `ExerciseLog` est créé. L'API répond alors 422.

**État** : fait.

### RG3 : fin d'objectif après le début

**Énoncé** : un objectif a une date de fin strictement postérieure à sa date de début.

**Ce que cela implique** : `objectives.end_date` doit être strictement supérieure à `objectives.start_date`. Une date de fin égale à la date de début est refusée.

**Exemple** : du 01/10 au 31/10, accepté. Du 15/10 au 15/10, refusé. Du 31/10 au 01/10, refusé.

**Où et comment** : validateur `end_after_start` du modèle `Objective` (`models/objective.py`). L'API répond 422 avec le message « La date de fin doit être postérieure à la date de début. »

**État** : fait.

### RG4 : pas de chevauchement d'objectifs sur une même activité

**Énoncé** : deux objectifs sur la même activité ne peuvent pas avoir de périodes qui se chevauchent.

**Ce que cela implique** : avant de créer un objectif, ou de modifier ses dates, on cherche un autre objectif du **même utilisateur**, sur la **même activité**, dont la période recoupe la nouvelle. Deux périodes se chevauchent si `début_existant <= fin_nouveau` et `fin_existant >= début_nouveau`. Deux objectifs sur des activités différentes peuvent se chevaucher.

**Exemple** (critère d'acceptation de B19) : un objectif « Course, 100 km, 01/03 au 31/03 » existe. La création de « Course, 120 km, 15/03 au 15/04 » est refusée, avec un message qui cite l'objectif en conflit. « Natation, 20 km, 15/03 au 15/04 » est acceptée.

**Où et comment** : `services/objective.py`, avant l'enregistrement. Réponse 409 avec le nom de l'objectif en conflit. Lors d'une modification, l'objectif modifié doit être exclu de la recherche. Un exemple de code est donné dans [PRISE-EN-MAIN.md](../PRISE-EN-MAIN.md), section 4.4.

**État** : à faire.

### RG5 : métriques obligatoires si un objectif est actif

**Énoncé** : objectif actif alors métriques de l'objectif obligatoires dans les séances ; sinon saisie libre.

**Ce que cela implique** :
- un objectif est **actif** pour une séance si la séance porte sur la même activité, appartient au même utilisateur, et si sa date est comprise entre `start_date` et `end_date` ;
- dans ce cas, la séance doit contenir dans `metrics` une valeur pour **chaque** métrique de l'objectif, en comparant le nom et l'unité ;
- sans objectif actif, l'utilisateur saisit les métriques qu'il veut, ou aucune (B21).

**Exemple** : Léa a l'objectif « 100 km en octobre » (Course, métrique Distance en km). Une séance de course le 14/10 sans métrique Distance est refusée. La même séance avec `{ "Distance", 8.2, "km" }` est acceptée. Une séance de natation le même jour reste libre.

**Où et comment** : `services/exercise_log.py` (`check_objective_metrics()`), à la création et à la modification d'une séance. Réponse 422 avec un message qui nomme l'objectif et la métrique manquante. `GET /objectives/active?activity_id=…&day=…` renvoie les objectifs actifs, pour que le formulaire affiche le bandeau qui l'explique.

**État** : fait (issue #35).

### RG6 : l'avancement ne compte que les séances de la période

**Énoncé** : l'avancement d'un objectif se calcule uniquement sur les séances comprises dans sa période.

**Ce que cela implique** : pour calculer l'avancement, on ne prend que les séances de l'utilisateur, sur l'activité de l'objectif, dont la date est comprise entre `start_date` et `end_date` (bornes incluses). On additionne les valeurs de la métrique visée, puis on divise par la valeur cible.

**Exemple** : objectif « 100 km » du 01/10 au 31/10. Séances de course : 10 km le 28/09, 8 km le 05/10, 12 km le 20/10. L'avancement est de (8 + 12) / 100 = 20 %. La séance du 28/09 ne compte pas.

**Où et comment** : `services/objective.py`. L'avancement est **calculé** à chaque lecture et n'est pas stocké en base : il reste ainsi toujours juste, même après la modification ou la suppression d'une séance.

**État** : à faire.

### RG7 : statut d'un objectif

**Énoncé** : un objectif passe à « atteint » dès la cible franchie, à « échoué » à la date de fin sinon.

**Ce que cela implique** : le statut se déduit de l'avancement (RG6) et de la date du jour :

| Situation | Statut |
|---|---|
| avancement >= 100 % | atteint |
| avancement < 100 % et date du jour > `end_date` | échoué |
| sinon | en cours |

**Exemple** : objectif « 100 km » du 01/10 au 31/10. Le 25/10, avec 102 km cumulés : atteint. Le 01/11, avec 80 km cumulés : échoué. Le 20/10, avec 60 km : en cours.

**Où et comment** : `services/objective.py`, calculé en même temps que l'avancement. Il n'y a pas de champ `status` en base : un statut stocké deviendrait faux dès qu'une séance est ajoutée ou que la date de fin passe. Si l'équipe ajoute la possibilité d'**abandonner** un objectif (B23), ce choix de l'utilisateur, lui, devra être stocké dans un nouveau champ.

**État** : à faire.

### RG8 : une activité supprimée est archivée

**Énoncé** : supprimer une activité n'efface pas l'historique : elle est archivée.

**Ce que cela implique** :
- la route de suppression d'une activité ne supprime pas le document : elle met `is_archived` à `true` ;
- les séances et objectifs liés à cette activité restent intacts et continuent de s'afficher dans l'historique avec le nom de l'activité ;
- une activité archivée n'est plus proposée dans les listes de choix (nouvelle séance, nouvel objectif, catalogue) ;
- elle peut être désarchivée en remettant `is_archived` à `false`.

**Exemple** : Léa supprime son activité personnelle « Gainage maison », qui compte 12 séances. L'activité disparaît de la liste « Mes activités » et passe dans « Archivées ». Ses 12 séances restent visibles dans le journal.

**Où et comment** : le champ `is_archived` existe dans `models/sport_activity.py`. La logique est à écrire dans `services/sport_activity.py`, appelée par la route `DELETE /api/sport-activities/{id}`, qui répond 204. Les requêtes qui listent les activités proposées doivent filtrer sur `is_archived == False`.

**État** : champ prévu, logique à faire.

### RG9 : unité d'une métrique non modifiable

**Énoncé** : une métrique a une unité unique, non modifiable une fois des données saisies.

**Ce que cela implique** : les métriques sont libres et enregistrées dans chaque séance sous la forme `{ name, value, unit }`. Une métrique se reconnaît à son nom, pour un utilisateur et une activité. Dès qu'une séance contient une métrique de ce nom, son unité est fixée : les séances suivantes doivent utiliser la même unité pour ce nom. Sinon, les totaux et les graphiques additionneraient des valeurs incomparables.

**Exemple** : Léa a déjà enregistré `{ "Distance", 8.2, "km" }` en course. Une nouvelle séance de course avec `{ "Distance", 5000, "m" }` est refusée. Elle peut en revanche créer une autre métrique, par exemple « Distance piste » en mètres.

**Où et comment** : `services/exercise_log.py`, à la création et à la modification d'une séance. On recherche une séance existante de l'utilisateur, sur la même activité, contenant une métrique du même nom. Si son unité diffère, on répond 409 avec un message qui donne l'unité attendue. Si l'équipe crée plus tard un catalogue de métriques (B9, B12), la règle se déplacera dans son service : l'unité ne pourra plus être modifiée dès qu'une séance l'utilise.

**Avec le catalogue (B9)** : `services/metric.py`, à deux endroits.
- `change_unit()` (route `PATCH /api/metrics/{id}`) : si une séance contient une métrique de ce nom, réponse 409 avec l'unité actuelle. Le catalogue est réservé aux administrateurs, une métrique personnelle à son créateur.
- `used_metric_names()` : `GET /api/metrics` ajoute `unit_locked` à chaque métrique (vrai si une séance l'utilise), pour afficher le verrou « unité figée » dans l'écran mobile.
- `create_metric()` (route `POST /api/metrics`) : un utilisateur crée sa propre métrique (nom, unité). 409 si le nom existe déjà, 422 si l'unité n'a pas de sens pour une durée ou une allure.
- `check_recorded_metrics()` : appelée à la création et à la modification d'une séance (`api/exercise_logs.py`). Chaque métrique reçue sous la forme `{ name, value, unit }` doit exister dans le catalogue, avec la même unité (sinon 409) et une valeur positive (sinon 422). Les durées de plus de 24 h et les allures hors de 0,5 à 60 min par unité de distance sont refusées (422).

**Décision (issue #11)** : l'API ne reçoit que des nombres, `{ name, value, unit }`. Le format `h:mm:ss` ou `m:ss` est saisi et converti côté mobile (`utils.js`), donc le serveur ne lit pas de texte : l'ancien code de lecture de ces formats, jamais appelé, a été supprimé et remplacé par des bornes plausibles.

**État** : fait.

## Création et données de départ

- **Pas de script de migration** : au démarrage de l'API, `init_beanie()` (`app/database.py`) crée les collections et les index déclarés dans `app/models/`.
- **Seed** (`app/seed.py`) : lancé automatiquement au démarrage **si la base ne contient aucun utilisateur**. Il crée :
  - le catalogue : Course à pied, Musculation, Natation, Vélo, Randonnée, Yoga ;
  - un admin (identifiants dans `.env` : `ADMIN_EMAIL` / `ADMIN_PASSWORD`, par défaut `admin@chirontrack.fr` / `admin12345`) ;
  - une sportive de démo, `lea.martin@demo.fr` / `demo12345`, avec 3 séances, 1 objectif et ses métriques suivies (course, musculation).
- Le **catalogue des métriques** (Distance, Durée, Allure, Répétitions, Charge, Dénivelé positif, Distance natation, FC moyenne, Séries, Calories) est créé à **chaque démarrage** s'il manque, même dans une base déjà remplie.
- Ces identifiants servent **uniquement en développement**.

## Métriques personnalisées et statistiques (sprint 3)

- **Métrique personnalisée (B12, #32)** : une métrique créée par un utilisateur reste **privée** (visible par lui seul). Elle partage l'espace de noms du catalogue : un nom déjà pris, quelle que soit la casse, est refusé (409). Un partage avec le catalogue commun reste une question au PO, à trancher avant de le construire.
- **Statistiques (B11, #38)** : `GET /stats/metric?activity_id=…&metric=…&start=…&end=…` (3 derniers mois par défaut) renvoie, pour une activité et une période : le total par jour (graphique), le nombre de séances, le total, la moyenne **par séance**, le record (la valeur la plus **basse** pour une allure, la plus haute sinon) et la régularité (semaines, du lundi au dimanche, avec au moins une séance, sur le nombre de semaines de la période). Seules les séances de l'utilisateur, de l'activité et de la période comptent (RG6). Calculé dans `services/stats.py` à partir d'une seule requête indexée.

### Type d'objectif : cumulé ou en une fois

- Un objectif a un `type` : **`cumule`** (par défaut, les objectifs existants le sont) ou **`une_fois`**. Cumulé : les séances de la période s'additionnent (100 km sur le mois). En une fois : toute la cible doit être faite dans une seule séance (100 m en 15 s).
- Chaque cible a un `direction` : **`min`** (à atteindre ou dépasser : distance, charge, répétitions) ou **`max`** (à ne pas dépasser : durée, allure). Il ne compte que pour le type en une fois ; un cumul est toujours un minimum. Le nombre de séances ne peut pas être visé en une fois (422).
- **En une fois, état** : atteint dès qu'**une** séance réussit **toutes** les cibles (RG7). Une séance sans la métrique ne réussit pas cette cible. Échoué à la date de fin sinon.
- **En une fois, avancement** : la meilleure séance de la période, celle dont la moyenne des parts de cible atteintes est la plus haute (100 % si atteint). `progress_by_metric` donne, pour chaque cible, la valeur de cette séance, `reached` et `missing` (ce qu'il manque, 0 si réussie, vide sans séance).
- `sessions` (en une fois) liste les séances de la période dans l'ordre des dates, avec la valeur et le succès de chaque cible : c'est ce qui dessine le graphe (une ligne de cible, une barre par séance).
- Les métriques restent obligatoires dans les séances de la période (RG5). Pas de projection ni de retard en une fois.
