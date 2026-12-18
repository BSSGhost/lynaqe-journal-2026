# LYNAQE JOURNAL — Version 2 avec Espace de rédaction

Site public bleu nuit, blanc et or + espace d'administration sécurisé à `/redaction`.

## Fonctionnalités
- Gestion des articles : création, modification, brouillon, publication, suppression et mise à la une.
- Gestion des éditions PDF : téléversement du PDF et de sa couverture, date, description, publication.
- Gestion des rubriques : création, modification, ordre d'affichage et suppression.
- Modification de plusieurs textes de la page d'accueil sans toucher au code.
- Connexion à l'espace de rédaction par **mot de passe administrateur unique** (aucun e-mail, aucun compte), comparaison bcrypt, session en cookie HttpOnly / SameSite=Strict / Secure en production, limitation des tentatives (express-rate-limit).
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
7. Dans `.env`, définissez impérativement `ADMIN_PASSWORD` : un mot de passe unique de 8 caractères. Le serveur refuse de démarrer sans lui.
8. Lancez : `npm start`.
9. Ouvrez `http://localhost:10000` pour le site et `http://localhost:10000/redaction` pour l'administration.

Au démarrage, le serveur crée automatiquement (sans rien supprimer) les tables `admin_credentials`, `admin_panel_sessions` et `contributions`. Les anciennes tables `admins` et `admin_sessions` ne sont plus utilisées ; elles peuvent rester en place.

## Déploiement Render
- Créez un service Web Node.
- Build command : `npm install`
- Start command : `npm start`
- Ajoutez les variables de `.env.example` dans l'onglet Environment de Render. Ne publiez jamais le fichier `.env`.
- Importez `schema.sql` dans la base MySQL externe avant le premier démarrage.
- Pour TiDB Cloud : utilisez le host, le port, le nom d'utilisateur et le nom de base fournis par TiDB, `DB_SSL=true`, et fournissez le certificat CA via `DB_SSL_CA` si votre configuration l'exige.
- Ajoutez un disque persistant Render monté sur `/var/data`, puis définissez `UPLOAD_DIR=/var/data/uploads`. Les images jointes aux contributions sont stockées séparément dans `/var/data/.private-contributions` et restent privées. Sans stockage persistant, les PDF et images téléversés sur le disque local du service peuvent disparaître lors d'un redéploiement ou remplacement d'instance.
- Définissez `NODE_ENV=production`, `ADMIN_PASSWORD` (mot de passe administrateur unique de 8 caractères), éventuellement `SESSION_DAYS` (durée des sessions, 1 à 30 jours, 7 par défaut), et `PORT` selon la valeur fournie par Render (le serveur accepte la variable automatiquement). `ADMIN_EMAIL` et `ADMIN_NAME` ne sont plus utilisées.

## Utilisation de l'espace de rédaction
- URL : `/redaction`.
- Actualités : rédiger, choisir une rubrique, ajouter une image, mettre à la une (maximum trois), enregistrer en brouillon ou publier.
- Éditions PDF : téléverser le PDF, saisir le titre, la date et la description, puis publier.
- Rubriques : gérer les thèmes visibles sur le site.
- Textes de la page : modifier les textes de présentation et certains titres de la page d'accueil.
- Sécurité : changer le mot de passe administrateur (mot de passe actuel + nouveau + confirmation, exactement 8 caractères). Toutes les sessions sont alors fermées.

## Sécurité et sauvegardes
- Le mot de passe est comparé avec bcrypt ; il n'apparaît jamais dans le code ni dans les réponses de l'API. Seule l'empreinte bcrypt d'un mot de passe modifié depuis l'interface est stockée en base.
- La session est un jeton aléatoire conservé dans un cookie HttpOnly (SameSite=Strict, Secure en production) ; seule son empreinte SHA-256 est en base. Aucun jeton n'est stocké dans le navigateur.
- **Source du mot de passe** : `ADMIN_PASSWORD` sur Render. Si le mot de passe est changé depuis l'interface, le nouveau remplace celui de la variable tant que `ADMIN_PASSWORD` n'est pas modifiée. **Mot de passe oublié** : changez la valeur de `ADMIN_PASSWORD` sur Render et redéployez ; la nouvelle valeur reprend la main et toutes les sessions sont fermées.
- Sauvegardez régulièrement la base MySQL et le dossier de stockage des fichiers (`UPLOAD_DIR`).
- Les images et PDF sont limités à 20 Mo et les extensions acceptées sont PDF, JPG, PNG et WEBP.

## Limites à connaître
Cette version fournit un accès administrateur unique par mot de passe, sans gestion de plusieurs rôles ou comptes rédacteurs. Les contributions du formulaire public sont enregistrées en base MySQL, avec une image facultative, et peuvent être examinées, acceptées ou refusées depuis la rédaction. La page publique a été recentrée sur les actualités à la une, la bibliothèque des éditions et les contributions des élèves.

## Tests automatisés
Les tests (`npm test`) utilisent une **vraie base MySQL de test** et refusent de s'exécuter si `DB_NAME` ne se termine pas par `_test` (ils créent et suppriment des contenus et modifient le mot de passe). Créez par exemple la base `lynaqe_journal_test`, importez-y `schema.sql`, puis :
```
set DB_HOST=... DB_USER=... DB_PASSWORD=... DB_NAME=lynaqe_journal_test
npm test
```


## Contributions des élèves
Le formulaire public transmet les contributions au serveur. Les formats d'image acceptés sont JPG, PNG et WEBP (8 Mo maximum). Les fichiers joints sont conservés dans un dossier privé et ne sont servis qu'aux rédacteurs authentifiés. Chaque envoi est enregistré avec le statut « En attente ». Depuis l'espace de rédaction, l'équipe peut lire le texte, ouvrir/télécharger l'image originale, accepter, refuser ou supprimer la proposition. Aucune contribution n'est publiée automatiquement.

## Sécurité du mot de passe
Le mot de passe de rédaction doit contenir exactement 8 caractères, comme demandé. Il est haché avec bcrypt et protégé par une limitation des tentatives de connexion. Un mot de passe de 8 caractères reste moins robuste qu'une phrase secrète plus longue : gardez l'accès à `/redaction` réservé à l'équipe et ne réutilisez pas ce mot de passe ailleurs.
