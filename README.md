<div align="center">

# ★ Le Tarot

**An offline-first score keeper for French Tarot (3–6+ players)**<br>
<sub>Official FFT · Simplified Belote-style · Ultra-Simplified Win/Loss · On-Device Card Scanner</sub>

<br>

[![Play it online](https://img.shields.io/badge/▶%20Play%20online-mayerwin.github.io-a8761f?style=for-the-badge)](https://mayerwin.github.io/Tarot-Score-Keeper/)

<br>

[![English](https://img.shields.io/badge/Language-English%20🇬🇧-blue?style=flat-square)](#)
[![Français](https://img.shields.io/badge/Langue-Français%20🇫🇷-lightgrey?style=flat-square)](README.fr.md)
[![Deutsch](https://img.shields.io/badge/Sprache-Deutsch%20🇩🇪-lightgrey?style=flat-square)](README.de.md)
[![Español](https://img.shields.io/badge/Idioma-Español%20🇪🇸-lightgrey?style=flat-square)](README.es.md)
[![Italiano](https://img.shields.io/badge/Lingua-Italiano%20🇮🇹-lightgrey?style=flat-square)](README.it.md)
[![Português](https://img.shields.io/badge/Língua-Português%20🇵🇹-lightgrey?style=flat-square)](README.pt.md)

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/ci.yml)
[![Pages](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/pages.yml?branch=main&label=GitHub%20Pages&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/pages.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-2c6a44.svg?style=flat-square)](LICENSE)
![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20deps-0-2467a8.svg?style=flat-square)
![Languages: 6](https://img.shields.io/badge/languages-EN%20FR%20DE%20ES%20IT%20PT-8e44ad.svg?style=flat-square)

</div>

---

## 🎯 Why Le Tarot?

Real French Tarot evenings never fit inside a rigid spreadsheet:
- 👑 Playing at 3, 4, 5 (*Appel au Roi* + solo calls), or 6+ with a rotating *mort*.
- 🧮 Some tables swear by official FFT zero-sum math; friends around a kitchen table often prefer Belote-style points or a quick win/loss count — and want to compare standings under another rule mid-game.
- 📸 Counting 78 cards at midnight takes time and invites half-point disputes.
- 🚶 Someone arrives late, someone leaves early, a deal is mis-entered three hands ago, or everyone passes (*Passe générale*).

**Le Tarot was built for the real card table:**
- 📶 **100% Offline-First (PWA)**: Zero runtime dependencies, self-hosted fonts, content-addressed Service Worker precache.
- 🔄 **Live Mid-Game Scoring Switcher**: Switch between **Official FFT**, **Belote-style**, and **Ultra-Simplified** at any moment — every deal recomputes instantaneously from its raw atomic data.
- 📷 **Card Counter & Experimental AI Photo Scanner**: Tap oudlers (`21`, `1`, `★`), honors (`R/D/C/V`), and low cards for an instant, mathematically checked 91-point count — with an optional **Two-Pile Verification Mode** (`78 cards / 91 points / 3 oudlers`) and an opt-in local WebGPU Vision AI beta (`LFM2.5-VL` / `Qwen3-VL`, zero server upload).
- 🔗 **Zero-Server Sharing**: Compress an entire finished game (players, deals, bonuses, rules) into one compact URL fragment (`#g=…`).

---

## 📸 Interface Showcase

<div align="center">

| 1️⃣ Setup — Players & Seating | 2️⃣ Setup — Scoring Methods & Examples |
|:---:|:---:|
| <img src="docs/screenshots/en/01_setup_players.png" width="360" alt="Setup — Players" /> | <img src="docs/screenshots/en/02_setup_scoring.png" width="360" alt="Setup — Scoring Methods" /> |
| *3–10 seats, persistent regulars roster, autocomplete, drag/keyboard reorder.* | *3 scoring methods with plain-language explanations, live examples, and editable parameters.* |

| 3️⃣ Deal — Phase 1: Contract | 4️⃣ Deal — Phase 2: Result & Card Scanner |
|:---:|:---:|
| <img src="docs/screenshots/en/03_play_contract.png" width="360" alt="Play — Contract Phase" /> | <img src="docs/screenshots/en/04_play_result.png" width="360" alt="Play — Result Phase" /> |
| *Taker selection in bidding order, Prise → Garde Contre, Called King reminder, All-pass.* | *Partner/Solo, Oudlers, Attack or Defense 91-point entry, Scan cards button, Bonuses.* |

| 5️⃣ Deals Timeline & Ledger | 6️⃣ Standings & Live Method Switcher |
|:---:|:---:|
| <img src="docs/screenshots/en/05_deals.png" width="360" alt="Deals Timeline" /> | <img src="docs/screenshots/en/06_board.png" width="360" alt="Standings and Scoreboard" /> |
| *Color-coded win/loss contract timeline, tap any deal to edit, skip, insert, or reopen.* | *Switch Official / Belote / Win-Loss live on top, podium, Taken stats, deal-by-deal grid.* |

| 7️⃣ Score Evolution Curve | 8️⃣ Baize Dark Mode & Settings |
|:---:|:---:|
| <img src="docs/screenshots/en/07_chart.png" width="360" alt="Score Evolution Chart" /> | <img src="docs/screenshots/en/08_settings_dark.png" width="360" alt="Dark Baize Settings" /> |
| *Cumulative or per-deal SVG curves that adapt immediately to the active scoring method.* | *Card-table baize dark theme, 6 languages, persistent player roster, editable rules.* |

</div>

---

## 🧮 Three Scoring Methods (Switchable Live Mid-Game)

Every deal stores raw atomic Tarot facts (taker, partner/solo, bid, oudlers, Attack card points, Petit au bout, Poignée, Chelem, Misère, adjustments), so you can switch methodologies anytime without re-entering a single hand.

| Method | How it works | Configurable parameters | Accuracy vs Official FFT *(10,000-game study)* |
|:---|:---|:---|:---:|
| **Official French Tarot (FFT)** | Zero-sum: $\pm(\text{base} + \lvert \text{pts} - \text{target}\rvert) \times \text{contract} \pm \text{Petit} \pm \text{Poignée} \pm \text{Chelem}$. Half-points go to the winning camp. | Base (`25`), contract multipliers (`1/2/4/6`), Petit (`10`), Poignées (`20/30/40`), Chelems (`400/200/−200`), optional Misère (`10`). | Ground truth (`r = 1.000`, `100%`) |
| **Simplified — Belote-style** | Non-negative: Attack keeps its card points $\times$ contract + bonuses and Defense keeps the rest ($91 - \text{Attack}$). If Attack fails, Attack scores `0` and Defense takes all `91` points. | Team split (`Role-weighted`, `Shared pool`, `Flat`), multiply 91 on fail, multipliers, bonuses. | **`r = 0.940`** · `84.5%` winner match (`92.8%` at 3p) |
| **Ultra-Simplified — Win / Loss** | Binary outcome only — zero card-point arithmetic required. Ships with three presets: **Optimal FFT Proxy** (`T +3/−2`, `P +2/−1`, `D 0/+1` × contract), **Zero-Sum Twin** (`±2/±1/∓1` × contract), and **Classic Flat** (`T ±2`, `P ±1`, `D 0/+1`). | Presets, scale by contract (`1/2/4/6`), solo defender scaling, and all 6 per-role win/loss weights. | **`r = 0.958`** · **`86.6%`** winner match *(Optimal Proxy)* |

Run the full 10,000-game benchmark yourself directly against `src/model.js`:
```sh
npm run study
```

---

## 📷 Card Counter & On-Device Vision AI (Beta)

Open **Count or scan the cards** during the Result phase:
1. **Instant Interactive Card Counter (100% Offline & Reliable)**: Tap any Oudler (`21`, `1 Petit`, `★ Excuse`), court card (`R`, `D`, `C`, `V`), and low-card count (with `+1/+5/+10` chips) for an immediate, exact 91-point breakdown and trick-multiple check.
2. **Two-Pile Cross-Verification (`78 / 91 / 3`)**: Toggle **Two-pile verification mode** (or tap **Also scan other pile**) to verify exact `78 cards / 91 points / 3 oudlers / 4 of each honor` invariants across Attack and Defense.
3. **Experimental Local Vision AI (Opt-In, Zero Upload)**: Expand **On-device AI photo scan (Beta)** to run a pure-JS photo quality gate (blur/darkness/glare/resolution) followed by local WebGPU/WASM inference (`LFM2.5-VL-450M-ONNX` ~360 MB or `Qwen3-VL-2B-Instruct-ONNX` ~1.5 GB via Transformers.js). *Note: small client-side browser VLMs are still experimental on full 15–50 card Tarot spreads, so always review and adjust the tally above after scanning.*

---

## ✨ Real-World Table Flexibility

- **3–10 Players**: Full 3p, 4p, 5p (*Appel au Roi* + optional Called King reminder + Solo), and 6+ players with optional auto-rotating *mort*.
- **Enter Either Pile**: Toggle **Attack’s pile** or **Defense’s pile** — the complement to 91 computes automatically.
- **Full Mid-Game Editing**: Add a late arrival (with optional starting score), withdraw or restore a player, drag/keyboard-reorder seats, change dealer, insert/skip/reopen/delete any deal, or record *Passe générale*.
- **Exports & Sharing**: Zero-server shareable URLs (`deflate-raw` + `base64url`), formula-injection-safe CSV + full JSON exports, and multi-tab `localStorage` conflict protection.

---

## 🌐 Multilingual Support

Fully localized into **6 languages** with native `Intl` plurals, numbers, and dates:

| Language | Code | Documentation |
|:---|:---:|:---:|
| 🇬🇧 **English** | `en` | [README.md](README.md) |
| 🇫🇷 **Français** | `fr` | [README.fr.md](README.fr.md) |
| 🇩🇪 **Deutsch** | `de` | [README.de.md](README.de.md) |
| 🇪🇸 **Español** | `es` | [README.es.md](README.es.md) |
| 🇮🇹 **Italiano** | `it` | [README.it.md](README.it.md) |
| 🇵🇹 **Português (PT)** | `pt` | [README.pt.md](README.pt.md) |

---

## 🚀 Running Locally & Testing

No build step or bundler needed — pure vanilla ES modules:

```sh
git clone https://github.com/mayerwin/Tarot-Score-Keeper.git
cd Tarot-Score-Keeper
npm run serve          # Serve locally at http://localhost:8000
```

```sh
npm ci                 # Dev tooling only (Playwright)
npm test               # 124 unit tests (Node test runner)
npm run test:e2e       # 38 browser E2E tests (Playwright)
npm run test:all       # Full test suite
npm run study          # Reproduce the 10,000-game scoring study
```

---

## 📜 License & Credits

- **Source Code**: [MIT License](LICENSE).
- **Author**: **Erwin Mayer** ([github.com/mayerwin](https://github.com/mayerwin)).
- **Typefaces**: [Fraunces](https://fonts.google.com/specimen/Fraunces) and [Instrument Sans](https://fonts.google.com/specimen/Instrument+Sans) (SIL Open Font License).

<div align="center">
<sub>Made for a real Tarot table. ★🃏</sub>
</div>
