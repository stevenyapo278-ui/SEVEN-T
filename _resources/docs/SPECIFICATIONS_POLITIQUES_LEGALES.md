# Spécifications et Conception des Politiques Légales (SEVEN T) Ok

Ce document formalise les spécifications, hypothèses et décisions de conception concernant la mise à jour du hub légal (`Legal.jsx`) de la plateforme SaaS SEVEN T.

## 1. Verrouillage de la compréhension (Understanding Lock)

### 📋 Résumé de l'objectif (Understanding Summary)
* **Ce qui est mis à jour :** Le contenu textuel et les constantes du composant `frontend/src/pages/Legal.jsx` (CGU, Politique de confidentialité, DPA, Mentions légales, RGPD, Cookies) pour le SaaS SEVEN T.
* **Pourquoi :** Remplacer les données fictives françaises par les informations réelles et officielles de l'entreprise afin d'assurer la conformité légale et instaurer la confiance avec les utilisateurs et marchands.
* **Pour qui :** Les marchands, e-commerçants et entreprises utilisant SEVEN T (principalement en Côte d'Ivoire et en Afrique), ainsi que les autorités de régulation (ARTCI / CNIL).
* **Contraintes clés :** Alignement avec le droit ivoirien (OHADA / protection des données ARTCI) tout en conservant la rigueur et la clarté des standards internationaux (RGPD). Balisage propre `[À compléter]` pour les numéros en attente (RCCM, NCC, Capital).
* **Non-objectifs :** Aucune modification de l'interface utilisateur (UI), des onglets ou du design de la page légale.

### 💡 Hypothèses & Exigences Non-Fonctionnelles (Assumptions & NFRs)
* **Éditeur & Juridiction :** SaaS édité par **vendoprone.africa SARL**, dirigé par M. YAPO Steven Patrick Roméo. Siège social à Abidjan, Côte d'Ivoire. Droit applicable : Droit ivoirien / OHADA (Tribunaux d'Abidjan).
* **Contact & DPO :** Adresse email officielle unique pour le support et la protection des données : `myseventapp@gmail.com`.
* **Hébergement (Scale & Reliability) :** Infrastructure cloud sur VPS Hostinger (Hostinger International Ltd, Larnaca, Chypre), orchestrée via Dokploy.
* **Sécurité & Confidentialité :** Protocoles de chiffrement standards (HTTPS/TLS), isolation des données sur VPS, respect des normes de confidentialité locales et internationales.

---

## 2. Journal des décisions (Decision Log)

| Décision | Option choisie | Alternatives considérées | Raison du choix |
| :--- | :--- | :--- | :--- |
| **Méthode d'intégration** | **Approche 1 (Mise à jour directe dans `Legal.jsx`)** | Fichier externe (`company.js`), Variables `.env` | Simplicité maximale, centralisation et facilité de maintenance pour du texte statique. |
| **Adaptation des clés de l'objet** | Remplacement de `siret`, `tva`, `rcs` par `rccm` et `ncc` | Conserver les clés françaises | Respect strict de la terminologie juridique ivoirienne (OHADA / DGI). |
| **Juridiction & Régulation** | Droit ivoirien / OHADA (Tribunaux d'Abidjan) + ARTCI / CNIL | Droit français / CNIL uniquement | Ancrage légal réel de vendoprone.africa en Côte d'Ivoire tout en maintenant la transparence internationale. |

---

## 3. Conception détaillée (Final Design)

### 3.1 Objet de configuration (`COMPANY_INFO`)
L'objet de configuration au début de `Legal.jsx` adopte la structure suivante :

```javascript
const COMPANY_INFO = {
  name: 'SEVEN T',
  legalName: 'vendoprone.africa SARL',
  address: 'Abidjan, Côte d\'Ivoire',
  email: 'myseventapp@gmail.com',
  rccm: '[À compléter]',
  ncc: '[À compléter]',
  capital: '[À compléter]',
  director: 'YAPO Steven Patrick Roméo',
  host: 'Hostinger International Ltd - 61 Lordou Vironos Street, 6023 Larnaca, Chypre (VPS via Dokploy)',
  dpo: 'myseventapp@gmail.com',
  lastUpdate: '17 mai 2026'
}
```

### 3.2 Adaptation des clauses par section
1. **Conditions Générales d'Utilisation (`TermsContent`) :**
   - Mise en avant de l'éditeur `vendoprone.africa SARL`.
   - Modification de la clause de droit applicable pour stipuler la soumission au droit ivoirien et aux Actes uniformes de l'OHADA, avec attribution de juridiction aux tribunaux compétents d'Abidjan.
2. **Politique de Confidentialité (`PrivacyContent` & `RgpdContent`) :**
   - Intégration des détails de l'hébergeur (VPS Hostinger / Dokploy).
   - Ajout des coordonnées et mentions relatives à l'ARTCI (Côte d'Ivoire) en tant qu'autorité de contrôle locale, tout en conservant la mention CNIL pour les flux de données européens.
3. **Mentions Légales (`LegalMentionsContent`) :**
   - Mise à jour de la section Éditeur du site pour afficher la forme juridique SARL, le RCCM et le NCC.
   - Soumission expresse des mentions légales au droit ivoirien.
