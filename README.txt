Muhammad Talha Sheraz — Portfolio + Admin Dashboard
===================================================

A fast personal portfolio with a secure admin dashboard. The public site is
hand-written HTML, CSS and JavaScript. Content is served by small serverless
functions (also runnable locally with `npm run dev`), and every section —
profile, photo, projects, skills, focus areas, languages, experience,
education, section copy and contact details — can be edited from /admin-m
without touching code.

Quick start (local)
-------------------
1. Install dependencies (Node 20 or newer):
     npm install
2. Create your local environment file and generate credentials:
     cp .env.example .env
     npm run hash-password -- "your-long-admin-password"
     node scripts/hash-password.mjs --secret
   Paste the printed ADMIN_PASSWORD_HASH and SESSION_SECRET values into .env.
3. Start the local server:
     npm run dev
   Website:  http://127.0.0.1:4173/
   Admin:    http://127.0.0.1:4173/admin-m

   Without a connected Blob store, content is saved to .data/content.json and
   uploaded files to ./uploads (both are git-ignored). Local uploads are capped
   at 4 MB by the dev server; large videos/PDFs need the Blob store (see
   "Videos & PDFs" below).

Run in VS Code
--------------
1. File -> Open Folder... and select this project folder.
2. Open the terminal (Ctrl + `) and run `npm install` the first time.
3. Press F5 and pick:
     Run portfolio (open site)   -> starts the dev server and opens /
     Run portfolio (open admin)  -> starts the dev server and opens /admin-m
   The server runs on http://127.0.0.1:4173. Stop it with the red square in
   the debug toolbar. You can also just run `npm run dev` in the terminal.

There is no compile/build step: the site is plain HTML, CSS and JavaScript and
the API routes are plain Node functions. "Building for production" means
deploying to Vercel (push to GitHub, or use the Vercel CLI shown below).

What you can manage from /admin-m
-------------------------------
- Profile: full name, short name, initials, designation / role (shown
  prominently in the hero and under the photo), hero headline, hero intro,
  hiring message (hero and contact — e.g. "Open to opportunities — full-time,
  contract & projects"), résumé PDF (upload to Vercel Blob), profile photo
  (upload or URL) and the four quick stats under the hero.
- About section: label, heading, paragraphs, pull quote and quick facts.
- Projects: add, edit, reorder and delete the flagship case studies — title,
  subtitle, category, kicker, tagline, description, highlights, stack,
  thumbnail, walkthrough video, duration, feature-deck PDF, deck label/note,
  optional external link and link slug.
- Lab projects: add, edit, reorder and delete the "More from the lab" cards.
- Skills: skill groups with title, description and skill list (JavaScript and
  React are included).
- Focus areas: the light-touch "Beyond the core" section — Data Science and
  Full Stack Development cards with title, tagline, description and skills.
- Languages: spoken languages with a proficiency note (English, Urdu).
- Experience: roles with period, current-role flag, achievements and tags.
- Education: qualifications with institution, years and details.
- Section headings: labels, headings and intros for every section (including
  "Beyond the core"), plus the "Also fluent in" list and footer note.
- Contact & socials: email, phone, location and social links.

Changes stay as drafts in the browser until you press "Save changes". Uploaded
images are resized (max 1600 px) and compressed to WebP in the browser before
they are sent.

Videos & PDFs (Vercel Blob)
---------------------------
- Every project has a "Walkthrough video" and a "Feature-deck PDF" field in
  the project editor, the profile has a "Résumé PDF" field, and the profile
  photo / thumbnails / lab images have their own upload fields. Each one can
  be set two ways:
    1. Upload a file: the field shows the new URL, a preview (video player,
       image, or PDF badge) and a Remove button.
    2. Paste a direct file URL (https://…) you already have.
- With a Blob store connected to the project, Upload video / Upload PDF go
  straight from the browser to Vercel Blob (so they are not limited by
  Vercel's 4.5 MB request body):
    video  MP4 or WebM   up to 1 GB   (MOV is accepted only up to 4 MB)
    PDF    PDF (project decks and the résumé)   up to 50 MB
  Uploaded images go to the same store through the 4 MB endpoint (they are
  compressed in the browser first). Files are stored under uploads/ with a
  timestamped name; the storage badge in the admin header reads "Vercel Blob".
- Without a Blob store (local development) uploads go to POST /api/upload and
  are saved in ./uploads; anything over 4 MB is refused with a message telling
  you to connect Blob. The badge reads "Local files".
- Assigning a new file replaces the field value immediately, and the previous
  file is deleted when it was an uploaded copy under /uploads/ (any other URL
  is left alone). The Remove button clears the field and deletes an uploaded
  copy the same way. Use "Save changes" to publish the project; closing the
  dialog without saving keeps the old value on the site (the uploaded file
  itself is already stored).
- The read-only PDF viewer works with Blob URLs; the download URL is never
  linked. Blobs are stored with public access and a 30-day cache lifetime.

Where the media lives (not in the repository)
---------------------------------------------
- Images, videos, PDFs and the résumé are NOT committed to GitHub. The
  repository holds only code and text; the old assets/, images/ and
  uploads/ folders are git-ignored and are not deployed.
- Every media slot is a URL stored in the content document. Leave a slot
  empty and the site shows a clean placeholder instead of a broken file:
    profile photo   -> the "MT" monogram on the hero frame
    thumbnail       -> a monogram poster tile on the project card
    video / PDF     -> the "Watch walkthrough" / "Read feature deck" buttons
                       disappear and the case-study tabs collapse
    résumé          -> every "Résumé" button is hidden
- A saved document from an older version (schema v3 or earlier) that still
  points at assets/… or images/… is upgraded automatically on read: those
  paths are cleared so the placeholders show. A v4 document is left as-is.
- To publish media: open /admin-m -> Profile (photo, résumé) and Projects /
  Lab projects (thumbnails, videos, PDFs) -> upload each file -> Save changes.
  "Loading" the files from your computer is enough; nothing else needs to be
  committed.
- If a Blob URL is later deleted, the site falls back to the same placeholder
  (image tiles) rather than showing a broken-image icon.

Moving the existing files to Blob in one command
------------------------------------------------
The folders assets/ and images/ are still on your disk (they are git-ignored,
so they never reach GitHub). To push them to Blob while keeping the same
paths — e.g. assets/p1/Portfolio_Showcase_Video.mp4 ->

    set BLOB_READ_WRITE_TOKEN=vercel_blob_rw_…     # Windows
    npm run upload-assets -- --dry-run             # preview the file list
    npm run upload-assets                          # upload everything
    npm run upload-assets -- --print-urls          # also print each URL

Create the token in Vercel -> Storage -> your Blob store -> Store settings ->
Tokens. The script prints the public URL of every uploaded file; paste those
URLs into the matching fields in /admin-m and press "Save changes". When you
are done the local folders can be deleted — nothing references them any more.

Connecting the codebase to your Blob store
------------------------------------------
There is nothing to code: lib/storage.js detects the connection and
api/blob-upload.js authorises the browser uploads. You only need the store
connected to the project and a fresh deployment.

1. On Vercel: Storage -> your Blob store -> Connect to project (choose the
   project, Production + Preview). Vercel injects the store's environment
   variables into Project -> Settings -> Environment Variables:
     BLOB_STORE_ID              the store this project writes to
     BLOB_WEBHOOK_PUBLIC_KEY    used to sign and verify upload URLs
     BLOB_READ_WRITE_TOKEN      optional; only present if you asked for it
2. Redeploy the project — environment variables are captured at deploy time,
   so a store connected after the last deployment needs a fresh deploy.
   (Vercel's own hint: redeploy each project before revoking a token.)
3. Open /admin-m: the badge should read "Vercel Blob" and the project editor
   hints "goes straight to Vercel Blob".

Two ways the code talks to the store, both supported:
- OIDC (the default since Vercel Blob switched to it). Vercel injects
  BLOB_STORE_ID plus a rotating VERCEL_OIDC_TOKEN into the function
  environment. The server signs a short-lived, single-file delegation
  (issueSignedToken) and the browser PUTs to a presigned URL — no long-lived
  token ever leaves the server.
- A read-write token (BLOB_READ_WRITE_TOKEN), if you keep one. The server
  then issues classic client tokens instead.
If both are present the read-write token is used; the OIDC path stays the
fallback. For local development you can run `vercel env pull .env`; leave the
Blob variables empty to keep using ./uploads.

Rebuilding the vendored Blob client (only if you upgrade @vercel/blob)
  npx esbuild scripts/blob-client-entry.js --bundle --format=esm \
    --platform=browser --target=es2020 --minify --legal-comments=none \
    --define:process.env='{}' --define:process.env.NODE_ENV='"production"' \
    --outfile=js/vendor/vercel-blob-client.js

Page order and motion
---------------------
- The page leads with Selected work (01), then Experience (02), More from the
  lab (03), Skills & stack (04), Beyond the core (05), About (06) and Contact
  (07) — flagship projects first, followed by roles and achievements.
- The hero shows the designation and hiring message side by side, with a
  "Hire me" call to action in the hero, header and mobile menu.
- Motion is subtle and fast: a staggered hero entrance, fade/slide-in on
  scroll, hover lifts on cards and buttons, and a soft dialog/backdrop
  transition. Everything is disabled automatically under
  `prefers-reduced-motion: reduce`.
- Older saved content that still contains the retired "available for
  freelance" wording is upgraded automatically when it is served or saved.

Project PDFs — read-only viewer
-------------------------------
- All download buttons and direct PDF links for projects have been removed.
- Clicking "Watch walkthrough" opens the case study with the walkthrough film.
- Clicking "Read feature deck" (or the Feature deck tab) renders the PDF inside
  the site with PDF.js: pages are painted onto canvases, there is no text
  layer, no download/print/open buttons, and right-click, drag, copy, Ctrl+S
  and Ctrl+P are blocked inside the viewer. Only zoom and page navigation are
  available.
- The project PDFs are uploaded to Vercel Blob (see "Where the media lives")
  and fetched from there by the viewer. They are never linked from the page.
- PDF.js runtime files are vendored in js/vendor/pdfjs/ so the viewer works
  without a bundler or CDN.

Project structure
-----------------
index.html                 Public page shell (hydrated from /api/content)
css/style.css              Editorial design system for the public site
js/app.js                  Content rendering, dialog, mobile menu, contact form
js/pdf-viewer.js           Read-only PDF.js canvas viewer
js/vendor/pdfjs/           PDF.js runtime (pdf.min.mjs + worker)
admin-m.html               Admin dashboard shell
css/admin.css              Admin dashboard styles
js/admin.js                Login, editors, modals, uploads, saving
js/vendor/vercel-blob-client.js  @vercel/blob client SDK bundle (direct uploads)
scripts/blob-client-entry.js     Source used to rebuild that bundle (esbuild)
shared/default-content.js  Default content (single source of truth for
                           server defaults and browser fallback)
lib/http.js                JSON/body/cookie helpers for API handlers
lib/auth.js                scrypt password check, signed session cookies,
                           login rate limiting, CSRF origin check
lib/storage.js             Vercel Blob (production) or local files (dev)
lib/content.js             Validation, sanitising and saving of content
api/auth/login.js          POST  — sign in, sets HttpOnly session cookie
api/auth/logout.js         POST  — sign out
api/auth/session.js        GET   — session status
api/content.js             GET   — public content; PUT — save (admin only)
api/upload.js              POST  — image / small media upload (admin only); DELETE — remove
api/blob-upload.js         POST  — Vercel Blob upload authorisation (admin only):
                                  client token (read-write token) or presigned
                                  URL (OIDC)
server.js                  Local dev server (static files + API routes)
scripts/hash-password.mjs  Generates ADMIN_PASSWORD_HASH / SESSION_SECRET
scripts/upload-assets-to-blob.mjs  Uploads assets/ and images/ to Vercel Blob
vercel.json                Clean URLs, security headers, caching
robots.txt / sitemap.xml   Search engine basics (admin + api disallowed)

Deploying on Vercel
-------------------
1. Push the repository to GitHub. Vercel auto-deploys every push to `main`.
   Framework preset: Other. Build command: none. Output directory: `.`.
   The functions in api/ are detected automatically (Node 20+).
2. Add environment variables (Project → Settings → Environment Variables):
     ADMIN_PASSWORD_HASH   from `npm run hash-password -- "your-password"`
     SESSION_SECRET        from `node scripts/hash-password.mjs --secret`
                           (at least 32 characters)
     BLOB_READ_WRITE_TOKEN created automatically when you connect a Blob store
3. Create the storage for content and images:
     Vercel Dashboard → Storage → Create → Blob → choose public access →
     connect it to this project.
   Vercel adds BLOB_STORE_ID and BLOB_WEBHOOK_PUBLIC_KEY to the project
   automatically (plus BLOB_READ_WRITE_TOKEN if you ask for one). Redeploy if
   the variables were added after the last deployment.
   The store powers: content storage, images, and direct video/PDF uploads
   (up to 1 GB / 50 MB).
4. Redeploy, then open https://<your-domain>/admin-m and sign in. The header
   badge should read "Vercel Blob".

Deploy from the terminal with the Vercel CLI (optional, instead of GitHub)
1. npm install -g vercel
2. vercel login
3. Add the environment variables once (paste each value when prompted):
     vercel env add ADMIN_PASSWORD_HASH production
     vercel env add SESSION_SECRET production
4. vercel          -> preview deployment
   vercel --prod   -> production deployment (no build step is needed)

Without a connected Blob store in production, the API cannot persist changes
(serverless filesystems are read-only), so connect the Blob store before
editing on the live site. A Blob store is free on the Hobby plan (1 GB storage
and generous operations).

Rotating credentials
--------------------
- New password: run `npm run hash-password -- "new-password"`, update
  ADMIN_PASSWORD_HASH in Vercel (and locally), redeploy. Existing sessions stay
  valid until they expire.
- Force sign-out everywhere: generate a new SESSION_SECRET and redeploy.

Security notes
--------------
- Passwords are stored only as scrypt hashes; verification is constant-time.
- Sessions are HMAC-SHA256 signed tokens in an HttpOnly, SameSite=Lax cookie
  (Secure on HTTPS), valid for 12 hours.
- Sign-in attempts are rate limited (6 failures per IP per 10 minutes).
- State-changing API calls require a valid session and a same-origin request.
- Content is validated and sanitised on every save; unsafe URLs such as
  javascript: links are dropped.
- /admin-m and /api are excluded from search engines and marked no-store.

Local preview of the public site only
-------------------------------------
`npm run dev` is recommended (it also serves /api/content and the admin). The
old static-only preview (`python -m http.server`) still shows the site because
js/app.js falls back to shared/default-content.js when the API is unreachable,
but admin changes will not be available.
