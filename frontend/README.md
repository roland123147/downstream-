# Frontend

The Vite + React + TypeScript frontend includes the public Harare reporting
preview and the protected organisation workspace.

## Run locally

```powershell
npm install
npm run dev
```

The public preview runs at the localhost URL printed by Vite. Without
`VITE_API_BASE_URL`, it uses clearly labelled sample data and stores local
preview reports in this browser.

## GitHub Pages

The repository deploys this frontend from `main` using
`.github/workflows/deploy-pages.yml`. Configure the repository's Pages source
as **GitHub Actions**. The Pages site is a static citizen preview: it uses
sample data and browser-local storage until a backend is deployed. Organisation
sign-in and live reports are not available without the API and Cognito settings.

## Organisation workspace

Open `/org` to access the Cognito sign-in page. Configure these values in
`.env.local` before using sign-in:

- `VITE_API_BASE_URL`: deployed or local API base URL.
- `VITE_COGNITO_DOMAIN`: full HTTPS Cognito Hosted UI domain.
- `VITE_COGNITO_CLIENT_ID`: public OAuth app client ID (do not create a client
  secret for this browser client).

The Cognito app client must allow the current origin's `/org/callback` callback
and `/org` logout URL. The client uses authorization-code flow with PKCE and
keeps its access token in session storage. Exact coordinates are available only
to users in the `admin` or `responder` group. Team assignment is admin-only.
Photo downloads are not available until server-side EXIF stripping is added.

## Checks

```powershell
npm test
npm run build
```
