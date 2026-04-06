# SpinTheStudy MVP 仕様書

## 1. 概要

### 1.1 目的
SpinTheStudy は、日々の学習時間を計測・記録・集計し、OpenAI API を利用した学習振り返り評価を提供する Web アプリケーションである。

MVP では以下を実現する。

- 学習開始 / 終了による時間計測
- 学習記録の保存、一覧表示、日別確認
- 学習時間の集計表示
- 学習記録の修正 / 削除
- AI による対象期間別の振り返り評価

### 1.2 想定ユーザー
- 初期段階では単一ユーザー
- 将来的にログイン機能を追加し、複数ユーザー対応を行う前提

### 1.3 非機能方針
- フロントエンドに OpenAI API キーは保持しない
- バックエンド経由で OpenAI API を呼び出す
- 型安全性を重視し、フロントエンド / バックエンドとも TypeScript を採用する
- MVP では動作優先としつつ、責務分離と拡張性は確保する

## 2. システム構成

### 2.1 全体構成
- フロントエンド: TypeScript ベースの SPA
- 配信: S3 + CloudFront
- バックエンド: AWS Lambda + API Gateway
- データストア: DynamoDB
- AI 連携: OpenAI API

### 2.2 採用候補技術
MVP の実装効率を優先し、以下を推奨する。

- フロントエンド: React + Vite + TypeScript
- UI: CSS Modules または Tailwind CSS
- 日付操作: dayjs
- カレンダー: react-calendar
- バックエンド: AWS Lambda (Node.js 20 / TypeScript)
- API 実装: AWS Lambda ハンドラ + 軽量ルーティング
- インフラ定義: AWS SAM または AWS CDK

補足:
- 既存リポジトリがないため、初回実装では `frontend` と `backend` を分離した monorepo 風の最小構成を推奨する

## 3. ディレクトリ構成案

```text
SpinTheStudy/
├─ docs/
│  └─ specification.md
├─ frontend/
│  ├─ src/
│  │  ├─ api/
│  │  ├─ components/
│  │  ├─ features/
│  │  │  ├─ records/
│  │  │  ├─ summary/
│  │  │  └─ ai-evaluation/
│  │  ├─ hooks/
│  │  ├─ lib/
│  │  ├─ types/
│  │  ├─ App.tsx
│  │  └─ main.tsx
│  ├─ .env.example
│  └─ package.json
├─ backend/
│  ├─ src/
│  │  ├─ handlers/
│  │  ├─ services/
│  │  ├─ repositories/
│  │  ├─ lib/
│  │  ├─ prompts/
│  │  ├─ types/
│  │  └─ index.ts
│  ├─ .env.example
│  ├─ template.yaml
│  └─ package.json
└─ README.md
```

## 4. 用語定義

- 学習記録: 1 回の学習セッションを表すデータ
- 計測中: フロントエンド上で学習開始後、終了前の状態
- 集計: 記録済み `durationMinutes` の合計値
- AI 評価: 対象期間の学習記録を要約し、改善提案を返す機能

## 5. データモデル

### 5.1 学習記録

```ts
export type StudyRecord = {
  recordId: string;
  userId: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  genre: string;
  comment: string;
  createdAt: string;
  updatedAt: string;
};
```

### 5.2 AI 評価結果

```ts
export type AiEvaluationResult = {
  summary: string;
  goodPoints: string[];
  improvements: string[];
  actions: string[];
  nextRecommendation: string;
};
```

### 5.3 固定値方針
- `userId` は初期実装では固定値 `demo-user` を使用する
- `genre` 未入力時は `"その他"`
- `comment` 未入力時は空文字 `""`

## 6. DynamoDB テーブル設計

### 6.1 テーブル名
`StudyRecords`

### 6.2 キー設計
- Partition Key: `userId` (String)
- Sort Key: `startAt` (String, ISO 8601)

### 6.3 属性
- `recordId`
- `endAt`
- `durationMinutes`
- `genre`
- `comment`
- `createdAt`
- `updatedAt`

### 6.4 GSI
MVP では以下の GSI を推奨する。

- `RecordIdIndex`
  - Partition Key: `recordId`

用途:
- `PUT /records/{recordId}`
- `DELETE /records/{recordId}`

補足:
- 将来的にユーザー別アクセス制御を追加する場合でも、`userId` を主キーとして維持しやすい
- 日付範囲取得は `userId + startAt` の Query で対応できる

