<div align="center">

# ★ Le Tarot

**Offline-Punktezähler für Französisches Tarot (3–6+ Spieler)**<br>
<sub>Offizielle FFT-Regeln · Vereinfacht (Belote-Stil) · Ultra-vereinfacht (Sieg/Niederlage) · Live-91-Punkte-Regler & Schnellzähler</sub>

<br>

[![Online starten](https://img.shields.io/badge/▶%20Online%20starten-mayerwin.github.io-a8761f?style=for-the-badge)](https://mayerwin.github.io/Tarot-Score-Keeper/)

<br>

[![English](https://img.shields.io/badge/Language-English%20🇬🇧-lightgrey?style=flat-square)](README.md)
[![Français](https://img.shields.io/badge/Langue-Français%20🇫🇷-lightgrey?style=flat-square)](README.fr.md)
[![Deutsch](https://img.shields.io/badge/Sprache-Deutsch%20🇩🇪-blue?style=flat-square)](#)
[![Español](https://img.shields.io/badge/Idioma-Español%20🇪🇸-lightgrey?style=flat-square)](README.es.md)
[![Italiano](https://img.shields.io/badge/Lingua-Italiano%20🇮🇹-lightgrey?style=flat-square)](README.it.md)
[![Português](https://img.shields.io/badge/Língua-Português%20🇵🇹-lightgrey?style=flat-square)](README.pt.md)

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/ci.yml)
[![Pages](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/pages.yml?branch=main&label=GitHub%20Pages&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/pages.yml)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-2c6a44.svg?style=flat-square)](LICENSE)
![Laufzeit-Abhängigkeiten: 0](https://img.shields.io/badge/Abh%C3%A4ngigkeiten-0-2467a8.svg?style=flat-square)

</div>

---

## 🎯 Warum Le Tarot?

- 📶 **100 % Offline-First (PWA)**: Keine Laufzeitabhängigkeiten, lokale Schriftarten, inhaltsgehashter Service Worker.
- 🔄 **Live-Wechsel der Zählweise**: Wechsle jederzeit mitten im Spiel zwischen **Offiziell (FFT)**, **Belote-Stil** und **Ultra-vereinfacht** — alle Spiele werden sofort aus den Rohdaten neu berechnet.
- 🎚️ **Live-91-Punkte-Regler & Paar-Schnellzähler**: Zahl eintippen, am `0–91`-Regler schieben (Angriff & Verteidigung sofort sichtbar) oder paarweise mit **`+0,5 / +1 / +2 / +3 / +4 / +5`** zählen (+ Rückgängig und separater `+10` *Petit au bout*).
- 👑 **3–10 Spieler**: 3er-, 4er-, 5er-Tarot (*Appel au Roi* + Solo) sowie 6+ mit rotierendem Aussetzer (*Mort*).
- 🔗 **Teilen ohne Server**: Die gesamte Partie passt komprimiert in einen einzigen Link (`#g=…`).

---

## 📸 Screenshots

<div align="center">

| 1️⃣ Spieler & Sitzordnung | 2️⃣ Zählmethoden & Beispiele |
|:---:|:---:|
| <img src="docs/screenshots/de/01_setup_players.png" width="360" alt="Spieler" /> | <img src="docs/screenshots/de/02_setup_scoring.png" width="360" alt="Zählmethoden" /> |

| 3️⃣ Phase 1: Ansage | 4️⃣ Phase 2: Ergebnis, Regler & Zähler |
|:---:|:---:|
| <img src="docs/screenshots/de/03_play_contract.png" width="360" alt="Ansage" /> | <img src="docs/screenshots/de/04_play_result.png" width="360" alt="Ergebnis" /> |

| 5️⃣ Spiele-Übersicht | 6️⃣ Rangliste & Live-Umschalter |
|:---:|:---:|
| <img src="docs/screenshots/de/05_deals.png" width="360" alt="Spiele" /> | <img src="docs/screenshots/de/06_board.png" width="360" alt="Rangliste" /> |

| 7️⃣ Punktekurve | 8️⃣ Dunkelmodus & Einstellungen |
|:---:|:---:|
| <img src="docs/screenshots/de/07_chart.png" width="360" alt="Kurve" /> | <img src="docs/screenshots/de/08_settings_dark.png" width="360" alt="Einstellungen" /> |

</div>

---

## 🧮 Vergleich der drei Zählmethoden (10.000-Spiele-Studie)

| Methode | Prinzip | Korrelation vs. FFT | Gleicher Sieger |
|:---|:---|:---:|:---:|
| **Offizielles FFT-Tarot** | Nullsumme: $\pm(25 + \text{Differenz}) \times \text{Ansage} \pm \text{Boni}$ | `r = 1,000` | `100 %` |
| **Belote-Stil (Rollengewichtet)** | Kartenpunkte × Ansage + Boni; bei Verlust gehen alle 91 Punkte an die Verteidigung | **`r = 0,940`** | `84,5 %` (`92,8 %` bei 3 Sp.) |
| **Ultra-vereinfacht (Optimaler Proxy)** | Binär: `A +3/−2`, `P +2/−1`, `V 0/+1` × Ansage — ohne Kartenzählen | **`r = 0,958`** | **`86,6 %`** |

```sh
git clone https://github.com/mayerwin/Tarot-Score-Keeper.git
cd Tarot-Score-Keeper
npm run serve          # Lokal starten
npm run study          # 10.000-Spiele-Studie reproduzieren
npm ci && npm run test:all
```

---

## 📜 Lizenz

[MIT-Lizenz](LICENSE) — **Erwin Mayer** ([github.com/mayerwin](https://github.com/mayerwin)).
