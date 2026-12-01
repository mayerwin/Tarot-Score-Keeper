<div align="center">

# ★ Le Tarot

**Marcador de pontos offline-first para Tarot francês (3–6+ jogadores)**<br>
<sub>Oficial FFT · Simplificado estilo Belote · Ultra-simplificado Vitória/Derrota · Cursor 91 pts e Teclado rápido</sub>

<br>

[![Abrir online](https://img.shields.io/badge/▶%20Abrir%20online-mayerwin.github.io-a8761f?style=for-the-badge)](https://mayerwin.github.io/Tarot-Score-Keeper/)

<br>

[![English](https://img.shields.io/badge/Language-English%20🇬🇧-lightgrey?style=flat-square)](README.md)
[![Français](https://img.shields.io/badge/Langue-Français%20🇫🇷-lightgrey?style=flat-square)](README.fr.md)
[![Deutsch](https://img.shields.io/badge/Sprache-Deutsch%20🇩🇪-lightgrey?style=flat-square)](README.de.md)
[![Español](https://img.shields.io/badge/Idioma-Español%20🇪🇸-lightgrey?style=flat-square)](README.es.md)
[![Italiano](https://img.shields.io/badge/Lingua-Italiano%20🇮🇹-lightgrey?style=flat-square)](README.it.md)
[![Português](https://img.shields.io/badge/Língua-Português%20🇵🇹-blue?style=flat-square)](#)

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/ci.yml)
[![Pages](https://img.shields.io/github/actions/workflow/status/mayerwin/Tarot-Score-Keeper/pages.yml?branch=main&label=GitHub%20Pages&style=flat-square)](https://github.com/mayerwin/Tarot-Score-Keeper/actions/workflows/pages.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-2c6a44.svg?style=flat-square)](LICENSE)
![Dependências: 0](https://img.shields.io/badge/depend%C3%AAncias-0-2467a8.svg?style=flat-square)

</div>

---

## 🎯 Porquê Le Tarot?

- 📶 **100 % Offline-First (PWA)**: Zero dependências em execução, tipos de letra locais e Service Worker com hash de conteúdo.
- 🔄 **Troca de método em direto**: Alterne a qualquer momento entre **Oficial FFT**, **Estilo Belote** e **Ultra-simplificado** — todas as jogadas são recalculadas de imediato a partir dos dados base.
- 🎚️ **Cursor de 91 pts em direto e teclado rápido por pares**: Introduz o número, desliza entre `0` e `91` vendo Ataque e Defesa no momento, ou conta duas a duas com **`+0,5 / +1 / +2 / +3 / +4 / +5`** (+ Desfazer e prémio `+10` *Petit au bout* em separado).
- 👑 **3–10 jogadores**: 3, 4, 5 jogadores (*Chamada ao Rei* + a solo) e 6+ com *morto* rotativo.
- 🔗 **Partilha sem servidor**: Todo o jogo comprimido numa única ligação (`#g=…`).

---

## 📸 Galeria

<div align="center">

| 1️⃣ Configuração — Jogadores | 2️⃣ Configuração — Métodos de pontuação |
|:---:|:---:|
| <img src="docs/screenshots/pt/01_setup_players.png" width="360" alt="Jogadores" /> | <img src="docs/screenshots/pt/02_setup_scoring.png" width="360" alt="Métodos" /> |

| 3️⃣ Fase 1: Contrato | 4️⃣ Fase 2: Resultado, Cursor e Teclado |
|:---:|:---:|
| <img src="docs/screenshots/pt/03_play_contract.png" width="360" alt="Contrato" /> | <img src="docs/screenshots/pt/04_play_result.png" width="360" alt="Resultado" /> |

| 5️⃣ Lista de jogadas | 6️⃣ Classificação e seletor em direto |
|:---:|:---:|
| <img src="docs/screenshots/pt/05_deals.png" width="360" alt="Jogadas" /> | <img src="docs/screenshots/pt/06_board.png" width="360" alt="Classificação" /> |

| 7️⃣ Curva de evolução | 8️⃣ Modo escuro e Definições |
|:---:|:---:|
| <img src="docs/screenshots/pt/07_chart.png" width="360" alt="Curva" /> | <img src="docs/screenshots/pt/08_settings_dark.png" width="360" alt="Definições" /> |

</div>

---

## 🧮 Comparação dos 3 métodos (estudo de 10 000 jogos)

| Método | Regra | Correlação vs FFT | Mesmo vencedor |
|:---|:---|:---:|:---:|
| **Tarot francês oficial (FFT)** | Soma zero: $\pm(25 + \text{diferença}) \times \text{contrato} \pm \text{prémios}$ | `r = 1,000` | `100 %` |
| **Estilo Belote (Ponderado por papel)** | Pontos das cartas × contrato + prémios; se o Ataque falhar, a Defesa leva todos os 91 | **`r = 0,940`** | `84,5 %` (`92,8 %` a 3j) |
| **Ultra-simplificado (Proxy ótimo)** | Binário: `P +3/−2`, `A +2/−1`, `D 0/+1` × contrato — sem contar pontos | **`r = 0,958`** | **`86,6 %`** |

```sh
git clone https://github.com/mayerwin/Tarot-Score-Keeper.git
cd Tarot-Score-Keeper
npm run serve && npm run study
```

---

## 📜 Licença

[Licença MIT](LICENSE) — **Erwin Mayer** ([github.com/mayerwin](https://github.com/mayerwin)).
