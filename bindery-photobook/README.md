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
- **Export**: "Export" opens the print dialog — choose *Save as PDF* to get the
  whole book, one spread per page.

Keyboard: **Ctrl/Cmd+Z / Shift+Z** undo/redo · **Ctrl/Cmd+S** save ·
**Ctrl/Cmd+D** duplicate element · **Delete** remove · **Arrows** nudge ·
**Esc** deselect.

## Deploy to book.pust.in (FTP)

Upload the contents of this folder to your web root. Two easy ways:

**FileZilla (GUI):** connect to `book.pust.in`, drag `index.html`, `style.css`,
`app.js` (and, if you want server saves, `api.php` + the `data/` folder) into the
public directory.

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

> Only `index.html`, `style.css` and `app.js` are required. `api.php` and `data/`
> are optional.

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