## 7. 画面仕様

### 7.1 画面全体
- SPA 構成
- 上部または下部にタブを配置
- タブ:
  - 学習記録
  - 確認
  - AI評価

### 7.2 学習記録タブ

#### 表示項目
- 学習開始ボタン
- 学習終了ボタン
- 計測中の経過時間
- 保存フォーム
  - ジャンル入力
  - コメント入力
  - 保存ボタン

#### 振る舞い
- 初期状態では学習開始ボタンのみ有効
- 学習開始押下時:
  - `startAt` をフロントエンド状態に保持
  - タイマー表示を開始
  - 学習開始ボタンを無効化
  - 学習終了ボタンを有効化
- 学習終了押下時:
  - `endAt` を確定
  - 経過時間を分単位で算出
  - 秒未満は切り捨て
  - 保存フォームを表示
- 保存押下時:
  - `POST /records` を実行
  - 成功後はフォームを初期化
  - 集計と一覧を再取得する

#### バリデーション
- `startAt`, `endAt` が存在すること
- `startAt < endAt`
- `durationMinutes >= 1`
- ジャンル空欄時は `"その他"`

### 7.3 確認タブ

#### 表示項目
- 総学習時間
- 直近7日間の学習時間
- 直近30日間の学習時間
- カレンダー
- 選択日の学習記録一覧

#### カレンダー仕様
- 学習記録がある日付は視覚的に判別できるようにする
- 日付クリック時に日別詳細を表示する
- 初期表示は当日

#### 日別詳細表示項目
- 開始時刻
- 終了時刻
- 学習時間
- ジャンル
- コメント
- 修正ボタン
- 削除ボタン

### 7.4 修正 UI
- モーダルまたはインライン編集フォームを使用
- 編集対象:
  - 開始時刻
  - 終了時刻
  - ジャンル
  - コメント
- 保存時に `PUT /records/{recordId}` を呼ぶ
- 成功後は一覧、集計、カレンダーを再取得する

### 7.5 削除 UI
- 削除ボタン押下時に確認ダイアログを表示
- 確認後 `DELETE /records/{recordId}` を実行
- 成功後は一覧、集計、カレンダーを再取得する

### 7.6 AI評価タブ

#### 表示項目
- 評価対象選択
  - 今日
  - 直近7日
  - 直近30日
  - 全記録
- 評価ボタン
- 評価結果表示エリア

#### 表示内容
- 総評
- 良かった点
- 改善点
- 具体的なアクション
- 次に学習するおすすめ

#### 振る舞い
- 評価ボタン押下時に `POST /ai-evaluation` を実行
- 対象期間に記録がない場合は、評価不可メッセージを表示する
- AI 評価結果は保存しない

## 8. 集計仕様

### 8.1 集計ルール
- 総学習時間 = 全記録の `durationMinutes` 合計
- 直近7日間 = 今日を含む過去7日間の合計
- 直近30日間 = 今日を含む過去30日間の合計

### 8.2 日付基準
- ユーザー表示はローカルタイムゾーン基準
- バックエンドでは ISO 8601 文字列を保持
- 集計基準日は API 実行時の当日とする

補足:
- MVP では単一タイムゾーン運用を想定する
- 将来的にユーザーごとのタイムゾーン設定追加余地を残す

## 9. API 仕様

### 9.1 共通仕様
- Base URL 例: `/api`
- Content-Type: `application/json`
- MVP では認証なし
- バックエンド内部では `userId = "demo-user"` を使用

### 9.2 POST /records
学習記録を登録する。

#### Request

```json
{
  "startAt": "2026-03-31T10:00:00+09:00",
  "endAt": "2026-03-31T10:45:20+09:00",
  "genre": "AWS",
  "comment": "Lambdaを学習"
}
```

#### Response

```json
{
  "recordId": "rec_xxx",
  "durationMinutes": 45
}
```

#### 処理
- 入力バリデーション
- `durationMinutes` を再計算
- `recordId`, `createdAt`, `updatedAt` を生成
- DynamoDB に保存

### 9.3 GET /records
期間内の学習記録を取得する。

#### Query
- `from`: `YYYY-MM-DD`
- `to`: `YYYY-MM-DD`

#### Response

