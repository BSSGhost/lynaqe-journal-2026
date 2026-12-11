# LYNAQE JOURNAL — Version 2 avec Espace de rédaction

Site public bleu nuit, blanc et or + espace d'administration sécurisé à `/redaction`.

## Fonctionnalités
- Gestion des articles : création, modification, brouillon, publication, suppression et mise à la une.
- Gestion des éditions PDF : téléversement du PDF et de sa couverture, date, description, publication.
- Gestion des rubriques : création, modification, ordre d'affichage et suppression.
- Modification de plusieurs textes de la page d'accueil sans toucher au code.
- Connexion administrateur avec mot de passe haché, session en cookie HttpOnly, limitation des tentatives de connexion.
- Téléversement de fichiers PDF et images (20 Mo maximum).
- Les contenus publiés sont servis automatiquement sur la page publique.

## Prérequis
- Node.js 18 ou plus récent.
- Une base MySQL compatible (MySQL 8, TiDB Cloud ou autre fournisseur MySQL).

## Installation locale
1. Décompressez le ZIP.
2. Ouvrez un terminal dans le dossier `LYNAQE_JOURNAL`.
3. Installez les dépendances : `npm install`.
4. Copiez `.env.example` vers `.env` et renseignez les accès à votre base MySQL.
5. Créez la base `lynaqe_journal` chez votre fournisseur MySQL.
6. Importez `schema.sql` dans cette base (phpMyAdmin, DBeaver ou console MySQL).
7. Dans `.env`, définissez impérativement un `ADMIN_EMAIL` et un `ADMIN_PASSWORD` personnel et fort (12 caractères minimum).
8. Lancez : `npm start`.
9. Ouvrez `http://localhost:10000` pour le site et `http://localhost:10000/redaction` pour l'administration.

Le premier démarrage crée le compte administrateur défini dans `.env`, uniquement s'il n'existe pas déjà.

## Déploiement Render
- Créez un service Web Node.
- Build command : `npm install`
- Start command : `npm start`
- Ajoutez les variables de `.env.example` dans l'onglet Environment de Render. Ne publiez jamais le fichier `.env`.
- Importez `schema.sql` dans la base MySQL externe avant le premier démarrage.
- Pour TiDB Cloud : utilisez le host, le port, le nom d'utilisateur et le nom de base fournis par TiDB, `DB_SSL=true`, et fournissez le certificat CA via `DB_SSL_CA` si votre configuration l'exige.
- Ajoutez un disque persistant Render monté sur `/var/data`, puis définissez `UPLOAD_DIR=/var/data/uploads`. Sans stockage persistant, les PDF et images téléversés sur le disque local du service peuvent disparaître lors d'un redéploiement ou remplacement d'instance.
- Définissez `NODE_ENV=production`, un mot de passe administrateur unique et fort, et `PORT` selon la valeur fournie par Render (le serveur accepte la variable automatiquement).

## Utilisation de l'espace de rédaction
- URL : `/redaction`.
- Articles & actualités : rédiger, choisir une rubrique, ajouter une image, mettre à la une, enregistrer en brouillon ou publier.
- Éditions PDF : téléverser le PDF, saisir le titre, la date et la description, puis publier.
- Rubriques : gérer les thèmes visibles sur le site.
- Textes de la page : modifier les textes de présentation et certains titres de la page d'accueil.
- Sécurité : changer le mot de passe du compte connecté.

## Sécurité et sauvegardes
- Les mots de passe sont stockés sous forme hachée avec bcrypt.
- La session est conservée dans un cookie HttpOnly. Utilisez HTTPS en production.
- Sauvegardez régulièrement la base MySQL et le dossier de stockage des fichiers (`UPLOAD_DIR`).
- Les images et PDF sont limités à 20 Mo et les extensions acceptées sont PDF, JPG, PNG et WEBP.

## Limites à connaître
Cette version fournit un compte administrateur initial unique, sans gestion de plusieurs rôles ou comptes rédacteurs. Les sondages, favoris, newsletter et contributions du formulaire public restent les fonctions de démonstration de la version précédente ; ils ne sont pas encore connectés à une gestion centralisée. Le contenu statique des autres blocs (galerie, slogans, etc.) n'est pas encore administrable depuis le tableau de bord.
