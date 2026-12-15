# Resume

A one-page A4 resume, built as a single self-contained HTML file.

- **View:** open `index.html`, or publish the folder with GitHub Pages.
- **PDF:** `Resume.pdf`, also linked from the page.

## Editing

Sign in to the [private Vercel site](https://morabti-resume.vercel.app/) with your Vercel account. It opens with **Preview** selected. Choose **Edit** in the toolbar to edit the resume.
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

Edits are saved automatically in the current browser profile for the address you use. For a portable backup, use **File → Export JSON** or **File → Save HTML file**. An exported HTML file includes the saved resume versions and should be treated as private. Print / PDF uses the clean layout.

## Publishing with GitHub Pages

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.
