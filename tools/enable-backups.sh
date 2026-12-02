#!/usr/bin/env bash
# Turns on data protection for Resero Site. Run once in Google Cloud Shell (console.cloud.google.com, the >_ button)
# while signed in as a project Owner. Safe to run again: each step reports if it is already set.
# Needs the Blaze (pay as you go) plan. Cost is small: backups are billed by stored size.
set -u
P=resero-site-tools
BUCKET=gs://resero-site-tools.firebasestorage.app
gcloud config set project "$P" >/dev/null

echo "1. Firestore point-in-time recovery (any minute in the last 7 days can be restored)"
gcloud firestore databases update --database='(default)' --enable-pitr

echo "2. Firestore delete protection (the database cannot be deleted by accident)"
gcloud firestore databases update --database='(default)' --delete-protection

echo "3. Firestore daily backups kept 7 days, and weekly backups kept 14 weeks"
gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=7d || echo "   (daily schedule may already exist)"
gcloud firestore backups schedules create --database='(default)' --recurrence=weekly --day-of-week=SUN --retention=14w || echo "   (weekly schedule may already exist)"

echo "4. Storage: deleted or overwritten files (plans, photos, documents) kept 30 days and can be restored"
gcloud storage buckets update "$BUCKET" --soft-delete-duration=30d
gcloud storage buckets update "$BUCKET" --versioning

echo
echo "Check:"
gcloud firestore databases describe --database='(default)' --format='value(pointInTimeRecoveryEnablement,deleteProtectionState)'
gcloud firestore backups schedules list --database='(default)' --format='table(recurrence,retention)'
gcloud storage buckets describe "$BUCKET" --format='value(soft_delete_policy.retentionDurationSeconds,versioning_enabled)'
