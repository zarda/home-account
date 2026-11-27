#!/usr/bin/env bash
set -euo pipefail

BUCKET="${1:?Usage: $0 <bucket> (e.g. my-project.firebasestorage.app)}"
CORS_FILE="$(dirname "$0")/../storage.cors.json"

if command -v gcloud >/dev/null 2>&1; then
  gcloud storage buckets update "gs://${BUCKET}" --cors-file="${CORS_FILE}"
elif command -v gsutil >/dev/null 2>&1; then
  gsutil cors set "${CORS_FILE}" "gs://${BUCKET}"
else
  echo "Neither gcloud nor gsutil found. Install the Google Cloud CLI:" >&2
  echo "  https://cloud.google.com/sdk/docs/install" >&2
  exit 1
fi

echo "CORS configuration applied to gs://${BUCKET}."
