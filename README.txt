Muhammad Talha Sheraz — Portfolio
==================================

A fast, dependency-free static portfolio built with hand-written HTML, CSS and JavaScript.
No build step is required and it deploys directly to Vercel.

Structure
---------
index.html                         Main page: hero, selected work, about, experience, stack, contact
css/style.css                      Complete design system, layout, animations and responsive rules
js/app.js                          Navigation, reveal animations, counters, project dialog and contact form
assets/p1/                         Nexus — thumbnail, walkthrough video and 25-page feature deck
assets/p2/                         SalesAgent — thumbnail, walkthrough video and 27-screen feature guide
assets/p3/                         enViz — thumbnail, walkthrough video and 17-feature platform guide
assets/resume/                     Latest resume PDF used by every "Resume" button
images/profile.jpg                 Hero portrait
images/                            Older project thumbnails used in "More from the lab"
favicon.svg                        Site icon
vercel.json                        Clean URLs and long-lived caching for /assets
robots.txt / sitemap.xml           Search engine basics

How to edit content
-------------------
1. Text, experience, skills and project cards live in index.html.
2. Case-study dialog details (highlights, stack, video, poster and PDF paths) live in the
   `projects` object near the top of the project dialog section in js/app.js.
3. Colours, fonts, spacing and breakpoints are defined at the top of css/style.css.
4. To replace a project video, poster or PDF, keep the same file name in assets/pN/ or update
   the paths in both index.html and js/app.js.

Project showcase
----------------
- Clicking a project thumbnail or "Open case study" opens an accessible <dialog>.
- The dialog loads the walkthrough video on demand (preload="metadata" on the page) and
  releases it on close, so the 27 MB of video is not fetched on first page load.
- Each case study links to its PDF feature deck (open in a new tab) and offers a download.
- Deep links work too: /#project-nexus, /#project-sales and /#project-enviz.
- "Next project" cycles through the three builds.

Contact form
------------
The form posts to Formspree (https://formspree.io/f/mnnvejrn) with AJAX and a native POST
fallback. Replace the form `action` in index.html if you switch providers. The site itself
does not use a database.

Deploying on Vercel
-------------------
1. Push the repository to GitHub.
2. Vercel auto-deploys every push to `main` when the GitHub integration is connected.
3. Framework preset: Other. Build command: none. Output directory: `.` (repository root).
4. No environment variables are needed for this static site.

Local preview
-------------
Run `python -m http.server 4173` in this folder and open http://127.0.0.1:4173/.
