# Resume

A one-page A4 resume, built as a single self-contained HTML file.

- **View:** open `index.html`, or publish the folder with GitHub Pages.
- **PDF:** `Resume.pdf`, also linked from the page.

## Editing

The page doubles as a small resume editor. The editor appears when the file is opened locally
(`file://` or `localhost`), or on any address with `?edit` added, for example `https://<user>.github.io/<repo>/?edit`.
Visitors to the published site see the resume only. Add `?public` to a local address to preview what visitors see.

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
