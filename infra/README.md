# Frontend Hosting Infra

`study.graycier.com` 用の hosting / auth インフラ構成です。

## Cognito

認証基盤は [cognito-template.yaml](/mnt/c/users/yanas/Desktop/codex/app/dev/SpinTheStudy/infra/cognito-template.yaml) で作成します。構成は以下です。

- Cognito User Pool
- User Pool Client
- Hosted UI domain
- OAuth callback / logout URL
- `id token` / `access token` 有効期限 6 時間

```bash
aws cloudformation deploy \
  --template-file infra/cognito-template.yaml \
  --stack-name spinthestudy-auth \
  --parameter-overrides \
    UserPoolName=SpinTheStudyUsers \
    UserPoolDomainPrefix=spinthestudy-graycier-auth \
    CallbackUrls=https://study.graycier.com,http://localhost:5173 \
    LogoutUrls=https://study.graycier.com,http://localhost:5173
```

作成後に必要な値:

- `UserPoolArn`
- `UserPoolClientId`
- `HostedUiDomain`

確認:

```bash
aws cloudformation describe-stacks \
  --stack-name spinthestudy-auth \
  --query "Stacks[0].Outputs"
```

## 前提

- Route 53 に `graycier.com` の Hosted Zone が存在する
- frontend 配信用 S3 バケットが存在する
  - 既定値: `spinthestudy-frontend-yanase-20260404`
- ACM 証明書を `us-east-1` で発行済み
  - 対象: `study.graycier.com`

## 作成するもの

- CloudFront Origin Access Control
- CloudFront Distribution
- CloudFront Response Headers Policy
- 既存 S3 バケットへの Bucket Policy
- Route 53 Alias Record
- `A`
- `AAAA`

## 既存バケットの公開ブロック

既存 S3 バケットを使うため、`Public Access Block` は CloudFormation ではなく CLI で設定します。

```bash
aws s3api put-public-access-block \
  --bucket spinthestudy-frontend-yanase-20260404 \
  --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

## 使い方

1. `us-east-1` で `study.graycier.com` の証明書を発行する
2. 証明書 ARN を控える
3. 次を実行する

```bash
aws cloudformation deploy \
  --template-file infra/hosting-template.yaml \
  --stack-name spinthestudy-frontend-hosting \
  --parameter-overrides \
    FrontendBucketName=spinthestudy-frontend-yanase-20260404 \
    DomainName=study.graycier.com \
    HostedZoneName=graycier.com. \
    CertificateArn=arn:aws:acm:us-east-1:YOUR_ACCOUNT_ID:certificate/YOUR_CERTIFICATE_ID
```

## デプロイ後の確認

- `https://study.graycier.com` で CloudFront 配信される
- SPA ルーティングの直アクセスで `index.html` が返る
- S3 側は CloudFront 経由でのみ読み取り可能
- CloudFront でセキュリティヘッダが付与される

## その後に必要な作業

- frontend をビルドして S3 に同期

```bash
cd frontend
npm run build
aws s3 sync dist s3://spinthestudy-frontend-yanase-20260404 --delete
aws cloudfront create-invalidation --distribution-id E2NPJKPZWP7AB4 --paths "/*"
```

- backend の CORS origin を `https://study.graycier.com` に更新
