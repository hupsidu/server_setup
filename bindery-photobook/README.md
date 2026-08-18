# Bindery — Photo Book Studio

A web-based photo book designer. Runs entirely in the browser (no build step, no
database required). PHP 8 is used only for the *optional* server-side save.

## What it does

- **Page types**: text pages, photo pages, and free mixes of both.
- **Photos**: drag to move, drag brass corners to resize (hold **Shift** for aspect
  lock), drag the top handle to **rotate**. Sliders for **rotate**, **tilt** (both
  axes / 3-D lean), **crop & reframe** (zoom + pan inside the frame), rounded
  corners, drop shadow and white photo border.
- **Text**: double-click to edit. Change **typeface, size, line height, colour**
  (picker + hex + quick swatches), bold, italic, alignment, and rotation.
- **Backgrounds**: per-page solid colour or gradient, with presets plus a custom
  colour picker.
- **Layouts**: one-click templates (full-bleed, photo + caption, two photos,
  four-photo grid, title page, text page).
- **Pages**: add, duplicate, delete, reorder-by-selecting in the left spine rail.
- **Book format**: square, landscape, or portrait.
- **Save / open**: books download as `.book` files and auto-save to your browser.
- **Export to PDF (print-ready for epubli)**: **Export** builds the whole book as a
  single PDF — one page per sheet, rendered at **300 DPI** with **3 mm bleed** and
  all transparency flattened, exactly matching what epubli's photo-book upload
  wants. Pick a trim size, and it reports the final dimensions and warns about
  low-resolution photos before you export. A **Print…** button still offers the
  browser's own print-to-PDF as a fallback.

## Export a print-ready PDF & order from epubli

1. Click **Export**.
2. **Page size (trim)** — choose an epubli size that matches your book's shape:
   - Square → 21 × 21 cm or 30 × 30 cm
   - Landscape → 28 × 21 cm (fits the 4:3 design edge-to-edge)
   - Portrait → 21 × 28 cm (fits the 3:4 design edge-to-edge)
   - or **Custom size…** for any other epubli format (mismatched shapes are
     centred with background bars rather than stretched).
3. Leave **Bleed** on **epubli — 3 mm** (the file is exported 6 mm wider/taller
   than the trim; epubli trims 3 mm off each edge).
4. Pick **Photo quality** (High = smaller file, Maximum = best).
5. Download either:
   - **Interior PDF** — just the content pages, or
   - **epubli package (.zip)** — an all-in-one bundle containing
     `interior.pdf`, a wraparound `cover.pdf` (back | spine | front — front is
     page 1, back is the last page, spine is a solid bar with the book title),
     and `README-epubli.txt` with the exact dimensions and upload steps.
6. Go to **[epubli.com](https://www.epubli.com/buch/fotobuch-drucken)** →
   *Fotobuch*, upload `interior.pdf` as the content and `cover.pdf` as the
   cover, check epubli's on-screen *Druckvorschau*, and order.

**Cover spine:** the package cover needs a spine width, which depends on your
book's page count, paper and binding. Bindery pre-fills an estimate
(~0.13 mm per leaf); for an exact fit, download epubli's cover template for
your chosen product, set the **Cover spine (mm)** field to match, and
re-export.

Notes for print quality:

- Colours are **RGB**; epubli converts to CMYK for printing, so very intense
  neon blues/greens/reds may print slightly more muted than on screen (this is
  true of any RGB → CMYK print workflow).
- For crisp photos, use images that are at least ~150–300 DPI at their printed
  size. The Export dialog flags any photo that falls below ~150 DPI.
- Extreme 3-D **tilt** is approximated in the PDF (canvas can't do true
  perspective); small leans reproduce faithfully.
- The PDF engine is bundled locally in `vendor/` (jsPDF, MIT licence) — no CDN,
  works offline. The `.zip` package is built with a tiny built-in store-only ZIP
  writer, so there are no extra dependencies.

Keyboard: **Ctrl/Cmd+Z / Shift+Z** undo/redo · **Ctrl/Cmd+S** save ·
**Ctrl/Cmd+D** duplicate element · **Delete** remove · **Arrows** nudge ·
**Esc** deselect.

## Deploy to book.pust.in (FTP)

Upload the contents of this folder to your web root. Two easy ways:

**FileZilla (GUI):** connect to `book.pust.in`, drag `index.html`, `style.css`,
`app.js` and the `vendor/` folder (and, if you want server saves, `api.php` +
the `data/` folder) into the public directory.

The included **`deploy.sh`** does this in one command (`FTP_PASS=… ./deploy.sh`).

**Command line (`lftp`):**
```bash
lftp -u 'f018a658,YOUR_NEW_PASSWORD' book.pust.in <<'BYE'
set ftp:ssl-allow true
mirror -R --verbose ./ /
bye
BYE
```
Adjust the target path (`/`) to your web root if the FTP account lands above it
(often `htdocs/`, `public_html/`, or `www/`). Then open **https://book.pust.in**.

> `index.html`, `style.css`, `app.js` and `vendor/` are required (the PDF export
> needs `vendor/`). `api.php` and `data/` are optional.

## Security note — rotate your FTP password

The FTP password was shared in a chat, so please treat it as exposed and change it
in your hosting panel after uploading. The `lftp` example above already assumes a
new password.

## Optional: server-side save (PHP)

The editor is fully functional without a backend. If you want books stored on the
server (e.g. to open them from another device):

1. Open `api.php` and set `BINDERY_TOKEN` to a long random secret. Until you do,
   the endpoint refuses all requests — it is never an open write endpoint.
2. Make `data/` writable by PHP.
3. Call `api.php?action=save|load|list` from your own code, sending the token in
   the `X-Bindery-Token` header. `data/.htaccess` blocks direct web access to the
   stored files.

If you don't need this, delete `api.php` and `data/`.

## Notes & limits

- Photos are embedded in the `.book` file as data, so large books make large files;
  browser auto-save may skip very large books (use **Save** to keep a copy).
- PDF export relies on the browser's print-to-PDF (best results in Chrome/Edge:
  enable *Background graphics*, set margins to *None*).
- No accounts, no tracking, no external services at runtime except Google Fonts.
