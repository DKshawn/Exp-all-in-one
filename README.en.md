# Exp-all-in-one

[日本語](README.md) · [中文](README.zh-CN.md) · [English](README.en.md)

This platform offers six experiment modules for economics classes. The interface opens in Japanese. Use the globe icon in the header to switch to Chinese or English.

[Teacher entry](https://exp-all-in-one.vercel.app/teacher) · [Student entry](https://exp-all-in-one.vercel.app) (the teacher entry has a separate URL)

## Experiments

| Experiment area               | Overview                                                                                                                                                                                                                                                                                                                                          | Guide                                                    | Demo                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| Double Auction                | Compare how prices form in continuous double auctions (CDA), call markets, and posted-offer markets.                                                                                                                                                                                                                                              | [Flow and rules](docs/guide/en/double-auction.md)        | [Demo Model](https://exp-all-in-one.vercel.app/demo)           |
| EMH                           | Two asset market experiments examine how prices reflect information when dividends are fixed or determined by a draw.                                                                                                                                                                                                                             | [Flow and rules](docs/guide/en/emh.md)                   | [Demo Model](https://exp-all-in-one.vercel.app/emh/demo)       |
| Judgement under Uncertainty   | Fourteen tasks explore judgment under uncertainty, including anchoring, probabilistic inference, and hindsight bias.                                                                                                                                                                                                                              | [Flow and data](docs/guide/en/judgment.md)               | [Demo Model](https://exp-all-in-one.vercel.app/judgment/demo)  |
| Stochastic Evolutionary Games | Observe how strategies evolve in groups through four modes, covering coordination, Nash demand, and two Stag Hunt variants (research and neighbors).                                                                                                                                                                                              | [Rules and data](docs/guide/en/evolution.md)             | [Demo Model](https://exp-all-in-one.vercel.app/evolution/demo) |
| Public Goods Games            | A four-step tour shows labels under the score calculation. Timers use red digits. Senior and Integrated use bars for a five-item quiz and pre-task. Each pre-task choice advances to the next unanswered row. The first prediction after each swap refers to the new group. Integrated compares fixed groups with groups that swap members twice. | [Rules and data](docs/guide/en/pgg.md)                   | [Demo Model](https://exp-all-in-one.vercel.app/pgg/demo)       |
| Matching                      | Two studies examine how applicants rank firms under different matching rules (Chen–Sönmez) and how firms use the available candidate information to decide whom to accept across market sizes and list lengths (Kojima–Pathak).                                                                                                                   | [Screen tour, rules and data](docs/guide/en/matching.md) | [Demo Model](https://exp-all-in-one.vercel.app/matching/demo)  |

## Get started

```mermaid
---
config:
  theme: base
  look: classic
  layout: dagre
  htmlLabels: true
  flowchart:
    rankSpacing: 24
    wrappingWidth: 180
---
flowchart LR
    accTitle: Classroom workflow
    accDescr: The teacher creates a room and shares the entry and code. Students join with their student ID and PIN, or a participation ticket for the public goods game. The teacher starts the experiment, students participate, and the teacher downloads results.
    A["1 · Teacher<br/>Sign in and select<br/>Create and share room"]
    B["2 · Students<br/>Code, student ID, PIN<br/>Join and wait"]
    C["3 · Session<br/>Teacher starts<br/>Students participate"]
    D["4 · Teacher<br/>Download results<br/>Discuss in class"]
    A --> B --> C --> D
    classDef teacher fill:#eeeefd,stroke:#5456c7,color:#22283d
    classDef shared fill:#f6f7fb,stroke:#6a7287,color:#22283d
    class A,D teacher
    class B,C shared
```

Teachers create a room and share its code. Students join using their student ID and PIN. In Public Goods Games, the study team handles consent separately. Students validate their ticket and select 実験説明へ to enter. Teachers explain the rules and can download the results after the experiment.

Teachers can sign in with their teacher key to try the demos or reopen a room through **Room management** on the teacher home page.

[Illustrated instructions, re-entry, and room management](docs/guide/en/classroom.md) · [Using Demo Model](docs/guide/en/demo.md)

## Development and materials

Built with Next.js / React / TypeScript, deployed on Vercel + Neon PostgreSQL, and run with Node.js 24.x. Released experiments are independent modules maintained together on `main`.

The **Documentation sync** PR check warns about missing Japanese, Chinese, or English updates to READMEs and related guides.

- [Local setup, environment variables, deployment, and verification](docs/guide/en/development.md)
- [Architecture and development policy](docs/architecture.md)
- [Experiment materials index (Japanese and original materials)](material/README.md)
- [EMH source materials and protocol mapping (Japanese)](docs/experiments/emh.md)
- [EMH Experiment 2 AI student program](ai-emh/README.en.md)
- [Judgment sources, implementation scope, and limitations](docs/upstream/judgment/README.en.md)
- [Migration and verification record](docs/releases/unified-platform-migration.md)

[GitHub and issue tracker](https://github.com/DKshawn/Exp-all-in-one/issues) · [Vercel project](https://vercel.com/dkshawns-projects/exp-all-in-one)
