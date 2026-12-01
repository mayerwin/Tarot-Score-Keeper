<div align="center">

# ★ Le Tarot

**Segnapunti offline-first per il Tarot francese (3–6+ giocatori)**<br>
<sub>Ufficiale FFT · Semplificato stile Belote · Ultra-semplificato Vittoria/Sconfitta · Cursore 91 pt e Tastierino rapido</sub>

<br>

[![Apri online](https://img.shields.io/badge/▶%20Apri%20online-mayerwin.github.io-a8761f?style=for-the-badge)](https://mayerwin.github.io/Tarot-Score-Keeper/)

<br>

[![English](https://img.shields.io/badge/Language-English%20🇬🇧-lightgrey?style=flat-square)](README.md)
[![Français](https://img.shields.io/badge/Langue-Français%20🇫🇷-lightgrey?style=flat-square)](README.fr.md)
[![Deutsch](https://img.shields.io/badge/Sprache-Deutsch%20🇩🇪-lightgrey?style=flat-square)](README.de.md)
[![Español](https://img.shields.io/badge/Idioma-Español%20🇪🇸-lightgrey?style=flat-square)](README.es.md)
[![Italiano](https://img.shields.io/badge/Lingua-Italiano%20🇮🇹-blue?style=flat-square)](#)
[![Português](https://img.shields.io/badge/Língua-Português%20🇵🇹-lightgrey?style=flat-square)](README.pt.md)

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/ci.yml)
[![Pages](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/pages.yml?branch=main&label=GitHub%20Pages&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/pages.yml)
[![Licenza: MIT](https://img.shields.io/badge/licenza-MIT-2c6a44.svg?style=flat-square)](LICENSE)
![Dipendenze: 0](https://img.shields.io/badge/dipendenze-0-2467a8.svg?style=flat-square)

</div>

---

## 🎯 Perché Le Tarot?

- 📶 **100 % Offline-First (PWA)**: Zero dipendenze a runtime, font locali e Service Worker con hash dei contenuti.
- 🔄 **Cambio metodo in diretta**: Passa in qualsiasi momento tra **Ufficiale FFT**, **Stile Belote** e **Ultra-semplificato** — tutte le mani vengono ricalcolate all’istante dai dati grezzi.
- 🎚️ **Cursore 91 pt in diretta e tastierino rapido a coppie**: Inserisci il numero, trascina il cursore `0–91` vedendo subito Attacco e Difesa, oppure conta due carte alla volta con **`+0,5 / +1 / +2 / +3 / +4 / +5`** (+ Annulla e premio `+10` *Petit au bout* separato).
- 👑 **3–10 giocatori**: 3, 4, 5 giocatori (*Chiamata al Re* + da solo) e 6+ con *morto* a rotazione.
- 🔗 **Condivisione senza server**: L’intera partita compressa in un solo link (`#g=…`).

---

## 📸 Galleria

<div align="center">

| 1️⃣ Configurazione — Giocatori | 2️⃣ Configurazione — Metodi di calcolo |
|:---:|:---:|
| <img src="docs/screenshots/it/01_setup_players.png" width="360" alt="Giocatori" /> | <img src="docs/screenshots/it/02_setup_scoring.png" width="360" alt="Metodi" /> |

| 3️⃣ Fase 1: Contratto | 4️⃣ Fase 2: Risultato, Cursore e Tastierino |
|:---:|:---:|
| <img src="docs/screenshots/it/03_play_contract.png" width="360" alt="Contratto" /> | <img src="docs/screenshots/it/04_play_result.png" width="360" alt="Risultato" /> |

| 5️⃣ Elenco mani | 6️⃣ Classifica e selettore in diretta |
|:---:|:---:|
| <img src="docs/screenshots/it/05_deals.png" width="360" alt="Mani" /> | <img src="docs/screenshots/it/06_board.png" width="360" alt="Classifica" /> |

| 7️⃣ Curva di andamento | 8️⃣ Tema scuro e Impostazioni |
|:---:|:---:|
| <img src="docs/screenshots/it/07_chart.png" width="360" alt="Curva" /> | <img src="docs/screenshots/it/08_settings_dark.png" width="360" alt="Impostazioni" /> |

</div>

---

## 🧮 Confronto tra i 3 metodi (studio su 10.000 partite)

| Metodo | Regola | Correlazione vs FFT | Stesso vincitore |
|:---|:---|:---:|:---:|
| **Tarot francese ufficiale (FFT)** | Somma zero: $\pm(25 + \text{scarto}) \times \text{contratto} \pm \text{premi}$ | `r = 1,000` | `100 %` |
| **Stile Belote (Ponderato per ruolo)** | Punti carte × contratto + premi; in caso di caduta la Difesa prende tutti i 91 | **`r = 0,940`** | `84,5 %` (`92,8 %` a 3g) |
| **Ultra-semplificato (Proxy ottimale)** | Binario: `P +3/−2`, `C +2/−1`, `D 0/+1` × contratto — senza contare punti | **`r = 0,958`** | **`86,6 %`** |

```sh
git clone https://github.com/mayerwin/Tarot-Score-Keeper.git
cd Tarot-Score-Keeper
npm run serve && npm run study
```

---

## 📜 Licenza

[Licenza MIT](LICENSE) — **Erwin Mayer** ([github.com/mayerwin](https://github.com/mayerwin)).
