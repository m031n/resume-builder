# Resume

A one-page A4 resume, built as a single self-contained HTML file.

- **View:** open `index.html`, or publish the folder with GitHub Pages.
- **PDF:** `Resume.pdf`, also linked from the page.

## Editing

The [Vercel site](https://morabti-resume.vercel.app/) opens with **Preview** selected. Choose **Edit** in the toolbar to edit the resume.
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

Edits are kept in the browser. To store them in the file, use **File → Save HTML file**
and save over `index.html`, then commit. Print / PDF uses the clean layout.

## Publishing with GitHub Pages

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.
