# SpinTheStudy

学習時間を記録・集計し、AI で振り返り評価を行う MVP アプリです。

## 構成

- `frontend`: React + Vite + TypeScript
- `backend`: AWS Lambda + API Gateway + DynamoDB + OpenAI
- `infra`: frontend hosting 用 CloudFront + Route 53 + S3 OAC
- `docs`: 仕様書

## セットアップ

### 1. 前提

- Node.js 20+
- npm
- AWS CLI
- AWS SAM CLI

### 2. 環境変数

`frontend/.env.example` と `backend/.env.example` をコピーして利用してください。
SAM の deploy 設定は `backend/samconfig.example.toml` を参考にしてください。

### 3. フロントエンド起動

```bash
cd frontend
npm install
npm run dev
```

### 4. バックエンド起動

```bash
cd backend
npm install
sam build
sam local start-api --env-vars env.json
```

`env.json` 例:

```json
{
    "SpinTheStudyApiFunction": {
      "DYNAMODB_TABLE_NAME": "StudyRecords",
      "SETTINGS_TABLE_NAME": "StudySettings",
      "OPENAI_API_KEY": "your_openai_api_key",
      "OPENAI_MODEL": "gpt-4.1-mini",
      "USER_ID": "demo-user",
    "AWS_REGION": "ap-northeast-1",
    "ALLOWED_ORIGIN": "http://localhost:5173",
    "APP_TIMEZONE_OFFSET_MINUTES": "540"
  }
}
```

## デプロイ前提

- DynamoDB テーブル `StudyRecords`
- DynamoDB テーブル `StudySettings`
- GSI `RecordIdIndex`
- Lambda 環境変数設定
- API Gateway CORS 設定
- フロントは S3 + CloudFront へ配信

## MVP 最短手順

1. DynamoDB テーブルを作成
2. `backend/.env.example` をもとに Lambda 環境変数を設定
3. `sam build && sam deploy --guided`
4. API の URL を `frontend/.env` の `VITE_API_BASE_URL` に設定
5. `frontend` をビルドして S3 に配信

## Frontend Hosting

`study.graycier.com` 向けの CloudFront + Route 53 構成は [infra/README.md](/mnt/c/users/yanas/Desktop/codex/app/dev/SpinTheStudy/infra/README.md) を参照してください。

## Authentication

- 認証基盤: Amazon Cognito User Pool
- frontend: Cognito managed login + Authorization Code with PKCE
- backend: API Gateway Cognito authorizer + JWT `sub` を userId として使用

backend の deploy 時は Cognito User Pool ARN が必要です。

```bash
cd backend
sam build
sam deploy --parameter-overrides CognitoUserPoolArn=YOUR_USER_POOL_ARN
```
