# Exp-all-in-one

[日本語](README.md) · [中文](README.zh-CN.md) · [English](README.en.md)

経済学の授業で使える6分野の実験を収録しています。初期表示は日本語で、ヘッダーの地球アイコンから中国語・英語にも切り替えられます。

[教員入口](https://exp-all-in-one.vercel.app/teacher) · [学生入口](https://exp-all-in-one.vercel.app)（教員入口は学生画面とは別のURLです）

## 実験

| 実験分野                      | 内容                                                                                                                                                                                                                                                                                                     | ガイド                                                  | デモ                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| Double Auction                | 連続ダブルオークション（CDA）、一括約定市場、売り手価格提示市場の3つの制度で、取引価格の決まり方を比較します。                                                                                                                                                                                           | [実施とルール](docs/guide/ja/double-auction.md)         | [Demo Model](https://exp-all-in-one.vercel.app/demo)           |
| EMH                           | 固定配当と抽選配当の2つの資産市場実験で、取引価格が情報をどのように反映するかを調べます。                                                                                                                                                                                                                | [実施とルール](docs/guide/ja/emh.md)                    | [Demo Model](https://exp-all-in-one.vercel.app/emh/demo)       |
| Judgement under Uncertainty   | アンカリング、確率推論、後知恵バイアスなどを扱う14の課題を通じて、不確実な状況での判断を調べます。                                                                                                                                                                                                       | [実施と記録](docs/guide/ja/judgment.md)                 | [Demo Model](https://exp-all-in-one.vercel.app/judgment/demo)  |
| Stochastic Evolutionary Games | 協調ゲーム、ナッシュ要求ゲーム、鹿兎ゲーム（研究版・近傍対戦版）の4種類で、集団内の戦略の変化を観察します。                                                                                                                                                                                              | [ルールとデータ](docs/guide/ja/evolution.md)            | [Demo Model](https://exp-all-in-one.vercel.app/evolution/demo) |
| Public Goods Games            | 点数配分で協力行動を調べます。4段階のガイドで2行の得点表示とメンバー名を確認できます。残り秒数は赤字です。先輩案と統合案は理解問題5問と事前課題にバーを表示します。事前課題で点数を選ぶと次の未回答欄に移ります。メンバーの交代直後は予想の設問が変わります。統合案は固定組と2回交換する組を比較します。 | [ルールとデータ](docs/guide/ja/pgg.md)                  | [Demo Model](https://exp-all-in-one.vercel.app/pgg/demo)       |
| Matching                      | 2つの実験で、制度によって応募者が申告する志望順位がどう変わるか（Chen–Sönmez）と、市場規模と志望リストの長さが異なるとき、企業が候補について与えられた情報をもとに誰を受け入れるか（Kojima–Pathak）を調べます。                                                                                          | [画面ガイド・ルール・データ](docs/guide/ja/matching.md) | [Demo Model](https://exp-all-in-one.vercel.app/matching/demo)  |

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
    accDescr: 教員がルームを作成し、学生がコードで入室。教員が開始し、学生が参加したあと、教員が結果をダウンロードします。
    A["1 · 教員<br/>ログイン・実験選択<br/>ルーム作成・共有"]
    B["2 · 学生<br/>コード・学籍番号・PIN<br/>入室して待つ"]
    C["3 · 実施<br/>教員が開始<br/>学生が参加"]
    D["4 · 教員<br/>データを保存<br/>授業で振り返る"]
    A --> B --> C --> D
    classDef teacher fill:#eeeefd,stroke:#5456c7,color:#22283d
    classDef shared fill:#f6f7fb,stroke:#6a7287,color:#22283d
    class A,D teacher
    class B,C shared
```

教員がルームを作ってコードを共有し、学生は学籍番号と暗証番号で入室します。公共財ゲームでは同意手続きを別に行い、学生は参加券の確認後に「実験説明へ」を押して入室します。教員は実験のルールを案内し、終了後に結果をダウンロードできます。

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
