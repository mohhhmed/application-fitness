# Application Fitness

Monorepo de Application Fitness :ChironTack

| Dossier | Rôle | Techno | URL en local |
|---|---|---|---|
| [`backend/`](backend/) | API | FastAPI (Python 3.13) | http://localhost:8000 — doc : http://localhost:8000/docs |
| [`admin/`](admin/) | Tableau de bord administrateur | React + Vite + TypeScript | http://localhost:5173 |
| [`mobile/`](mobile/) | Application mobile (sportif) | React Native + Expo (**SDK 58**, Expo Router) | sur ton téléphone via **Expo Go** |

Tout tourne dans **Docker** : tout le monde a les mêmes versions, sans installer Python ni Node sur sa machine.
La base de données est **MongoDB Atlas** (en ligne) : rien à installer, il faut juste la connection string (voir « Configurer MongoDB » plus bas).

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

### Configurer MongoDB (Atlas)

Le backend se connecte à un cluster **MongoDB Atlas** partagé. Deux options :

**Option A — cluster partagé du projet** (recommandé) : demande la connection string `MONGODB_URI` au responsable du projet, ainsi que ton IP à ajouter dans *Network Access*.

**Option B — ton propre cluster gratuit** (M0) :
1. Crée un compte sur https://cloud.mongodb.com et un cluster **M0** (gratuit)
2. *Security → Database Access → Add New Database User* : crée un utilisateur (login + mot de passe)
3. *Security → Network Access → Add IP Address* : ajoute ton IP actuelle (`curl ifconfig.me`) ou `0.0.0.0/0` en dev
4. *Database → Connect → Drivers → Python* : copie la connection string

Puis dans `.env` :

```
MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/
MONGODB_DB_NAME=fitness
JWT_SECRET=genere-le          # openssl rand -hex 32
```

> `JWT_SECRET` signe les jetons de session : n'importe quelle chaîne aléatoire longue suffit en dev.

Pour remplir la base avec des comptes de test (1 admin + 3 sportifs, voir `backend/scripts/seed_users.py`) :

```bash
docker compose exec backend python -m scripts.seed_users
```

Une **collection Postman** prête à l'emploi (routes auth/users/admin, tokens automatiques) se trouve dans `postman/` : importe les deux fichiers JSON dans Postman.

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

### Tester « Mot de passe oublié » (B4)

Le lien de réinitialisation (valable **30 minutes**, une seule fois) est envoyé **par e-mail** si Gmail est configuré, sinon il est **écrit dans les logs du backend**.

**Avec e-mail (Gmail)** — dans `.env` :

```
SMTP_USER=ton.compte@gmail.com
SMTP_PASSWORD=xxxxxxxxxxxxxxxx   # mot de passe d'application (16 caractères), pas ton mot de passe Google
MAIL_FROM=Chiron Track <ton.compte@gmail.com>
```

Pour obtenir le mot de passe d'application : compte Google → *Sécurité* → activer la *Validation en 2 étapes* → *Mots de passe d'application*. Puis `docker compose up -d backend`.

1. Dans l'app : *Connexion* → *Mot de passe oublié ?* → saisis l'e-mail d'un compte → *Envoyer le lien*.
2. Ouvre l'e-mail **sur le téléphone** (même Wi-Fi que l'ordinateur) et touche *Choisir un nouveau mot de passe* : une page de l'API (`http://<HOST_IP>:8000/auth/reset-password/open`) ouvre l'écran *Nouveau mot de passe* dans Expo Go.

**Sans e-mail** : récupère le lien dans les logs, puis colle-le dans Safari ou dans Expo Go → « Enter URL manually » :

```bash
docker compose logs backend | grep "réinitialisation"
```

> Les clients mail ne rendent pas cliquables les liens `exp://` : c'est pour ça que l'e-mail passe par une page http de l'API qui redirige vers l'app.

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
| Le backend plante avec `SSL handshake failed` / `TLSV1_ALERT_INTERNAL_ERROR` | Ton IP publique n'est pas (ou plus) dans *Atlas → Network Access* : ajoute l'IP donnée par `curl ifconfig.me`. Vérifie aussi qu'aucun VPN n'est actif et que le cluster n'est pas en pause (*Resume*). |
| Expo Go dit « Project is incompatible with this version of Expo Go » | Le projet est sur le **SDK 58** : mets à jour Expo Go depuis le store. Si le projet change de SDK (`npx expo install expo@^XX --fix`), tout le monde doit mettre à jour Expo Go en conséquence. |
| L'éditeur (VS Code) souligne les imports en rouge | Normal : les dépendances sont dans les conteneurs. Pour l'autocomplétion, tu peux faire `npm install` dans `admin/` ou `mobile/` en local (nécessite Node 22) — sans incidence sur Docker. |
| Port déjà utilisé (8000, 5173 ou 8081) | Arrête l'autre programme qui l'utilise, ou `docker compose down` puis relance. |

## 6. Organisation du travail

- Branche principale : `main`. On ne pousse pas directement dessus : une branche par fonctionnalité (`feature/B13-enregistrer-seance`, `fix/...`), puis une pull request relue par un autre membre.
- Les identifiants de besoins (B1, B2…) et règles de gestion (RG1…) viennent du document d'expression des besoins.
- Le fichier `.env` est personnel et n'est **jamais** commité.
