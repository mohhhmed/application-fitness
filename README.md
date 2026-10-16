# Application Fitness

Monorepo de l'application de suivi sportif : enregistrer ses séances, se fixer des objectifs, suivre sa progression.

| Dossier | Rôle | Techno | URL en local |
|---|---|---|---|
| [`backend/`](backend/) | API | FastAPI (Python 3.13) | http://localhost:8000 — doc : http://localhost:8000/docs |
| [`admin/`](admin/) | Tableau de bord administrateur | React + Vite + TypeScript | http://localhost:5173 |
| [`mobile/`](mobile/) | Application mobile (sportif) | React Native + Expo | sur ton téléphone via **Expo Go** |

Tout tourne dans **Docker** : tout le monde a les mêmes versions, sans installer Python ni Node sur sa machine.
La base de données (MongoDB) sera ajoutée plus tard.

---

## 1. À installer (une seule fois)

Sur ton ordinateur :

1. **Git** — https://git-scm.com/downloads
2. **Docker Desktop** — https://www.docker.com/products/docker-desktop/ (sous Windows, accepter l'option WSL 2)

Sur ton téléphone (iPhone ou Android) :

3. **Expo Go** — App Store / Google Play

C'est tout. Python et Node ne sont **pas** nécessaires.

## 2. Premier lancement

```bash
git clone <url-du-depot>
cd application-fitness
```

Crée ton fichier `.env` à partir du modèle et mets-y l'**IP de ton ordinateur sur le Wi-Fi** :

```bash
cp .env.example .env      # Windows PowerShell : copy .env.example .env
```

```
HOST_IP=192.168.1.24      # ← ton IP à toi
```

Pour la trouver : Windows `ipconfig` (ligne « Adresse IPv4 » de la carte Wi-Fi), macOS `ipconfig getifaddr en0`, Linux `hostname -I`.

Démarre Docker Desktop, puis :

```bash
docker compose up --build
```

Le premier lancement télécharge les images (quelques minutes). Ensuite :

- API : http://localhost:8000/health doit répondre `{"status":"ok"}`
- Admin : http://localhost:5173 doit afficher « API : ok »
- Mobile : voir ci-dessous

## 3. Lancer l'app sur ton téléphone

1. Le téléphone et l'ordinateur doivent être sur le **même Wi-Fi**.
2. Le QR code s'affiche dans les logs du service mobile :
   ```bash
   docker compose logs -f mobile
   ```
3. Scanne-le :
   - **iPhone** : avec l'appareil photo, puis « Ouvrir dans Expo Go ».
   - **Android** : depuis l'application Expo Go (« Scan QR code »).
4. L'app doit afficher « API : ok ». Chaque fois que tu enregistres un fichier, elle se recharge toute seule.

> **iPhone sans Mac ?** Aucun problème : avec Expo Go, on ne compile rien pour iOS, le code est envoyé directement au téléphone. Un Mac ne sera nécessaire que pour publier sur l'App Store (et on pourra alors utiliser le service de build en ligne d'Expo, EAS Build).

## 4. Commandes utiles

```bash
docker compose up --build           # tout lancer (relancer avec --build après un changement de dépendances)
docker compose up -d                # tout lancer en arrière-plan
docker compose up backend admin     # lancer seulement certains services
docker compose logs -f mobile       # suivre les logs (et voir le QR code)
docker compose down                 # tout arrêter

docker compose exec backend pytest            # tests du backend
docker compose exec admin npm run lint        # lint de l'admin
docker compose exec admin npm run build       # vérifier que l'admin compile
docker compose exec mobile npx tsc --noEmit   # vérifier les types du mobile
```

### Ajouter une dépendance

Toujours **dans le conteneur**, pour que le `package-lock.json` reste identique pour tous :

```bash
docker compose exec admin npm install <paquet>
docker compose exec mobile npx expo install <paquet>   # « expo install » choisit la version compatible
```

Côté Python : ajouter la ligne dans `backend/requirements.txt` (avec sa version), puis `docker compose up --build backend`.

Après un `git pull` qui modifie des dépendances : `docker compose up --build`.

## 5. Problèmes fréquents

| Symptôme | Solution |
|---|---|
| Le téléphone n'arrive pas à se connecter (QR scanné mais chargement infini) | Vérifie `HOST_IP` dans `.env` et le même Wi-Fi. Sous Windows, autorise Docker dans le pare-feu (réseau **privé**). Les Wi-Fi d'école/entreprise bloquent souvent les échanges entre appareils : utilise alors le **partage de connexion** de ton téléphone. |
| L'app mobile affiche « API : injoignable » | Même cause : `HOST_IP` ou pare-feu (port 8000). |
| Expo Go dit que le SDK n'est pas compatible | Mets à jour Expo Go depuis le store. |
| L'éditeur (VS Code) souligne les imports en rouge | Normal : les dépendances sont dans les conteneurs. Pour l'autocomplétion, tu peux faire `npm install` dans `admin/` ou `mobile/` en local (nécessite Node 22) — sans incidence sur Docker. |
| Port déjà utilisé (8000, 5173 ou 8081) | Arrête l'autre programme qui l'utilise, ou `docker compose down` puis relance. |

## 6. Organisation du travail

- Branche principale : `main`. On ne pousse pas directement dessus : une branche par fonctionnalité (`feature/B13-enregistrer-seance`, `fix/...`), puis une pull request relue par un autre membre.
- Les identifiants de besoins (B1, B2…) et règles de gestion (RG1…) viennent du document d'expression des besoins.
- Le fichier `.env` est personnel et n'est **jamais** commité.