```json
{
  "records": [
    {
      "recordId": "xxx",
      "startAt": "2026-03-31T10:00:00+09:00",
      "endAt": "2026-03-31T10:45:20+09:00",
      "durationMinutes": 45,
      "genre": "AWS",
      "comment": "Lambdaを学習"
    }
  ]
}
```

#### 処理
- `from` と `to` を日付範囲に変換
- DynamoDB Query を実行
- `startAt` 昇順で返却

### 9.4 GET /records/daily
指定日の学習記録を取得する。

#### Query
- `date`: `YYYY-MM-DD`

#### Response

```json
{
  "date": "2026-03-31",
  "records": []
}
```

#### 処理
- 指定日の開始・終了時刻を生成
- DynamoDB Query で当日分のみ取得

### 9.5 PUT /records/{recordId}
学習記録を修正する。

#### Request

```json
{
  "startAt": "2026-03-31T10:00:00+09:00",
  "endAt": "2026-03-31T11:00:00+09:00",
  "genre": "AWS",
  "comment": "LambdaとAPI Gatewayを学習"
}
```

#### Response

```json
{
  "recordId": "xxx",
  "durationMinutes": 60
}
```

#### 処理
- `recordId` で対象を検索
- 入力バリデーション
- `durationMinutes` を再計算
- `updatedAt` を更新
- 既存レコードを更新

### 9.6 DELETE /records/{recordId}
学習記録を削除する。

#### Response

```json
{
  "deleted": true
}
```

#### 処理
- `recordId` で対象を検索
- 対象レコードを削除

### 9.7 GET /summary
学習時間の集計結果を返す。

#### Response

```json
{
  "totalMinutes": 1200,
  "last7DaysMinutes": 300,
  "last30DaysMinutes": 900
}
```

#### 処理
- 全記録または必要範囲の記録を取得
- 集計ルールに従って合計値を算出

### 9.8 POST /ai-evaluation
対象期間の学習記録に対して AI 評価を行う。

#### Request

```json
{
  "rangeType": "last7days"
}
```

#### `rangeType` 値
- `today`
- `last7days`
- `last30days`
- `all`

#### Response

```json
{
  "summary": "学習習慣は安定しています。",
  "goodPoints": [
    "毎日30分以上継続できている"
  ],
  "improvements": [
    "同じジャンルに偏りがある"
  ],
  "actions": [
    "明日は復習時間を先に確保する"
  ],
  "nextRecommendation": "DynamoDBの復習"
}
```

#### 記録なし時の Response 例

```json
{
  "message": "対象期間に学習記録がないため評価できません。"
}
```

#### 処理
- 対象期間の学習記録を取得
- 0 件なら評価不可メッセージを返す
- OpenAI API に構造化プロンプトを送る
- JSON 形式の返却を検証して返す

## 10. バリデーション仕様

### 10.1 学習記録登録 / 修正
- `startAt` 必須
- `endAt` 必須
- `startAt < endAt`
- 差分が 1 分以上
- `genre` 未入力時は `"その他"` に補正
- `comment` 未入力時は空文字に補正

### 10.2 AI 評価
- `rangeType` は許可値のみ
- 対象期間に 1 件以上の学習記録があること
- 0 件の場合は 200 OK で評価不可メッセージ返却を許容

### 10.3 エラー応答方針

```json
{
  "message": "開始時刻は終了時刻より前である必要があります。"
}
```

ステータスコード方針:
- `200`: 正常
- `400`: 入力不正
- `404`: 対象レコードなし
- `500`: サーバー内部エラー

## 11. OpenAI 連携仕様

### 11.1 入力データ
AI に渡す最小情報は以下とする。

- 学習日
- 学習時間
- ジャンル
- コメント

### 11.2 プロンプト方針
- 必ず JSON 形式で返すよう明示する
- 余計な説明文を禁止する
- 欠損コメントがあっても評価可能とする

### 11.3 出力フォーマット

```json
{
  "summary": "string",
  "goodPoints": ["string"],
  "improvements": ["string"],
  "actions": ["string"],
  "nextRecommendation": "string"
}
```

### 11.4 バックエンド側の防御
- モデル応答が JSON でない場合はパース失敗として扱う
- 必須キー欠落時は 500 ではなく、整形失敗メッセージを返す設計も検討可
- MVP ではまず再試行なしの単純実装でよい

