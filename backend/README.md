# Backend

The first backend slice adds the public report API:

- `POST /reports` validates a category, description, exact coordinates, and JPEG
  content type/size; writes an incident item; and returns a five-minute S3
  presigned POST form. The S3 policy enforces the 150 KiB upload ceiling.
- `GET /reports` returns public report fields only, using the center of the
  report's precision-7 geohash cell, supports category and severity filters,
  and currently returns up to the latest 100 evaluated records (pagination is
  not implemented in this slice).

Both routes use Zod schemas. The API Gateway HTTP API restricts CORS to the
configured app origin and applies route throttling. Lambda roles are separate
and limited to their required DynamoDB/S3 actions.

## DynamoDB access patterns

The table stores an incident and its future confirmations as items in one table:

| Item | Partition key | Sort key |
|---|---|---|
| Incident | `INCIDENT#<id>` | `METADATA` |
| Confirmation | `INCIDENT#<id>` | `CONFIRMATION#<device-hash>` |

Incident indexes:

- `PublicFeedIndex`: `FEED#HARARE` and creation time, for the public feed.
- `StatusIndex`: `STATUS#<status>` and creation time, for organisation queues.
- `GeohashIndex`: `GEO#<precision-7-geohash>` and creation time, for nearby
  candidate lookup. A future nearby endpoint must query the relevant neighboring
  cells and calculate actual distance before identifying a duplicate.

Precision-7 geohash keys are query buckets, not an assertion that all points in
one cell are within 50m. The full precision-9 hash and exact coordinates remain
on the private incident item. Public serialization is an explicit field
allowlist; it does not return exact coordinates, geohash, photo key, or upload URL.

## Local checks

From this directory:

```powershell
npm install
npm test
npm run typecheck
```

From the repository root:

```powershell
sam validate --lint --template-file template.yaml
$env:PATH = "$PWD\backend\node_modules\.bin;$env:PATH"
sam build --template-file template.yaml
```

SAM local API execution additionally requires Docker and a local DynamoDB
endpoint. No AWS credentials are needed for unit tests or template build.
The lint command reports the requested Node.js 20 runtime lifecycle warning;
the basic validation and SAM build pass.

## Remaining backend work

This slice does not yet include confirmation, nearby lookup, per-device rate
limits, severity escalation, Cognito authorisation, organisation routes, monthly
summaries, alerts, or server-side photo moderation/EXIF verification.
It validates WGS-84 coordinate ranges but does not yet enforce a Harare boundary;
agree on an authoritative boundary dataset before opening the API to public use.

The citizen app re-encodes photos to JPEG before upload, which removes embedded
metadata in the intended client flow. S3 remains private and there is no
organisation photo-download route yet. Before such a route is added, photo
metadata removal must also be enforced server-side so callers cannot bypass the
client processing.
