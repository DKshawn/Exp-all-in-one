# Exp-all-in-one

[日本語](README.md) · [中文](README.zh-CN.md) · [English](README.en.md)

経済学の授業で使える6分野の実験を収録しています。初期表示は日本語で、ヘッダーの地球アイコンから中国語・英語にも切り替えられます。

[教員入口](https://exp-all-in-one.vercel.app/teacher) · [学生入口](https://exp-all-in-one.vercel.app)（教員入口は学生画面とは別のURLです）

## 実験

教員画面の「実験を組み合わせる」で 2〜6 件を選び、順番を決められます。同じカードから Chen–Sönmez と Kojima–Pathak のように複数の実験を個別に選べます。学生は共通コードで一度入室し、教員が次の実験に切り替えます。「全実験のデータを一括保存」で、実施順と実験名ごとに CSV をまとめた ZIP を保存できます。[複数の実験を行う手順](docs/guide/ja/classroom.md)

| 実験分野                      | 内容                                                                                                                                                                                                            | ガイド                                                  | デモ                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| Double Auction                | 連続ダブルオークション（CDA）、一括約定市場、売り手価格提示市場の3つの制度で、取引価格の決まり方を比較します。                                                                                                  | [実施とルール](docs/guide/ja/double-auction.md)         | [Demo Model](https://exp-all-in-one.vercel.app/demo)           |
| EMH                           | 固定配当と抽選配当の2つの資産市場実験で、取引価格が情報をどのように反映するかを調べます。                                                                                                                       | [実施とルール](docs/guide/ja/emh.md)                    | [Demo Model](https://exp-all-in-one.vercel.app/emh/demo)       |
| Judgement under Uncertainty   | アンカリング、確率推論、後知恵バイアスなどを扱う14の課題を通じて、不確実な状況での判断を調べます。                                                                                                              | [実施と記録](docs/guide/ja/judgment.md)                 | [Demo Model](https://exp-all-in-one.vercel.app/judgment/demo)  |
| Stochastic Evolutionary Games | 協調ゲーム、ナッシュ要求ゲーム、鹿兎ゲーム（研究版・近傍対戦版）の4種類で、集団内の戦略の変化を観察します。                                                                                                     | [ルールとデータ](docs/guide/ja/evolution.md)            | [Demo Model](https://exp-all-in-one.vercel.app/evolution/demo) |
| Public Goods Games            | 教授案はA/B/Cの3条件です。先輩案と統合案は70〜100人で全24回、入替は2回です。先輩案は退出者を表示します。先輩案 Pilot は1人から開始でき、ロボットで10人単位に補います。                                          | [ルールとデータ](docs/guide/ja/pgg.md)                  | [Demo Model](https://exp-all-in-one.vercel.app/pgg/demo)       |
| Matching                      | 2つの実験で、制度によって応募者が申告する志望順位がどう変わるか（Chen–Sönmez）と、市場規模と志望リストの長さが異なるとき、企業が候補について与えられた情報をもとに誰を受け入れるか（Kojima–Pathak）を調べます。 | [画面ガイド・ルール・データ](docs/guide/ja/matching.md) | [Demo Model](https://exp-all-in-one.vercel.app/matching/demo)  |

## 使い始める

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
    accTitle: 授業での使い方
    accDescr: 教員が入室項目を選びます。学生はコードを入力し、表示された項目を記入します。再入室と判別できた場合は「再入室する」と表示されます。教員は出席表と結果を保存できます。
    A["1 · 教員<br/>ログイン・実験選択<br/>ルーム作成・共有"]
    B["2 · 学生<br/>コードを入力<br/>表示項目を記入<br/>入室して待つ"]
    C["3 · 実施<br/>教員が開始<br/>学生が参加"]
    D["4 · 教員<br/>データを保存<br/>授業で振り返る"]
    A --> B --> C --> D
    classDef teacher fill:#eeeefd,stroke:#5456c7,color:#22283d
    classDef shared fill:#f6f7fb,stroke:#6a7287,color:#22283d
    class A,D teacher
    class B,C shared
```

ルーム作成時はニックネームと学籍番号が選択されています。再入室用の暗証番号（数字4桁）は必要に応じて教員が有効にできます。学籍番号と暗証番号の少なくとも一方が必要です。学生はコードを入力し、表示された項目を記入します。暗証番号がオフの場合、再入室には学籍番号だけを使います。教員は出席表と個人別結果の CSV で収集した情報を確認できます。[再入室の条件](docs/guide/ja/classroom.md)は設定によって変わります。公共財ゲームの研究参加への同意は別に取得します。

全実験の学生入口では、ルームの確認中に通信が途切れても、入力内容を保ったまま自動で再確認します。確認後は学生が入室ボタンを押します。

Chen と Kojima の正式実験では、再接続時や画面に戻ったときに進行状況を自動で確認します。学生の送信結果が不明な場合は保存状況を確認し、同じ手順で未提出のときだけ一度再送します。

Chen では学生の志望順位を並行して保存し、グループごとに集計します。全グループがそろうか締切を迎えると、全員で次の回に進みます。正式実験とデモでは、提出直後に次の回に進んだ場合も、提出した回の番号を表示します。

Kojima の正式ルームとデモでは「終了時に報酬を表示」は初期設定でオフです。設定は学生の終了画面だけに適用され、教員画面と CSV には報酬が残ります。

少人数の予備実験では「実験プリセット」で「先輩案 Pilot（自動補充）」を選びます。事前課題を終えた1人から開始できます。13人ならロボット7体を加え、5人ずつ4組を作ります。通常の先輩案と統合案は70人以上が必要です。[Pilot のデモ](https://exp-all-in-one.vercel.app/pgg/demo?preset=senior-pilot&size=13)

先輩案と先輩案 Pilot、統合案では、6回の予想の制限時間は各30秒です。建室時とデモの設定画面で、一括または回ごとに変更できます。

PGG の教員画面では「参加者の進捗」で入室時の学籍番号、各自の段階、直近の理解問題の正答率と正答数を確認できます。未提出は「未提出」と表示します。ラウンド別結果も同じ画面に表示します。

すべてのプリセットで限界個人還元率 α を設定できます。初期値は 0.4 です。0.21 から 0.01 刻みで、1 以上の値も指定できます。

[公共財ゲーム](docs/guide/ja/pgg.md)の先輩案と統合案では、各自が説明を読み終えると理解問題に進みます。問3では全員がグループ口座に振り込まなかった場合の得点を入力し、問5では時間切れ時の配分を選びます。最初の1人が説明を終えると、全員共通のタイマー（初期値6分）が動きます。在室者が70人以上で全員が全問正解するか、時間切れ後に教員が全体解説を終えると、全員で事前課題に進みます。デモでは、保存済みの進行状況の確認が終わると、設定の変更と開始・再開ができます。

Chen–Sönmez の実験設定は、入室者が0人でも自動保存されます。「設定を保存」で今すぐ保存できます。正式実験はルームごとに、デモは同じブラウザに設定が残ります。「完全情報」を選ぶと、学生画面には企業の優先順位と応募者別の得点表が上から順に表示されます。Boston、DA、TTC の3項目をドラッグすると、左から順に各ラウンドのアルゴリズムを指定できます。

Chen–Sönmez では、入室時に応募者であることが表示され、グループ分け後に自分の応募者番号が分かります。

[Chen–Sönmez](docs/guide/ja/matching.md) の正式実験とデモは各回120秒が初期値で、無制限にもできます。教員は30秒延長するか、確認後10秒で締め切れます。締切時に未提出の席はロボットが得点順に代理提出し、本人はその回のみ0点です。次の回は再び本人が操作できます。CSV はマッチング得点と本人の得点を分けて記録します。

教員用キーでログインすると、各実験のデモを試せます。作成したルームは教員トップの「ルーム管理」から再び開けます。

[画面で見る使い方・再入室・ルーム管理](docs/guide/ja/classroom.md) · [Demo Model の使い方](docs/guide/ja/demo.md)

## 開発と資料

Next.js / React / TypeScript、Vercel + Neon PostgreSQL。Node.js 24.x を使います。正式な実験は同じ `main` で独立モジュールとして管理します。

PR の **Documentation sync** チェックは、日中英の README と関連ガイドの更新漏れを警告します。

- [ローカル起動・環境変数・デプロイ・検証](docs/guide/ja/development.md)
- [構成と開発方針（English）](docs/architecture.md)
- [実験資料](material/README.md)
- [EMH の原資料と実施条件](docs/experiments/emh.md)
- [EMH 実験2 AI 学生プログラム](ai-emh/README.md)
- [Judgment の原典・実施範囲・制約](docs/upstream/judgment/README.md)
- [移行・検証記録（English）](docs/releases/unified-platform-migration.md)

[GitHub・問い合わせ](https://github.com/DKshawn/Exp-all-in-one/issues) · [Vercel プロジェクト](https://vercel.com/dkshawns-projects/exp-all-in-one)
