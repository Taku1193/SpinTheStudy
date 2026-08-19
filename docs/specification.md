# SpinTheStudy 仕様書

## 1. 概要

SpinTheStudy は、学習時間を記録し、日別・期間別に可視化し、AI で振り返りできる学習ログ Web アプリである。

主な目的は以下。

- 学習開始から終了までの時間を手軽に記録する
- 日別、週別、月別、年別に学習状況を確認する
- ジャンル別の学習傾向を可視化する
- AI による振り返りコメントを得る
- 認証付きでユーザーごとにデータを分離する

## 2. 想定ユーザー

- 個人で学習記録を継続したいユーザー
- 将来的には複数ユーザーがそれぞれアカウントを作成して使うことを想定

## 3. システム構成

- frontend: React + Vite + TypeScript
- backend: AWS SAM / Lambda / API Gateway / DynamoDB
- auth: Amazon Cognito User Pool
- hosting: S3 + CloudFront + Route 53
- AI: OpenAI API
- production URL: `https://study.graycier.com`

## 4. 認証とセキュリティ

- Cognito User Pool によるメールアドレス + パスワード認証
- frontend は Cognito Hosted UI と Authorization Code + PKCE を利用
- backend は API Gateway Cognito authorizer を利用
- backend では JWT の `sub` を userId として扱う
- frontend は HTTPS で CloudFront 配信
- S3 は CloudFront OAC 前提で公開制御
- CloudFront でセキュリティヘッダを付与
- frontend は `refresh token` を保持せず、`id token` の有効期限内で動作する
- Cognito app client の `id token` と `access token` 有効期限は 6 時間

## 5. 画面構成

### 5.1 共通ヘッダー

画面上部に以下を表示する。

- アプリ名 `SpinTheStudy`
- 総学習時間
- 今日の学習時間
- 直近 7 日の学習時間
- 直近 30 日のジャンル割合円グラフ

### 5.2 タブ

- `計測`
- `学習記録`
- `累積確認`
- `AI評価`
- `設定`

## 6. 機能仕様

### 6.1 計測

- 学習開始ボタンで計測開始
- 学習終了ボタンで計測停止
- 経過時間を表示
- 停止後にジャンル、コメントを入力して保存
- 秒以下は切り捨て、分単位で記録する

### 6.2 学習記録

- カレンダーで日付を選択する
- 選択日の記録一覧を表示する
- 各記録について以下を確認できる
  - 開始時刻
  - 終了時刻
  - 学習時間
  - ジャンル
  - コメント
- 記録の編集と削除ができる
- 選択日について手動で新規記録を追加できる

### 6.3 累積確認

- 集計期間は `週` `月` `年` を選択できる
- 基準日を変更できる
- 棒グラフで期間内の学習時間を確認できる
- 円グラフで期間内のジャンル割合を確認できる
- 週表示:
  - 月曜始まり、日曜終わり
  - 横軸は各日
- 月表示:
  - 基準日の属する月の各日を集計
  - 横軸は各日
- 年表示:
  - 基準日の属する年の 1 月から 12 月を集計
  - 横軸は各月
- 棒グラフのホバーで以下を表示する
  - 日付または年月
  - 曜日
  - 件数
  - 合計時間
- ホバー情報は棒グラフの横スクロール領域とは分離して表示し、月表示で後半までスクロールした場合も確認できる
- ホバー情報の表示領域は常に一定の高さを確保し、表示・非表示によってグラフや周辺レイアウトが移動しない

### 6.4 AI評価

- 対象期間を選んで AI に評価を依頼できる
- AI は以下の情報を返す
  - 総評
  - 良かった点
  - 改善点
  - 次のアクション案
- 評価結果は保存せず、その場で表示する

### 6.5 設定

- 学習ジャンルの管理
- ジャンルの追加、編集、削除
- ジャンル選択肢では `その他` を末尾固定
- アカウント情報表示
- ログアウト

## 7. データモデル

### 7.1 学習記録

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

### 7.2 サマリー

```ts
export type SummaryResponse = {
  todayMinutes: number;
  totalMinutes: number;
  last7DaysMinutes: number;
  last30DaysMinutes: number;
};
```

### 7.3 AI 評価結果

```ts
export type AiEvaluationResult = {
  summary: string;
  goodPoints: string[];
  improvements: string[];
  actions: string[];
  nextRecommendation: string;
};
```

## 8. DynamoDB テーブル

### 8.1 StudyRecords

- Partition Key: `userId`
- Sort Key: `startAt`
- GSI: `RecordIdIndex`
  - Partition Key: `recordId`

保存項目:

- `recordId`
- `userId`
- `startAt`
- `endAt`
- `durationMinutes`
- `genre`
- `comment`
- `createdAt`
- `updatedAt`

### 8.2 StudySettings

ユーザーごとのジャンル設定を保存する。

## 9. 集計仕様

- 総学習時間: 全記録の `durationMinutes` 合計
- 今日: ローカルタイムゾーン基準で当日分の合計
- 直近 7 日: 今日を含む過去 7 日の合計
- 直近 30 日: 今日を含む過去 30 日の合計
- 表示系の基準タイムゾーンは JST 相当で運用

## 10. API 概要

主な API は以下。

- `POST /records`
- `GET /records`
- `GET /records/daily`
- `PUT /records/{recordId}`
- `DELETE /records/{recordId}`
- `GET /summary`
- `GET /settings`
- `PUT /settings`
- `POST /ai-evaluation`

共通仕様:

- `Content-Type: application/json`
- 認証必須
- `Authorization: Bearer <JWT>` を付与する
- backend では JWT `sub` から userId を取得する

## 11. デプロイ構成

### 11.1 frontend

- ビルド: `npm run build`
- 配信先: S3
- 公開経路: CloudFront
- DNS: Route 53

### 11.2 backend

- AWS SAM で build / deploy
- deploy 時に Cognito User Pool ARN を指定する

```bash
cd backend
sam build
sam deploy --parameter-overrides CognitoUserPoolArn=YOUR_USER_POOL_ARN
```

## 12. 既知の運用上の前提

- frontend は `refresh token` を保持しないため、6 時間を超えると再ログインが必要になる
- 既存の計測中データはフロント状態に保持されるため、長時間放置時の保存 UX は今後の改善余地がある
- 個人利用、小規模公開を前提にした構成であり、大規模商用 SaaS 向けの追加対策は未実施
