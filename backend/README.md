# Backend

The public report API currently includes:

- `POST /reports`: validates the three categories, coordinates, a client request
  ID, JPEG size/type and photo digest; stores the incident; returns a public-safe
  report plus a five-minute presigned S3 POST form. The S3 policy limits uploads
  to 150 KiB. Repeated requests with the same request ID and payload reuse the
  same incident, supporting safe offline retries.
- `GET /reports`: returns public fields only, using the center of the precision-7
  geohash cell. It supports category and severity filters and evaluates up to
  the latest 100 records; pagination is not implemented.
- `GET /reports/nearby?lat=<latitude>&lng=<longitude>`: checks neighboring
  geohash cells and returns matches within 50m. It returns only a report ID,
  category, severity, status, approximate zone and rounded distance; exact
  coordinates are used only inside the Lambda and never returned.
- `POST /reports/{id}/confirm`: records one confirmation per hashed device ID
  and incident. A repeated confirmation returns the existing count without
  incrementing it.
- `GET /org/reports`: requires a Cognito JWT in the `admin` or `responder`
  group. It supports category, severity, status, and cursor filters and returns
  exact coordinates in an explicit field allowlist. It does not return
  `photoKey` or photo URLs.
- `PATCH /org/reports/{id}`: requires an organisation JWT. Both roles may move
  a report forward one step (`open` -> `acknowledged` -> `in_progress` ->
  `resolved`); only admins may assign a team. Dispatch requires an assigned
  team. DynamoDB conditional updates prevent stale requests from overwriting a
  concurrent change.

The report form queues retryable requests in IndexedDB when the API or photo
upload is unavailable. The queue retains the same client request ID and photo
and retries when connectivity returns. The production app shell is cached by a
service worker; map tiles and remote fonts are not available offline.

Every request handler validates its inputs with Zod. API Gateway restricts CORS
to the configured app origin and applies route throttling. Lambda roles are
separate and limited to their required DynamoDB/S3 actions.

## DynamoDB access patterns

The single table stores incidents, confirmations and expiring rate counters:

| Item | Partition key | Sort key |
|---|---|---|
| Incident | `INCIDENT#<id>` | `METADATA` |
| Confirmation | `INCIDENT#<id>` | `CONFIRMATION#<device-hash>` |
| Rate counter | `RATELIMIT#<subject-hash>` | `WINDOW#<hour-start>` |

Incident indexes:

- `PublicFeedIndex`: `FEED#HARARE` and creation time, for the public feed.
- `StatusIndex`: `STATUS#<status>` and creation time, available for status-based
  access patterns. The current organisation list queries `PublicFeedIndex` to
  support combined category/severity/status filters.
- `GeohashIndex`: `GEO#<precision-7-geohash>` and creation time, for nearby
  candidate lookup.

Precision-7 geohash keys are query buckets, not an assertion that all points in
one cell are within 50m. Nearby lookup checks the surrounding cells and then
uses the stored exact coordinates with a haversine distance calculation.
Exact coordinates and the full precision-9 geohash remain on private incident
items. Public serialization uses an explicit allowlist.

Rate counters use atomic conditional updates and DynamoDB TTL. Report limits
are 5 per device and 20 per IP per hour; confirmation limits are 30 per device
and 60 per IP per hour. Device IDs and IPs are SHA-256 hashed before storage.
Device IDs are client supplied and can be reset or spoofed, so these limits are
abuse controls rather than authentication. API Gateway throttling provides an
additional route-level limit.

## Severity rule

Severity is deterministic and contains no ML:

- Base severity: Flooding & Drains = `serious`, Sewage = `serious`, Polluted
  Stream = `moderate`.
- At 3 or more distinct confirmations, raise one severity level.
- If another distinct report is within 50m, raise one severity level for each
  affected report.
- Apply both escalations when both conditions hold; cap at `critical`.

When a repeat is created, the new incident and up to 99 matching existing
incidents are updated together with a DynamoDB transaction. `Community Verified`
continues to mean at least 2 distinct confirmations; severity thresholds do not
change that label.

The client sends a SHA-256 photo digest as part of the idempotency fingerprint.
The current upload policy does not independently verify the uploaded bytes
against that digest; it is used to distinguish report retries, not as a content
integrity guarantee.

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
The SAM template uses Node.js 24 for Lambda. Review AWS runtime support again
before future deployments.

## Organisation access and remaining work

The SAM template creates an admin-managed Cognito user pool, a public OAuth
client for authorization-code + PKCE, and the `admin` and `responder` groups.
No self-registration is enabled. Both groups can read exact GPS coordinates
and move report status forward; only `admin` can assign teams. The browser
stores its access token in session storage and never sends it to the public
report routes. Summary/export is not yet implemented; no sample statistics are
shown as live operational values.

- The API validates WGS-84 coordinate ranges but does not enforce an
  authoritative Harare boundary. Agree on and add a boundary dataset before
  public launch.
- Monthly summaries, alerts, and server-side photo moderation/EXIF
  verification are not implemented.
- The client re-encodes photos to JPEG, removing EXIF in the intended flow.
  Direct callers can bypass that processing. Keep the bucket private and do not
  expose photo URLs; server-side sanitization is required before any
  organisation photo downloads are added.
- Node.js 24 is selected for this deployment. Recheck AWS's current runtime
  lifecycle before future deployments.
- Deployment is currently blocked by AWS Organizations service-control-policy
  denies for the required Amplify and CloudFormation operations. Do not retry
  deployment until the AWS administrator updates the policy.
