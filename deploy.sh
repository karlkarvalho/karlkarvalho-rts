#!/usr/bin/env bash
# Deploys Três Eras to Google Cloud Run, in the same Google project as Frontline FPS.
#
# Usage: ./deploy.sh
# It can be run again at any time: each run puts the files in this folder online.
# Optional: PROJECT_ID, ACCOUNT (gcloud account), REGION, SERVICE.
set -euo pipefail
cd "$(dirname "$0")"
PROJECT_ID="${PROJECT_ID:-frontline-518123}"
REGION="${REGION:-europe-west1}"
SERVICE="${SERVICE:-tres-eras}"
[ -z "${ACCOUNT:-}" ] || export CLOUDSDK_CORE_ACCOUNT="$ACCOUNT"

gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJECT_ID"
# No instance while nobody plays, so it costs nothing then; the first visit waits a moment.
# Never more than one: the rooms live in the memory of that one process. A new version ends
# the matches under way. A connection lasts an hour at most, and the page then opens another.
gcloud run deploy "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --source . --quiet \
  --allow-unauthenticated --port 8080 --memory 512Mi --cpu 1 --timeout 3600 \
  --min-instances 0 --max-instances 1 --max 1 --concurrency 500
echo "Jogo: $(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --format 'value(status.url)')"