## 12. フロントエンド設計方針

### 12.1 状態管理
- ローカル state + カスタムフック中心
- 学習記録、集計、AI 評価は API 経由で取得
- 必要に応じて React Query を導入可能

### 12.2 API 層
- `frontend/src/api/client.ts`
- `frontend/src/api/records.ts`
- `frontend/src/api/summary.ts`
- `frontend/src/api/aiEvaluation.ts`

### 12.3 主要コンポーネント案
- `TabLayout`
- `StudyTimerPanel`
- `RecordForm`
- `SummaryCards`
- `StudyCalendar`
- `DailyRecordList`
- `RecordEditModal`
- `AiEvaluationPanel`

## 13. バックエンド設計方針

### 13.1 レイヤ分離
- Handler: API Gateway イベントを受けてレスポンス生成
- Service: 業務ロジック、バリデーション、集計、AI 呼び出し制御
- Repository: DynamoDB アクセス
- Lib: 日付計算、レスポンス整形、エラー処理

### 13.2 主要モジュール案
- `recordsHandler`
- `summaryHandler`
- `aiEvaluationHandler`
- `studyRecordRepository`
- `summaryService`
- `aiEvaluationService`

## 14. UI / UX 要件

- シンプルで読みやすい UI
- スマホ・PC 両対応
- API 実行中はローディング表示
- エラー時はユーザーが理解できるメッセージを表示
- 誤操作防止のため、削除操作には確認ダイアログを出す
- 修正ボタン / 削除ボタンは近接させすぎず、役割が判別できる見た目にする

## 15. フェーズ分割

### Phase 1
- 学習開始 / 終了
- 記録登録
- 一覧取得
- 集計表示

### Phase 2
- カレンダー表示
- 日別詳細表示
- 記録修正
- 記録削除

### Phase 3
- AI評価タブ
- OpenAI API 連携
- JSON 固定形式の評価結果返却

## 16. ローカル開発方針

### 16.1 必要ツール
- Node.js 20 以上
- npm または pnpm
- AWS CLI
- AWS SAM CLI または CDK

### 16.2 環境変数例

#### frontend/.env.example

```env
VITE_API_BASE_URL=http://localhost:3000
```

#### backend/.env.example

```env
AWS_REGION=ap-northeast-1
DYNAMODB_TABLE_NAME=StudyRecords
OPENAI_API_KEY=your_openai_api_key
OPENAI_MODEL=gpt-4.1-mini
USER_ID=demo-user
```

### 16.3 ローカル起動イメージ
1. DynamoDB Local または AWS 上の開発用テーブルを用意
2. バックエンドをローカル起動
3. フロントエンドを Vite で起動
4. `VITE_API_BASE_URL` をローカル API に向ける

## 17. AWS デプロイ前提

- S3 バケット作成
- CloudFront Distribution 作成
- API Gateway 作成
- Lambda デプロイ
- DynamoDB テーブル作成
- Lambda に以下の環境変数を設定
  - `DYNAMODB_TABLE_NAME`
  - `OPENAI_API_KEY`
  - `OPENAI_MODEL`
  - `USER_ID`
- CORS 設定を API Gateway 側で許可

## 18. MVP としての最短実装手順

1. `frontend` と `backend` のひな形を作成する
2. `POST /records`, `GET /records`, `GET /summary` を実装する
3. 学習記録タブと確認タブの最小 UI を実装する
4. DynamoDB への保存と集計確認を行う
5. `GET /records/daily`, `PUT /records/{recordId}`, `DELETE /records/{recordId}` を追加する
6. カレンダーと日別詳細 UI を追加する
7. `POST /ai-evaluation` と OpenAI 連携を追加する
8. AI評価タブを実装する

## 19. 未決定事項

- フロントエンドの状態管理に React Query を採用するか
- インフラを SAM と CDK のどちらで管理するか
- DynamoDB Local を使うか、開発用 AWS 環境を使うか
- AI モデルを `gpt-4.1-mini` 相当の軽量モデルで始めるか
- カレンダーの日付強調表示仕様をどこまで MVP に含めるか

## 20. 次の実装推奨順

仕様確定後は以下の順で着手する。

1. リポジトリ初期化
2. `frontend` / `backend` の雛形作成
3. 共通型定義の整備
4. Phase 1 実装
5. Phase 2 実装
6. Phase 3 実装
