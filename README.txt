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

   Without a Vercel Blob token, content is saved to .data/content.json and
   uploaded images to ./uploads (both are git-ignored).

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
  contract & projects"), résumé PDF path, profile photo (upload or URL) and the
  four quick stats under the hero.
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
- The PDF files still live under assets/p1, assets/p2 and assets/p3 so the
  viewer can fetch them. They are never linked from the page.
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
api/upload.js              POST  — image upload (admin only); DELETE — remove
server.js                  Local dev server (static files + API routes)
scripts/hash-password.mjs  Generates ADMIN_PASSWORD_HASH / SESSION_SECRET
assets/p1, p2, p3          Project thumbnails, walkthrough videos, PDFs
assets/resume/             Résumé PDF used by every "Résumé" button
images/profile.png         Profile photo (hero + about)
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
   Vercel adds BLOB_READ_WRITE_TOKEN to the project automatically. Redeploy if
   the variable was added after the last deployment.
4. Redeploy, then open https://<your-domain>/admin-m and sign in.

Deploy from the terminal with the Vercel CLI (optional, instead of GitHub)
1. npm install -g vercel
2. vercel login
3. Add the environment variables once (paste each value when prompted):
     vercel env add ADMIN_PASSWORD_HASH production
     vercel env add SESSION_SECRET production
4. vercel          -> preview deployment
   vercel --prod   -> production deployment (no build step is needed)

Without BLOB_READ_WRITE_TOKEN in production, the API cannot persist changes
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
