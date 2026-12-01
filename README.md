# Downstream

Downstream is an MVP platform for citizen reports of flooding and blocked drains,
sewage overflow, and polluted streams in Harare, Zimbabwe.

The MVP has two views:

- Public citizen reporting, feed, approximate zone map, confirmations, and offline report queue.
- Private organisation triage with exact coordinates, admin-only team assignment, and a forward-only status workflow.

The [approved UI plan](PLAN.md) and [interactive prototype](design/Downstream-Interactive-Prototype.html)
are design references. The prototype uses sample data and is not a deployed application.

## Repository layout

- `design/` - HTML prototype and future design exports.
- `frontend/` - Vite, React, TypeScript, and MapLibre citizen preview.
- `backend/` - Node.js 24 TypeScript report Lambdas and Vitest tests.
- `template.yaml` - AWS SAM infrastructure and HTTP API.
- `samconfig.toml` - local deployment defaults, including the default AWS region.
- `PLAN.md` - screens, tokens, components, data, and interactions.

## MVP rules

- Categories are limited to `flooding_drains`, `sewage`, and `polluted_stream`.
- Public responses return approximate zones, never exact incident coordinates.
- Exact GPS is available only through the authenticated organisation API.
- Photos remain private; the current organisation API does not provide photo downloads or URLs.
- `Community Verified` means at least 2 distinct device confirmations.
- Automated category hints, if added, are labelled `Suggested`, never `Verified`.
- Every demo screen and dataset must be explicitly labelled `Sample data`.

## Run the citizen preview locally

Requirements:

- Node.js 20 or newer
- npm

Install dependencies and start Vite:

```powershell
cd frontend
npm install
npm run dev
```

Open the localhost URL printed by Vite (by default `http://127.0.0.1:5173`).
Without `VITE_API_BASE_URL`, the preview stores report metadata in this browser
and does not upload photos or send report data to a backend. Sample incidents
are labelled as sample data. Local reports are also marked as sample/local
preview records.

The app can be pointed at an HTTP API by setting `VITE_API_BASE_URL` in a local
`.env.local` file under `frontend/`. The public `GET /reports` endpoint returns
approximate coordinates only. `POST /reports` accepts a client-generated request
ID, category, description, exact latitude/longitude, JPEG size/type and
SHA-256 photo digest; it also requires an `X-Device-Id` header. The API returns
the public-safe report, a short-lived `uploadUrl` and the presigned `uploadFields`
object. The client uploads the compressed photo using a multipart `POST`.
`GET /reports/nearby` returns only minimal report details and rounded distance;
`POST /reports/{id}/confirm` accepts the same device header and counts a device
once per report. Retryable offline submissions are held in IndexedDB and synced
when the browser reconnects. Never expose exact coordinates or private photo
URLs in public responses.

The organisation dashboard is served at `/org`. To enable sign-in, set
`VITE_API_BASE_URL`, `VITE_COGNITO_DOMAIN` (the full HTTPS Cognito Hosted UI
domain), and `VITE_COGNITO_CLIENT_ID` in `frontend/.env.local`. Register the
current app origin with the Cognito app client for `/org/callback` and `/org`
logout. Sign-in uses the OAuth authorization-code flow with PKCE and keeps the
access token in `sessionStorage` only. Responders and admins can view exact
coordinates and advance statuses; only admins can assign teams. The frontend
uses role claims only to show controls—the API enforces access. Original photo
downloads are deliberately disabled until a server-side EXIF-stripping
pipeline exists.

Run the frontend checks from `frontend/`:

```powershell
npm test
npm run build
npm audit
```

## Backend checks

The public report API and the Phase 3 organisation endpoints are implemented
and SAM-buildable, but no AWS deployment has succeeded. AWS Organizations
service-control policies denied the attempted Amplify and CloudFormation
operations; no cloud resources were created by those attempts. The browser
remains in local sample mode until `VITE_API_BASE_URL` is configured to a
deployed or local API endpoint. From `backend/`, install and test:

```powershell
npm install
npm test
npm run typecheck
```

Requirements for backend/deployment work:

- AWS SAM CLI
- AWS CLI
- Docker for `sam local`
- Git

Do not place AWS credentials or secrets in files under this repository. Configure an
AWS CLI profile locally and pass that profile to deployment commands.

## AWS region and deployment

`samconfig.toml` selects `eu-west-1` by default. AWS region is a deployment
setting, not a CloudFormation parameter: `sam deploy --region af-south-1`
changes the actual stack region. Check service availability, quotas, and pricing
before switching regions.

Use this preflight command to validate the template:

```powershell
sam validate --lint --template-file template.yaml
```

To build the SAM application, without deploying:

```powershell
$env:PATH = "$PWD\backend\node_modules\.bin;$env:PATH"
sam build --template-file template.yaml
```

AWS deployment will not be run automatically. Before deployment, the operator must
review the change set and explicitly approve it. Deployment creates billable AWS
resources, including DynamoDB indexes and S3 storage. Configure
`BudgetNotificationEmail` to create the optional 80%-of-budget notification.

Example deployment command (replace only the AWS CLI profile name):

```powershell
sam deploy --guided --region eu-west-1 --profile YOUR_LOCAL_AWS_PROFILE
```

The checked-in `samconfig.toml` includes `confirm_changeset = true`; pass
`--region af-south-1` only after deciding on that region. This command has not
been run.

Required account configuration is environment-specific:

- The default allowed origin is `http://127.0.0.1:5173`. Override `AppOrigin` for a deployed frontend.
- `AdditionalAppOrigin` can add the exact Amplify branch origin while retaining the local preview origin.
- A budget notification email is supplied through a SAM parameter.
- Cognito `admin` and `responder` groups protect `/org/reports` and
  `/org/reports/{id}`. Monthly summary/export and alerts are not implemented.
- The frontend can connect to the API by setting `VITE_API_BASE_URL`; photo uploads use the returned short-lived S3 URL.

## Verification

The infrastructure can be preflighted from the repository root with:

```powershell
sam validate --lint --template-file template.yaml
$env:PATH = "$PWD\backend\node_modules\.bin;$env:PATH"
sam build --template-file template.yaml
```

Backend logic checks are documented in [backend/README.md](./backend/README.md).

The deployment uses Node.js 24, selected before deployment because Node.js 20
is approaching its Lambda create-block date. AWS CLI profile `default` must be
authenticated locally before a change set can be prepared. Review the change
set before approving execution.

The static citizen frontend deploys to GitHub Pages through
`.github/workflows/deploy-pages.yml` after changes are pushed to `main`. Enable
GitHub Pages in the repository settings with **GitHub Actions** as the build
and deployment source. The public preview uses sample data and browser-local
storage because no API is deployed. The organisation workspace, sign-in,
photo uploads, and live reporting require a separately deployed backend and
configured Cognito client; GitHub Pages does not host those services.

## Data protection caution

Zimbabwean data protection obligations and AWS availability/pricing in the
selected region must be checked with qualified advice before production. This
repository does not make a legal or compliance determination.

The agreed MVP severity rule and rate limits are documented in
[backend/README.md](./backend/README.md). These are deterministic thresholds,
not an automated verification or AI assessment.

