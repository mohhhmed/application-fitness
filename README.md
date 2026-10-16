# Application Fitness

Monorepo de Application Fitness :ChironTack

| Dossier | Rôle | Techno | URL en local |
|---|---|---|---|
| [`backend/`](backend/) | API | FastAPI (Python 3.13) | http://localhost:8000 — doc : http://localhost:8000/docs |
| [`admin/`](admin/) | Tableau de bord administrateur | React + Vite + TypeScript | http://localhost:5173 |
| [`mobile/`](mobile/) | Application mobile (sportif) | React Native + Expo | sur ton téléphone via **Expo Go** |

Tout tourne dans **Docker** : tout le monde a les mêmes versions, sans installer Python ni Node sur sa machine.
La base de données (MongoDB) sera ajoutée plus tard.

---

## 1. À installer

Sur ton ordinateur :

1. **Git** — https://git-scm.com/downloads
2. **Docker Desktop** — https://www.docker.com/products/docker-desktop/ (sous Windows, accepter l'option WSL 2)

Sur ton téléphone (iPhone ou Android) :

3. **Expo Go** — App Store / Google Play

Un **compte Expo** (gratuit) :

4. Crée-le sur https://expo.dev/signup et envoie ton nom d'utilisateur au responsable du projet : il t'invitera dans l'organisation **chirontrackapp** (rôle *Developer*). Accepte l'invitation reçue par e-mail.
5. **Connecte-toi dans Expo Go** sur ton téléphone avec ce compte.

> Sans ce compte, Expo Go refuse d'ouvrir le projet (« You need to be signed in to Expo Go and Expo CLI »).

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

Ajoute aussi ton **jeton Expo** personnel (il permet au conteneur mobile d'agir en ton nom) :
expo.dev → ton avatar → *Account settings* → *Access tokens* → *Create token*, puis :

```
EXPO_TOKEN=ton_jeton      # secret : ne le partage jamais, .env n'est pas commité
```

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
2. Au démarrage, le conteneur mobile génère l'image **`mobile/qr-code.png`** : ouvre-la (dans VS Code ou l'explorateur de fichiers).
   > Le QR code affiché dans le terminal est souvent **illisible**, surtout dans VS Code (lignes trop espacées) : utilise l'image.
   > Pour la régénérer (après un changement de `HOST_IP`) : `docker compose exec mobile npm run qr`
3. Scanne-la :
   - **iPhone** : avec l'appareil photo, puis « Ouvrir dans Expo Go ».
   - **Android** : depuis l'application Expo Go (« Scan QR code »).
4. L'app doit afficher « API : ok ». Chaque fois que tu enregistres un fichier, elle se recharge toute seule.

> **iPhone sans Mac ?** Aucun problème : avec Expo Go, on ne compile rien pour iOS, le code est envoyé directement au téléphone. Un Mac ne sera nécessaire que pour publier sur l'App Store (et on pourra alors utiliser le service de build en ligne d'Expo, EAS Build).

## 4. Commandes utiles

```bash
docker compose up --build           # tout lancer (après un changement de dépendances : --build -V)
docker compose up -d                # tout lancer en arrière-plan
docker compose up backend admin     # lancer seulement certains services
docker compose logs -f mobile       # suivre les logs du mobile
docker compose down                 # tout arrêter

docker compose exec backend pytest            # tests du backend
docker compose exec admin npm run lint        # lint de l'admin
docker compose exec admin npm run build       # vérifier que l'admin compile
docker compose exec mobile npx tsc --noEmit   # vérifier les types du mobile
docker compose exec mobile npm run qr         # régénérer mobile/qr-code.png
```

### Ajouter une dépendance

Toujours **dans le conteneur**, pour que le `package-lock.json` reste identique pour tous :

```bash
docker compose exec admin npm install <paquet>
docker compose exec mobile npx expo install <paquet>   # « expo install » choisit la version compatible
```

Côté Python : ajouter la ligne dans `backend/requirements.txt` (avec sa version), puis `docker compose up --build backend`.

Après un `git pull` qui modifie des dépendances (`package.json`, `requirements.txt`) : `docker compose up --build -V`. Le `-V` recrée les `node_modules` des conteneurs ; sans lui, les anciens sont gardés.

## 5. Problèmes fréquents

| Symptôme | Solution |
|---|---|
| Expo Go dit « You need to be signed in to Expo Go and Expo CLI » | Vérifie que tu es connecté dans Expo Go, que `EXPO_TOKEN` est rempli dans `.env`, que tu as accepté l'invitation à l'organisation **chirontrackapp**, puis `docker compose up -d mobile`. `docker compose exec mobile npx expo whoami` doit afficher ton nom d'utilisateur. |
| Le QR code ne se scanne pas | Utilise l'image `mobile/qr-code.png`, ou tape l'adresse `exp://<HOST_IP>:8081` dans Safari (iPhone) ou dans Expo Go → « Enter URL manually » (Android). |
| Le téléphone n'arrive pas à se connecter (QR scanné mais chargement infini) | Vérifie `HOST_IP` dans `.env` et le même Wi-Fi. Sous Windows, autorise Docker dans le pare-feu (réseau **privé**). Les Wi-Fi d'école/entreprise bloquent souvent les échanges entre appareils : utilise alors le **partage de connexion** de ton téléphone. |
| L'app mobile affiche « API : injoignable » | Même cause : `HOST_IP` ou pare-feu (port 8000). |
| Expo Go dit « Project is incompatible with this version of Expo Go » | Mets à jour Expo Go depuis le store. Le projet est sur le **SDK 57** : ne pas passer à un SDK plus récent tant que l'Expo Go correspondant n'est pas disponible sur l'App Store **et** le Play Store. |
| L'éditeur (VS Code) souligne les imports en rouge | Normal : les dépendances sont dans les conteneurs. Pour l'autocomplétion, tu peux faire `npm install` dans `admin/` ou `mobile/` en local (nécessite Node 22) — sans incidence sur Docker. |
| Port déjà utilisé (8000, 5173 ou 8081) | Arrête l'autre programme qui l'utilise, ou `docker compose down` puis relance. |

## 6. Organisation du travail

- Branche principale : `main`. On ne pousse pas directement dessus : une branche par fonctionnalité (`feature/B13-enregistrer-seance`, `fix/...`), puis une pull request relue par un autre membre.
- Les identifiants de besoins (B1, B2…) et règles de gestion (RG1…) viennent du document d'expression des besoins.
- Le fichier `.env` est personnel et n'est **jamais** commité.
