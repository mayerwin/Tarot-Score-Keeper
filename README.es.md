<div align="center">

# ★ Le Tarot

**Anotador sin conexión para Tarot francés (3–6+ jugadores)**<br>
<sub>Oficial FFT · Simplificado estilo Belote · Ultra-simplificado Victoria/Derrota · Deslizador 91 pts y Teclado rápido</sub>

<br>

[![Abrir en línea](https://img.shields.io/badge/▶%20Abrir%20en%20l%C3%ADnea-mayerwin.github.io-a8761f?style=for-the-badge)](https://mayerwin.github.io/Tarot-Score-Keeper/)

<br>

[![English](https://img.shields.io/badge/Language-English%20🇬🇧-lightgrey?style=flat-square)](README.md)
[![Français](https://img.shields.io/badge/Langue-Français%20🇫🇷-lightgrey?style=flat-square)](README.fr.md)
[![Deutsch](https://img.shields.io/badge/Sprache-Deutsch%20🇩🇪-lightgrey?style=flat-square)](README.de.md)
[![Español](https://img.shields.io/badge/Idioma-Español%20🇪🇸-blue?style=flat-square)](#)
[![Italiano](https://img.shields.io/badge/Lingua-Italiano%20🇮🇹-lightgrey?style=flat-square)](README.it.md)
[![Português](https://img.shields.io/badge/Língua-Português%20🇵🇹-lightgrey?style=flat-square)](README.pt.md)

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/ci.yml)
[![Pages](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/pages.yml?branch=main&label=GitHub%20Pages&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/pages.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-2c6a44.svg?style=flat-square)](LICENSE)
![Dependencias: 0](https://img.shields.io/badge/dependencias-0-2467a8.svg?style=flat-square)

</div>

---

## 🎯 ¿Por qué Le Tarot?

- 📶 **100 % Offline-First (PWA)**: Cero dependencias en ejecución, fuentes locales y Service Worker con hash de contenido.
- 🔄 **Cambio de método en vivo**: Cambia en cualquier momento entre **Oficial FFT**, **Estilo Belote** y **Ultra-simplificado** — todas las manos se recalculan al instante a partir de los datos brutos.
- 🎚️ **Deslizador de 91 pts en vivo y teclado rápido por pares**: Escribe el número, desliza entre `0` y `91` viendo Ataque y Defensa al instante, o cuenta de dos en dos con **`+0,5 / +1 / +2 / +3 / +4 / +5`** (+ Deshacer y prima `+10` *Petit au bout* aparte).
- 👑 **3–10 jugadores**: 3, 4, 5 jugadores (*Llamada al Rey* + solo) y 6+ con descanso rotativo (*mort*).
- 🔗 **Compartir sin servidor**: Toda la partida cabe comprimida en un solo enlace (`#g=…`).

---

## 📸 Galería

<div align="center">

| 1️⃣ Configuración — Jugadores | 2️⃣ Configuración — Métodos de cálculo |
|:---:|:---:|
| <img src="docs/screenshots/es/01_setup_players.png" width="360" alt="Jugadores" /> | <img src="docs/screenshots/es/02_setup_scoring.png" width="360" alt="Métodos" /> |

| 3️⃣ Fase 1: Contrato | 4️⃣ Fase 2: Resultado, Deslizador y Teclado |
|:---:|:---:|
| <img src="docs/screenshots/es/03_play_contract.png" width="360" alt="Contrato" /> | <img src="docs/screenshots/es/04_play_result.png" width="360" alt="Resultado" /> |

| 5️⃣ Lista de manos | 6️⃣ Clasificación y selector en vivo |
|:---:|:---:|
| <img src="docs/screenshots/es/05_deals.png" width="360" alt="Manos" /> | <img src="docs/screenshots/es/06_board.png" width="360" alt="Clasificación" /> |

| 7️⃣ Curva de evolución | 8️⃣ Modo oscuro y Ajustes |
|:---:|:---:|
| <img src="docs/screenshots/es/07_chart.png" width="360" alt="Curva" /> | <img src="docs/screenshots/es/08_settings_dark.png" width="360" alt="Ajustes" /> |

</div>

---

## 🧮 Comparativa de los 3 métodos (estudio de 10 000 partidas)

| Método | Fórmula | Correlación vs FFT | Mismo ganador |
|:---|:---|:---:|:---:|
| **Tarot francés oficial (FFT)** | Suma cero: $\pm(25 + \text{diferencia}) \times \text{contrato} \pm \text{primas}$ | `r = 1,000` | `100 %` |
| **Estilo Belote (Ponderado por rol)** | Puntos de cartas × contrato + primas; si falla el Ataque, la Defensa se lleva los 91 | **`r = 0,940`** | `84,5 %` (`92,8 %` a 3j) |
| **Ultra-simplificado (Proxy óptimo)** | Binario: `T +3/−2`, `C +2/−1`, `D 0/+1` × contrato — sin contar puntos | **`r = 0,958`** | **`86,6 %`** |

```sh
git clone https://github.com/mayerwin/Tarot-Score-Keeper.git
cd Tarot-Score-Keeper
npm run serve && npm run study
```

---

## 📜 Licencia

[Licencia MIT](LICENSE) — **Erwin Mayer** ([github.com/mayerwin](https://github.com/mayerwin)).
