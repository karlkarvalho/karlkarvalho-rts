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

# Accounts, the league and each player's progress are kept in another project: treseras, on Firebase's free plan (data/firebase.json).
# Until all of this is done, once and by hand, people play but nothing is kept:
#   1. In the Firebase console of treseras: a Firestore database "(default)" in europe-west1, in production mode, which shuts it to every
#      phone; signing in by Google and by email and password; a Web app, whose apiKey, authDomain and appId go in data/firebase.json; and
#      the address this script prints, without https://, among the authorized domains.
#   2. Leave for the account this service runs as to use that database (unless changed, NUMBER-compute@developer.gserviceaccount.com):
#        gcloud projects add-iam-policy-binding treseras --member "serviceAccount:ACCOUNT_OF_THE_SERVICE" --role roles/datastore.user
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJECT_ID"
# No instance while nobody plays, so it costs nothing then; the first visit waits a moment.
# Never more than one: the rooms live in the memory of that one process. A new version ends
# the matches under way. A connection lasts an hour at most, and the page then opens another.
# With --cpu-throttling nothing is paid for idle time. The cost: if the last player online closes the page in the
# middle of a match, the server may stop before it gives them the defeat, 180 s later. --no-cpu-throttling mends that, for money.
gcloud run deploy "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --source . --quiet \
  --allow-unauthenticated --port 8080 --memory 512Mi --cpu 1 --cpu-throttling --timeout 3600 \
  --min-instances 0 --max-instances 1 --max 1 --concurrency 500
echo "Jogo: $(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --format 'value(status.url)')"
