# Downstream

Downstream is an MVP platform for citizen reports of flooding and blocked drains,
sewage overflow, and polluted streams in Harare, Zimbabwe.

The MVP has two views:

- Public citizen reporting, feed, approximate zone map, confirmations, and offline report queue.
- Private organisation triage, exact-location map, teams, status workflow, and summaries.

The [approved UI plan](PLAN.md) and [interactive prototype](design/Downstream-Interactive-Prototype.html)
are design references. The prototype uses sample data and is not a deployed application.

## Repository layout

- `design/` - HTML prototype and future design exports.
- `frontend/` - Vite, React, TypeScript, and MapLibre citizen preview.
- `backend/` - SAM application and Node.js 20 TypeScript handlers (added in later phases).
- `template.yaml` - AWS SAM infrastructure skeleton.
- `PLAN.md` - screens, tokens, components, data, and interactions.

## MVP rules

- Categories are limited to `flooding_drains`, `sewage`, and `polluted_stream`.
- Public responses return approximate zones, never exact incident coordinates.
- Exact GPS and original photos are available only to authenticated organisation users.
- Photos are private and returned to authorised users through short-lived signed URLs.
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
The local preview stores report metadata in this browser's local storage; it does
not upload photos or send report data to a backend. Sample incidents are labelled
as sample data. Local reports are also marked as sample/local preview records.

The app can be pointed at an HTTP API by setting `VITE_API_BASE_URL` in a local
`.env.local` file under `frontend/`. The public `GET /reports` endpoint must return
an array of reports or `{ "reports": [...] }` containing approximate coordinates
only. `POST /reports` accepts category, description, exact latitude/longitude, and
photo content type; it must return `{ "reportId": "...", "uploadUrl": "..." }`
(or use `id` instead of `reportId`). The client uploads the compressed photo to
that short-lived URL using `PUT`, then looks up the resulting report in `GET
/reports`. Do not expose private photo URLs or exact coordinates in any public
response.

Run the frontend checks from `frontend/`:

```powershell
npm test
npm run build
npm audit
```

## Backend and AWS

The SAM template is an infrastructure skeleton; API handlers and frontend hosting
are not implemented yet.

Requirements for backend/deployment work:

- AWS SAM CLI
- AWS CLI
- Git

Do not place AWS credentials or secrets in files under this repository. Configure an
AWS CLI profile locally and pass that profile to deployment commands.

## AWS setup

The template uses a parameter for its application-region label. The default is
`eu-west-1`. CloudFormation resources are actually created in the region selected
by `sam deploy --region`. Verify that all required AWS services and quotas are
available before choosing `af-south-1`.

Use this preflight command to validate the template:

```powershell
sam validate --lint --template-file template.yaml
```

To build the SAM application, without deploying:

```powershell
sam build --template-file template.yaml
```

AWS deployment will not be run automatically. Before deployment, the operator must
review the change set and explicitly approve it.

Example deployment command (replace only the AWS CLI profile name):

```powershell
sam deploy --guided --region eu-west-1 --profile YOUR_LOCAL_AWS_PROFILE
```

Required account configuration is environment-specific:

- Cognito organisation users and groups `admin` and `responder` are added in later phases.
- A budget notification email is supplied through a SAM parameter or AWS account console.
- A frontend origin is restricted by CORS configuration after CloudFront is deployed.

## Verification

The Phase 0 implementation should be validated with:

```powershell
git status
sam validate --lint --template-file template.yaml
sam build --template-file template.yaml
```

## Data protection caution

Zimbabwean data protection obligations and AWS availability/pricing in the
selected region must be checked with qualified advice before production. This
repository does not make a legal or compliance determination.

