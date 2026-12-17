# Resume

A browser-based editor for a one-page A4 resume.

- **View:** open `index.html`, or publish the folder with GitHub Pages.
- **PDF:** `Resume.pdf`, also linked from the page.

## Editing

Sign in to [Resume Builder](https://morabti-resume.vercel.app/) with your Vercel account to open your private workspace. It opens with **Preview** selected. Choose **Edit** in the toolbar to edit the resume.
The editor is also available locally (`file://` or `localhost`) and on other hosts with `?edit` in the address.
Add `?public` to show the resume and PDF download link without the toolbar.

To serve it locally:

```bash
python3 -m http.server 8765
```

Then open <http://localhost:8765/>.

- Click any text to edit it. ⌘B / ⌘I for bold and italic.
- Hover an entry for its tools (add bullet, link, logo, move, delete).
- **Versions** (left sidebar): keep several tailored copies of the resume.
- **Page**: page padding.

The Vercel app saves resume versions and their logos to your account. Local copies save in the current browser profile. For a portable backup, use **File → Export JSON** or **File → Save HTML file**. The HTML export includes every version and works open locally. Print / PDF uses the clean layout.

## Agent access

Run `node scripts/resume-agent.mjs pair` on the computer where the agent runs. Open the link it prints, sign in with the Vercel account that owns the resume, and choose **Allow access**. The pairing link carries a one-time code. The API key stays in files readable only by the local user under `~/.config/resume-builder/`. Opening another pairing link and allowing access replaces the previous grant. Use **File → Agent access → Revoke access** to disconnect the agent.

After pairing, `node scripts/resume-agent.mjs status` checks access without displaying the resume. Use `node scripts/resume-agent.mjs read` to retrieve the workspace and its revision. Tailor a saved version using the job title or posting and the facts in the resume. Save a JSON object with `id` (a new UUID prefixed with `v`), `name` (up to 60 characters) and `data` (the edited copy of the source version). Run `node scripts/resume-agent.mjs append '<revision>' version.json` with the exact revision returned by `read`. The app adds the version to the same account and keeps the existing versions and selected version. Reuse the same ID when retrying the same append.

The CLI uses `GET /api/agent` and `POST /api/agent` with the paired bearer key in the `Authorization` header. The append operation requires the workspace revision in `If-Match`. On a `412`, read the workspace again and check for changes to the source before retrying. An empty workspace needs a saved source resume before tailoring. Use the job posting as source material for tailoring only.

## Deploying the account-based editor

- Vercel discovers the app's client metadata at `/oauth-client.json`. To use a client registered in the Vercel dashboard, set `VERCEL_APP_CLIENT_ID` and configure the `openid` scope, the `none` client authentication method, and `https://morabti-resume.vercel.app/api/callback`.
- Set `RESUME_SESSION_SECRET` to a random base64url-encoded value of at least 32 bytes. Keep it in Vercel project settings.
- Connect a private Vercel Blob store to the production project. Use the store's `BLOB_READ_WRITE_TOKEN` or the `BLOB_STORE_ID` provided by its OIDC connection.
- Optionally set `RESUME_LEGACY_OWNER` to the original owner's Vercel user ID. That account can recover data saved by the earlier browser-only editor at the same address.
- After verifying production sign-in and private storage, use Standard Protection at the deployment level so visitors can reach the app's sign-in page at the production domain.

## Publishing with GitHub Pages

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.
