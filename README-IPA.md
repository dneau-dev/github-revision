# PronoteRevise — Générer le `.ipa` pour iPhone / iPad (sans Mac)

Ce dossier contient tout le nécessaire pour compiler un fichier **`PronoteRevise.ipa` non signé** dans le cloud via **GitHub Actions (macOS)** et l'installer sur iPhone / iPad avec **Sideloadly**, **AltStore** ou **SideStore**.

## Étapes (5 minutes)

1. **Crée un nouveau dépôt GitHub** (public ou privé).
2. **Envoie le contenu de ce dossier `ios-ipa/`** à la racine du dépôt GitHub (y compris le dossier caché `.github/workflows/build-ipa.yml`).
3. Sur GitHub, va dans l'onglet **Actions** → le workflow **« Build PronoteRevise Unsigned IPA »** se lance automatiquement (ou clique sur **Run workflow**).
4. Une fois terminé (~2–3 minutes), télécharge l'artefact **`PronoteRevise-IPA`** → tu obtiens **`PronoteRevise.ipa`**.
5. **Sideload sur iPhone / iPad** :
   - **Sideloadly** (Windows) : glisse `PronoteRevise.ipa`, entre ton Apple ID et clique sur **Start**.
   - **AltStore / SideStore** : importe `PronoteRevise.ipa` directement depuis l'iPhone/iPad.

> Aucune clé API, aucun mot de passe et aucune donnée Pronote n'est incluse dans ce projet.
