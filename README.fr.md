<div align="center">

# ★ Le Tarot

**Carnet de scores hors-ligne pour le Tarot français (3 à 6+ joueurs)**<br>
<sub>Officiel FFT · Simplifié façon Belote · Ultra-simplifié Gain/Perte · Scanner de cartes sur l’appareil</sub>

<br>

[![Ouvrir l’application](https://img.shields.io/badge/▶%20Ouvrir%20en%20ligne-mayerwin.github.io-a8761f?style=for-the-badge)](https://mayerwin.github.io/Tarot-Score-Keeper/)

<br>

[![English](https://img.shields.io/badge/Language-English%20🇬🇧-lightgrey?style=flat-square)](README.md)
[![Français](https://img.shields.io/badge/Langue-Français%20🇫🇷-blue?style=flat-square)](#)
[![Deutsch](https://img.shields.io/badge/Sprache-Deutsch%20🇩🇪-lightgrey?style=flat-square)](README.de.md)
[![Español](https://img.shields.io/badge/Idioma-Español%20🇪🇸-lightgrey?style=flat-square)](README.es.md)
[![Italiano](https://img.shields.io/badge/Lingua-Italiano%20🇮🇹-lightgrey?style=flat-square)](README.it.md)
[![Português](https://img.shields.io/badge/Língua-Português%20🇵🇹-lightgrey?style=flat-square)](README.pt.md)

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/ci.yml)
[![Pages](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/pages.yml?branch=main&label=GitHub%20Pages&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/pages.yml)
[![Licence : MIT](https://img.shields.io/badge/licence-MIT-2c6a44.svg?style=flat-square)](LICENSE)
![Dépendances : 0](https://img.shields.io/badge/d%C3%A9pendances-0-2467a8.svg?style=flat-square)
![Langues : 6](https://img.shields.io/badge/langues-EN%20FR%20DE%20ES%20IT%20PT-8e44ad.svg?style=flat-square)

</div>

---

## 🎯 Pourquoi Le Tarot ?

Une vraie soirée Tarot autour d’une table n’est jamais rigide :
- 👑 On joue à 3, 4, 5 (*Appel au Roi* ou seul contre quatre), voire à 6+ avec un *mort* tournant.
- 🧮 Certains préfèrent les règles officielles FFT à somme nulle, d’autres le comptage simplifié entre amis façon Belote ou un simple comptage gain/perte — et veulent pouvoir comparer en direct.
- 📸 Compter les 78 cartes en fin de donne prend du temps et fait vite débat sur les demi-points.
- 🚶 Un joueur arrive en retard, un autre part tôt, une donne est à corriger trois tours plus tard, ou tout le monde passe (*Passe générale*).

**Le Tarot a été conçu pour la vraie table de jeu :**
- 📶 **100 % Hors-ligne (PWA)** : zéro dépendance, polices embarquées, Service Worker à empreinte de contenu.
- 🔄 **Changement de méthode en direct** : basculez entre **Officiel FFT**, **Façon Belote** et **Ultra-simplifié** à tout moment en cours de partie — toutes les donnes sont recalculées instantanément à partir des données brutes.
- 📷 **Compteur de cartes & Scanner IA (Bêta)** : pointez bouts (`21`, `1`, `★`), figures (`R/D/C/V`) et petites cartes pour un calcul exact sur 91 points, avec **double vérification des 2 tas** (`78 cartes / 91 points / 3 bouts`) et une option expérimentale de photo IA locale dans le navigateur (zéro envoi serveur).
- 🔗 **Partage sans serveur** : toute la partie compressée dans un seul lien (`#g=…`).

---

## 📸 Aperçu de l’interface

<div align="center">

| 1️⃣ Configuration — Joueurs | 2️⃣ Configuration — Méthodes de calcul |
|:---:|:---:|
| <img src="docs/screenshots/fr/01_setup_players.png" width="360" alt="Configuration — Joueurs" /> | <img src="docs/screenshots/fr/02_setup_scoring.png" width="360" alt="Configuration — Méthodes" /> |
| *3 à 10 joueurs, habitués mémorisés, autocomplétion, réordonnancement.* | *3 méthodes expliquées clairement, exemples chiffrés en direct et paramètres réglables.* |

| 3️⃣ Donne — Phase 1 : Contrat | 4️⃣ Donne — Phase 2 : Résultat & Scanner |
|:---:|:---:|
| <img src="docs/screenshots/fr/03_play_contract.png" width="360" alt="Phase Contrat" /> | <img src="docs/screenshots/fr/04_play_result.png" width="360" alt="Phase Résultat" /> |
| *Preneur dans l’ordre de parole, Prise → Garde Contre, rappel du Roi appelé, Passe générale.* | *Partenaire/Seul, Bouts, saisie Attaque ou Défense sur 91, bouton Scanner, Primes.* |

| 5️⃣ Frise et liste des donnes | 6️⃣ Classement & sélecteur en direct |
|:---:|:---:|
| <img src="docs/screenshots/fr/05_deals.png" width="360" alt="Liste des donnes" /> | <img src="docs/screenshots/fr/06_board.png" width="360" alt="Classement" /> |
| *Frise verte/rouge des contrats, édition, saut, insertion ou réouverture en un geste.* | *Bascule Officiel / Belote / Gain-Perte en direct, podium, statistiques et feuille complète.* |

| 7️⃣ Courbe d’évolution | 8️⃣ Mode sombre Tapis vert & Réglages |
|:---:|:---:|
| <img src="docs/screenshots/fr/07_chart.png" width="360" alt="Courbe d’évolution" /> | <img src="docs/screenshots/fr/08_settings_dark.png" width="360" alt="Réglages mode sombre" /> |
| *Courbe cumulée ou par donne mise à jour en direct selon la méthode active.* | *Thème tapis vert nocturne, 6 langues, liste des joueurs habituels et règles.* |

</div>

---

## 🧮 Trois méthodes de comptage (interchangeables en direct)

| Méthode | Principe | Paramètres modifiables | Fidélité vs Officiel FFT *(étude sur 10 000 parties)* |
|:---|:---|:---|:---:|
| **Tarot français officiel (FFT)** | Somme nulle : $\pm(25 + \text{écart}) \times \text{contrat} \pm \text{Petit} \pm \text{Poignée} \pm \text{Chelem}$. Le demi-point va au camp vainqueur. | Base (`25`), multiplicateurs (`1/2/4/6`), Petit (`10`), Poignées (`20/30/40`), Chelems (`400/200/−200`), Misère (`10`). | Référence (`r = 1,000`, `100 %`) |
| **Simplifié — Façon Belote** | Scores positifs : l’Attaque garde ses points $\times$ contrat + primes, la Défense prend le reste ($91 - \text{Attaque}$). En cas de chute, l’Attaque marque `0` et la Défense empoche les `91` points. | Répartition (`Pondéré par rôle`, `Partage de cagnotte`, `Égal`), × contrat sur chute, primes. | **`r = 0,940`** · `84,5 %` même vainqueur (`92,8 %` à 3j) |
| **Ultra-simplifié — Gain / Perte** | Issue binaire sans calcul de points de cartes. 3 préréglages inclus : **Proxy FFT optimal** (`P +3/−2`, `A +2/−1`, `D 0/+1` × contrat), **Somme nulle** (`±2/±1/∓1` × contrat) et **Classique fixe** (`P ±2`, `A ±1`, `D 0/+1`). | Préréglages, × contrat (`1/2/4/6`), ajustement solo, et les 6 valeurs par rôle. | **`r = 0,958`** · **`86,6 %`** même vainqueur *(Proxy optimal)* |

Reproduisez l’étude sur 10 000 parties directement avec `src/model.js` :
```sh
npm run study
```

---

## 📷 Compteur de cartes & Photo IA locale (Bêta)

Ouvrez **Compter ou scanner les cartes** en phase Résultat :
1. **Compteur interactif instantané (100 % hors-ligne et fiable)** : pointez les bouts (`21`, `1 Petit`, `★ Excuse`), figures (`R`, `D`, `C`, `V`) et petites cartes (`+1/+5/+10`) pour un calcul immédiat et exact sur 91 points avec contrôle des multiples de plis.
2. **Double vérification des 2 tas (`78 / 91 / 3`)** : activez la **double vérification** (ou touchez le second tas) pour contrôler l’égalité exacte `78 cartes / 91 points / 3 bouts / 4 honneurs par rang` entre Attaque et Défense.
3. **Photo IA locale (Bêta expérimentale, zéro envoi serveur)** : dépliez **Photo IA locale (Bêta)** pour lancer un contrôle qualité photo instantané (flou, lumière, reflets) puis un modèle WebGPU/WASM local (`LFM2.5-VL-450M-ONNX` ~360 Mo ou `Qwen3-VL-2B-Instruct-ONNX` ~1,5 Go via Transformers.js). *Les petits modèles vision dans le navigateur restent expérimentaux sur un étalage de 15 à 50 cartes de Tarot : vérifiez toujours le décompte ci-dessus après photo.*

---

## 🚀 Lancer en local & Tests

```sh
git clone https://github.com/mayerwin/Tarot-Score-Keeper.git
cd Tarot-Score-Keeper
npm run serve          # Serveur local sur http://localhost:8000
npm ci && npm run test:all
```

---

## 📜 Licence

- **Code** : [Licence MIT](LICENSE) — **Erwin Mayer** ([github.com/mayerwin](https://github.com/mayerwin)).
- **Polices** : Fraunces & Instrument Sans (SIL Open Font License).
