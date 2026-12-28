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

# The league is kept in Firestore, which this first version goes out without: people play, but no points are kept.
# To have it, once and by hand, before deploying again:
#   0. gcloud services enable firestore.googleapis.com --project "$PROJECT_ID"
#   1. The database, if the project has none yet (only its first one is free; an existing "(default)" serves as it is):
#        gcloud firestore databases create --database="(default)" --location=europe-west1 --project "$PROJECT_ID"
#   2. Leave for the account the service runs as (unless changed, NUMBER-compute@developer.gserviceaccount.com):
#        gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:ACCOUNT_OF_THE_SERVICE" --role roles/datastore.user
#   3. Below, change --cpu-throttling to --no-cpu-throttling.
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJECT_ID"
# No instance while nobody plays, so it costs nothing then; the first visit waits a moment.
# Never more than one: the rooms live in the memory of that one process. A new version ends
# the matches under way. A connection lasts an hour at most, and the page then opens another.
# With --no-cpu-throttling the processor stays on while the instance idles after the last visit: whoever
# closes the page in the middle of a match is still given the defeat 180 s later, and it is saved. Those
# idle minutes are billed, for nothing while no points are kept.
gcloud run deploy "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --source . --quiet \
  --allow-unauthenticated --port 8080 --memory 512Mi --cpu 1 --cpu-throttling --timeout 3600 \
  --update-env-vars "PROJECT_ID=$PROJECT_ID" \
  --min-instances 0 --max-instances 1 --max 1 --concurrency 500
echo "Jogo: $(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --format 'value(status.url)')"
