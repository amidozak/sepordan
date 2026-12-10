# Deploy Sepordan to Cloud Run + map farmers.signalgod.com
# Usage (from repo root):  powershell -File deploy/gcp/deploy.ps1

$ErrorActionPreference = "Stop"

$ProjectId = if ($env:GCP_PROJECT) { $env:GCP_PROJECT } else { "meetcommit" }
$Region = if ($env:GCP_REGION) { $env:GCP_REGION } else { "us-central1" }
$Service = "sepordan"
$Domain = "farmers.signalgod.com"
$Repo = "sepordan"
$Image = "$Region-docker.pkg.dev/$ProjectId/$Repo/web:latest"
$Bucket = "$ProjectId-sepordan-data"

Write-Host "Project=$ProjectId Region=$Region Service=$Service"

gcloud config set project $ProjectId

Write-Host "Enabling APIs…"
gcloud services enable `
  run.googleapis.com `
  artifactregistry.googleapis.com `
  cloudbuild.googleapis.com `
  storage.googleapis.com `
  --project $ProjectId

Write-Host "Ensuring Artifact Registry repo…"
$repoExists = gcloud artifacts repositories describe $Repo --location=$Region --project=$ProjectId 2>$null
if (-not $repoExists) {
  gcloud artifacts repositories create $Repo `
    --repository-format=docker `
    --location=$Region `
    --description="Sepordan images" `
    --project=$ProjectId
}

Write-Host "Ensuring data bucket gs://$Bucket …"
$bucketExists = gcloud storage buckets describe "gs://$Bucket" --project=$ProjectId 2>$null
if (-not $bucketExists) {
  gcloud storage buckets create "gs://$Bucket" `
    --project=$ProjectId `
    --location=$Region `
    --uniform-bucket-level-access
}

Write-Host "Building and pushing image $Image …"
gcloud builds submit --tag $Image --project $ProjectId .

Write-Host "Deploying Cloud Run service…"
gcloud run deploy $Service `
  --project=$ProjectId `
  --region=$Region `
  --image=$Image `
  --platform=managed `
  --allow-unauthenticated `
  --port=8080 `
  --memory=1Gi `
  --cpu=1 `
  --timeout=300 `
  --concurrency=40 `
  --max-instances=2 `
  --min-instances=0 `
  --execution-environment=gen2 `
  --add-volume="name=data,type=cloud-storage,bucket=$Bucket" `
  --add-volume-mount="volume=data,mount-path=/data" `
  --set-env-vars="NODE_ENV=production,SERVE_WEB=true,DEMO_LOGIN=true,ALLOW_SEED_RESET=false,COOKIE_SECURE=true,DB_PATH=/data/sepordan.sqlite,CORS_ORIGINS=https://$Domain"

$url = gcloud run services describe $Service --region=$Region --project=$ProjectId --format="value(status.url)"
Write-Host "Service URL: $url"

Write-Host "Creating / updating domain mapping for $Domain …"
$mapping = gcloud beta run domain-mappings describe --domain=$Domain --region=$Region --project=$ProjectId 2>$null
if (-not $mapping) {
  gcloud beta run domain-mappings create `
    --service=$Service `
    --domain=$Domain `
    --region=$Region `
    --project=$ProjectId
} else {
  Write-Host "Domain mapping already exists."
}

Write-Host ""
Write-Host "DNS: at your signalgod.com DNS host, add the records Cloud Run prints for $Domain"
Write-Host "     (usually a CNAME: farmers -> ghs.googlehosted.com.)"
Write-Host "Then wait for certificate provisioning."
Write-Host "Health: https://$Domain/api/health"
Write-Host "Temp URL: $url"
