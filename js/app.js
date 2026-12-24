/* ==========================================================================
   Muhammad Talha Sheraz — Portfolio
   Loads content from /api/content (falling back to the bundled defaults),
   renders the page, and powers the case-study dialog, read-only PDF deck,
   mobile menu and contact form.
   ========================================================================== */

import { createPdfViewer } from "./pdf-viewer.js";

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const scrollBehavior = prefersReduced ? "auto" : "smooth";

/* --------------------------------------------------------------------------
   DOM helpers
   -------------------------------------------------------------------------- */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in node && key !== "list" && typeof value !== "string") {
      node[key] = value;
    } else {
      node.setAttribute(key, value === true ? "" : value);
    }
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

function icon(name, className = "icon") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

function setText(selector, text) {
  const node = $(selector);
  if (node) node.textContent = text ?? "";
}

function initialsOf(title) {
  return String(title || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

/* Poster stand-in used when a project has no thumbnail (or the image fails
   to load): a quiet monogram tile that keeps the card's 16:9 frame. */
function placeholderTile(title) {
  return el(
    "span",
    { class: "project-placeholder", "aria-hidden": "true" },
    el("span", { class: "project-placeholder-mark" }, initialsOf(title) || "MT")
  );
}

/* --------------------------------------------------------------------------
   Content
   -------------------------------------------------------------------------- */
async function loadContent() {
  try {
    const response = await fetch("/api/content", {
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data || !data.content) throw new Error("Malformed content payload");
    return data.content;
  } catch (error) {
    console.warn("[portfolio] content API unavailable, using bundled defaults.", error);
    const module = await import("../shared/default-content.js");
    return module.defaultContent;
  }
}

/* --------------------------------------------------------------------------
   Renderers
   -------------------------------------------------------------------------- */
function renderSocials(container, socials) {
  if (!container) return;
  container.replaceChildren(
    ...socials.map((social) =>
      el(
        "a",
        {
          class: "social-link",
          href: social.url,
          target: /^https?:/i.test(social.url) ? "_blank" : null,
          rel: /^https?:/i.test(social.url) ? "noopener" : null
        },
        social.label,
        icon("arrow-up-right")
      )
    )
  );
}

function hydrateHeader(content) {
  const { profile } = content;
  setText("#brandInitials", profile.initials || "MT");
  setText("#brandName", profile.name);
  setText("#heroCaptionName", profile.name);
  setText("#heroCaptionRole", profile.role);

  $$("[data-resume-link]").forEach((link) => {
    if (!profile.resume) {
      link.hidden = true;
      return;
    }
    link.href = profile.resume;
    link.hidden = false;
    // Same-origin files can download directly; cross-origin Blob URLs ignore
    // the download attribute, so open them in a new tab instead.
    let sameOrigin = false;
    try {
      sameOrigin = new URL(profile.resume, window.location.href).origin === window.location.origin;
    } catch {
      sameOrigin = false;
    }
    if (sameOrigin) {
      link.setAttribute("download", "");
      link.removeAttribute("target");
      link.removeAttribute("rel");
    } else {
      link.removeAttribute("download");
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener");
    }
  });

  const mobileBrand = $(".mobile-menu-head .brand-mark");
  if (mobileBrand) mobileBrand.textContent = profile.initials || "MT";
  const mobileBrandName = $(".mobile-menu-head .brand-name");
  if (mobileBrandName) mobileBrandName.textContent = profile.name;
}

/* Hero portrait: an uploaded photo when there is one, otherwise the initials
   on the same frame. `showHeroMonogram` is also used when the image fails. */
function showHeroMonogram(photo, profile) {
  photo.removeAttribute("src");
  photo.hidden = true;
  const frame = photo.closest(".hero-photo");
  if (!frame) return;
  frame.classList.add("is-empty");
  let monogram = frame.querySelector(".hero-monogram");
  if (!monogram) {
    monogram = el("span", { class: "hero-monogram", "aria-hidden": "true" });
    frame.append(monogram);
  }
  monogram.textContent = profile.initials || "MT";
}

function setHeroPhoto(photo, profile) {
  const frame = photo.closest(".hero-photo");
  if (!profile.photo) {
    showHeroMonogram(photo, profile);
    return;
  }
  if (frame) {
    frame.classList.remove("is-empty");
    frame.querySelector(".hero-monogram")?.remove();
  }
  photo.hidden = false;
  if (photo.getAttribute("src") !== profile.photo) photo.src = profile.photo;
}

function hydrateHero(content) {
  const { profile } = content;

  const role = $("#heroRole");
  if (role) {
    if (profile.role) {
      role.textContent = profile.role;
      role.parentElement.hidden = false;
    } else {
      role.parentElement.hidden = true;
    }
  }

  if (profile.name && profile.role) document.title = `${profile.name} — ${profile.role}`;

  const status = $("#heroStatus");
  if (status) {
    const wrap = status.parentElement;
    if (profile.availability) {
      status.textContent = profile.availability;
      wrap.hidden = false;
    } else {
      wrap.hidden = true;
    }
  }

  setText("#heroTitle", profile.tagline);
  setText("#heroLead", profile.intro);

  const photo = $("#heroPhoto");
  if (photo) {
    photo.alt = profile.photoAlt || `Portrait of ${profile.name}`;
    setHeroPhoto(photo, profile);
    // A URL that fails to load (deleted blob, wrong path) falls back to the
    // monogram rather than a broken-image icon.
    photo.addEventListener("error", () => {
      if (photo.getAttribute("src")) showHeroMonogram(photo, profile);
    });
  }

  const stats = $("#heroStats");
  if (stats) {
    stats.replaceChildren(
      ...profile.stats.map((stat) => el("div", { class: "hero-stat" }, el("dt", {}, stat.value), el("dd", {}, stat.label)))
    );
    stats.hidden = profile.stats.length === 0;
  }
}

function projectCard(project, index, total) {
  const number = String(index + 1).padStart(2, "0");

  // Only a video (or, failing that, a deck) has something to open; with
  // neither, the media tile is decorative and the card is not a button.
  const hasMedia = Boolean(project.video || project.pdf);
  const mediaTag = hasMedia ? "button" : "div";
  const mediaProps = hasMedia
    ? {
        type: "button",
        "data-project-open": project.id,
        "data-project-tab": "overview",
        "aria-label": `Open the ${project.title} case study`
      }
    : { "aria-hidden": "true" };
  const mediaBtn = el(mediaTag, { class: `project-media-btn${hasMedia ? "" : " is-static"}`, ...mediaProps });

  if (project.thumbnail) {
    mediaBtn.append(
      el("img", {
        src: project.thumbnail,
        alt: `${project.title}${project.subtitle ? ` — ${project.subtitle}` : ""}`,
        loading: index === 0 ? "eager" : "lazy",
        decoding: "async",
        width: 1280,
        height: 800
      })
    );
    const image = mediaBtn.firstElementChild;
    // Broken media URL (a deleted blob, a typo): fall back to the monogram.
    image.addEventListener("error", () => {
      image.remove();
      mediaBtn.prepend(placeholderTile(project.title));
    });
  } else {
    mediaBtn.append(placeholderTile(project.title));
  }
  if (project.video || project.pdf) {
    mediaBtn.append(el("span", { class: "play-badge", "aria-hidden": "true" }, icon("play")));
  }

  const deckLabel = (project.pdfLabel || "Feature deck").toLowerCase();

  const actions = el(
    "div",
    { class: "project-actions" },
    project.video
      ? el(
          "button",
          { type: "button", class: "btn btn-primary btn-sm", "data-project-open": project.id, "data-project-tab": "overview" },
          icon("play"),
          "Watch walkthrough"
        )
      : null,
    project.pdf
      ? el(
          "button",
          { type: "button", class: "btn btn-ghost btn-sm", "data-project-open": project.id, "data-project-tab": "deck" },
          icon("file"),
          `Read ${deckLabel}`
        )
      : null,
    project.link
      ? el(
          "a",
          { class: "text-link", href: project.link, target: "_blank", rel: "noopener" },
          "Visit project",
          icon("arrow-up-right")
        )
      : null
  );

  const facts = [];
  if (project.video && project.duration) facts.push(el("span", {}, icon("play"), project.duration));
  if (project.pdf && project.pdfNote) facts.push(el("span", {}, icon("file"), project.pdfNote));

  const body = el(
    "div",
    { class: "project-body" },
    el(
      "p",
      { class: "project-meta" },
      el("span", { class: "num" }, `${number} / ${String(total).padStart(2, "0")}`),
      el("span", { class: "sep", "aria-hidden": "true" }),
      el("span", {}, project.category || "Project")
    ),
    el(
      "h3",
      {},
      project.title,
      project.subtitle ? el("span", { class: "project-sub" }, project.subtitle) : null
    ),
    project.tagline ? el("p", { class: "project-tagline" }, project.tagline) : null,
    project.description ? el("p", { class: "project-desc" }, project.description) : null,
    project.stack.length
      ? el(
          "ul",
          { class: "tag-row", "aria-label": `${project.title} stack and focus` },
          project.stack.map((item) => el("li", { class: "tag" }, item))
        )
      : null,
    actions,
    facts.length ? el("p", { class: "project-facts" }, facts) : null
  );

  return el(
    "article",
    { class: "project", "data-reveal": "" },
    el("div", { class: "project-media" }, mediaBtn),
    body
  );
}

function hydrateWork(content) {
  const section = content.sections.work;
  setText("#workLabel", section.label || "Selected work");
  setText("#workTitle", section.title);
  setText("#workIntro", section.intro);

  const list = $("#workList");
  const projects = content.projects;
  list.replaceChildren(...projects.map((project, index) => projectCard(project, index, projects.length)));
  $("#work").hidden = projects.length === 0;
}

function hydrateLab(content) {
  const section = content.sections.lab;
  const items = content.labProjects;

  setText("#labLabel", section.label || "More from the lab");
  setText("#labTitle", section.title);
  setText("#labIntro", section.intro);

  const link = $("#labLink");
  if (link) {
    if (section.linkUrl) {
      link.href = section.linkUrl;
      link.querySelector("span").textContent = section.linkLabel || "Explore GitHub";
      link.hidden = false;
    } else {
      link.hidden = true;
    }
  }

  const grid = $("#labGrid");
  grid.replaceChildren(
    ...items.map((item, index) => {
      const media = el("div", { class: "lab-media" });
      if (item.image) {
        const img = el("img", {
          src: item.image,
          alt: "",
          loading: "lazy",
          decoding: "async",
          width: 800,
          height: 600
        });
        img.addEventListener("error", () => {
          img.remove();
          media.append(el("span", { class: "lab-monogram", "aria-hidden": "true" }, initialsOf(item.title)));
        });
        media.append(img);
      } else {
        media.append(el("span", { class: "lab-monogram", "aria-hidden": "true" }, initialsOf(item.title)));
      }

      const inner = [
        media,
        el(
          "div",
          { class: "lab-body" },
          item.category ? el("span", { class: "lab-cat" }, item.category) : null,
          el("h3", {}, item.title),
          item.description ? el("p", {}, item.description) : null,
          el("span", { class: "lab-link" }, item.linkLabel || "View project", icon("arrow-up-right"))
        )
      ];

      const props = {
        class: "lab-card",
        "data-reveal": "",
        style: `--reveal-delay:${(index % 4) * 70}ms`
      };

      if (item.url) {
        props.href = item.url;
        props.target = "_blank";
        props.rel = "noopener";
        return el("a", props, inner);
      }
      return el("div", props, inner);
    })
  );

  $("#lab").hidden = items.length === 0;
}

function hydrateAbout(content) {
  const about = content.sections.about;
  const { profile, languages } = content;

  setText("#aboutLabel", about.label || "About");
  setText("#aboutTitle", about.title);

  const paragraphs = $("#aboutParagraphs");
  paragraphs.replaceChildren(...about.paragraphs.map((text) => el("p", {}, text)));

  const quote = $("#aboutQuote");
  if (quote) {
    if (about.quote) {
      quote.textContent = about.quote;
      quote.hidden = false;
    } else {
      quote.hidden = true;
    }
  }

  const facts = $("#aboutFacts");
  facts.replaceChildren(
    ...about.facts.map((fact) => el("div", { class: "fact" }, el("dt", {}, fact.label), el("dd", {}, fact.value)))
  );
  facts.hidden = about.facts.length === 0;

  const langWrap = $("#aboutLanguagesWrap");
  const langList = $("#aboutLanguages");
  if (languages.length) {
    langList.replaceChildren(
      ...languages.map((language) =>
        el(
          "div",
          { class: "lang-item" },
          el("strong", {}, language.name),
          language.level ? el("span", {}, language.level) : null
        )
      )
    );
    langWrap.hidden = false;
  } else {
    langWrap.hidden = true;
  }

  const resume = $(".about-resume");
  if (resume && !profile.resume) resume.hidden = true;

  const card = $(".about-card");
  if (card) card.hidden = about.facts.length === 0 && languages.length === 0 && !profile.resume;
}

function hydrateExperience(content) {
  const section = content.sections.experience;
  const jobs = content.experience;
  const education = content.education;

  setText("#expLabel", section.label || "Experience");
  setText("#expTitle", section.title);
  setText("#expIntro", section.intro);

  const list = $("#expList");
  list.replaceChildren(
    ...jobs.map((job) =>
      el(
        "article",
        { class: "exp-item", "data-reveal": "" },
        el(
          "div",
          { class: "exp-aside" },
          job.period ? el("p", { class: "exp-period" }, job.period) : null,
          job.current ? el("span", { class: "exp-badge" }, "Current") : null
        ),
        el(
          "div",
          { class: "exp-main" },
          el("h3", { class: "exp-role" }, job.role),
          job.company ? el("p", { class: "exp-company" }, job.company) : null,
          job.bullets.length
            ? el("ul", { class: "exp-bullets" }, job.bullets.map((bullet) => el("li", {}, bullet)))
            : null,
          job.tags.length
            ? el(
                "ul",
                { class: "tag-row", "aria-label": `${job.role} focus areas` },
                job.tags.map((tag) => el("li", { class: "tag" }, tag))
              )
            : null
        )
      )
    )
  );

  const eduBlock = $("#eduBlock");
  const eduList = $("#eduList");
  if (education.length) {
    eduList.replaceChildren(
      ...education.map((item) =>
        el(
          "div",
          { class: "edu-item" },
          el("h4", {}, item.degree),
          [item.school, item.period].filter(Boolean).length
            ? el("p", {}, [item.school, item.period].filter(Boolean).join(" · "))
            : null,
          item.details ? el("p", {}, item.details) : null
        )
      )
    );
    eduBlock.hidden = false;
  } else {
    eduBlock.hidden = true;
  }

  $("#experience").hidden = jobs.length === 0 && education.length === 0;
}

function hydrateStack(content) {
  const section = content.sections.stack;
  const { skillGroups, languages } = content;

  setText("#stackLabel", section.label || "Skills & stack");
  setText("#stackTitle", section.title);
  setText("#stackIntro", section.intro);

  const grid = $("#stackGrid");
  grid.replaceChildren(
    ...skillGroups.map((group, index) =>
      el(
        "article",
        { class: "skill-card", "data-reveal": "", style: `--reveal-delay:${(index % 4) * 60}ms` },
        el(
          "div",
          { class: "skill-head" },
          el("span", { class: "skill-num", "aria-hidden": "true" }, String(index + 1).padStart(2, "0")),
          el("h3", {}, group.title)
        ),
        group.description ? el("p", {}, group.description) : null,
        group.items.length
          ? el(
              "ul",
              { class: "tag-row", "aria-label": `${group.title} skills` },
              group.items.map((item) => el("li", { class: "tag" }, item))
            )
          : null
      )
    )
  );
  grid.hidden = skillGroups.length === 0;

  setText("#spokenTitle", section.languagesTitle || "Languages I speak");
  const spokenList = $("#spokenList");
  spokenList.replaceChildren(
    ...languages.map((language) =>
      el(
        "div",
        { class: "spoken-item" },
        el("strong", {}, language.name),
        language.level ? el("span", {}, language.level) : null
      )
    )
  );
  const spokenCard = $(".spoken-card");
  if (spokenCard) spokenCard.hidden = languages.length === 0;

  setText("#alsoTitle", section.alsoTitle || "Also fluent in");
  const alsoList = $("#alsoList");
  alsoList.replaceChildren(...section.also.map((item) => el("li", { class: "tag" }, item)));
  const alsoCard = $(".also-card");
  if (alsoCard) alsoCard.hidden = section.also.length === 0;

  const extras = $("#stackExtras");
  if (extras) extras.hidden = languages.length === 0 && section.also.length === 0;

  $("#skills").hidden = skillGroups.length === 0 && languages.length === 0 && section.also.length === 0;
}

function hydrateFocus(content) {
  const section = content.sections.focus || {};
  const areas = content.focusAreas || [];

  setText("#focusLabel", section.label || "Beyond the core");
  setText("#focusTitle", section.title);
  setText("#focusIntro", section.intro);

  const grid = $("#focusGrid");
  grid.replaceChildren(
    ...areas.map((area, index) =>
      el(
        "article",
        { class: "focus-card", "data-reveal": "", style: `--reveal-delay:${index * 90}ms` },
        el(
          "div",
          { class: "focus-head" },
          el("span", { class: "focus-num", "aria-hidden": "true" }, String(index + 1).padStart(2, "0")),
          el(
            "div",
            {},
            el("h3", {}, area.title),
            area.tagline ? el("p", { class: "focus-tagline" }, area.tagline) : null
          )
        ),
        area.description ? el("p", { class: "focus-desc" }, area.description) : null,
        area.items.length
          ? el(
              "ul",
              { class: "tag-row", "aria-label": `${area.title} skills` },
              area.items.map((item) => el("li", { class: "tag" }, item))
            )
          : null
      )
    )
  );

  const sectionEl = $("#focus");
  if (sectionEl) sectionEl.hidden = areas.length === 0;
}

function hydrateContact(content) {
  const { profile } = content;
  const section = content.sections.contact;

  setText("#contactLabel", section.label || "Contact");
  setText("#contactTitle", section.title);
  setText("#contactIntro", section.intro);

  const contactStatusWrap = $("#contactStatusWrap");
  const contactStatus = $("#contactStatus");
  if (contactStatusWrap && contactStatus) {
    if (profile.availability) {
      contactStatus.textContent = profile.availability;
      contactStatusWrap.hidden = false;
    } else {
      contactStatusWrap.hidden = true;
    }
  }

  const emailLink = $("#contactEmail");
  const phoneLink = $("#contactPhone");
  const locationRow = $("#contactLocation");
  const footerEmail = $("#footerEmail");
  const footerPhone = $("#footerPhone");
  const mobileEmail = $("#mobileEmail");

  if (profile.email) {
    emailLink.href = `mailto:${profile.email}`;
    emailLink.querySelector("span").textContent = profile.email;
    emailLink.hidden = false;
    footerEmail.href = `mailto:${profile.email}`;
    footerEmail.textContent = profile.email;
    footerEmail.hidden = false;
    mobileEmail.href = `mailto:${profile.email}`;
    mobileEmail.textContent = profile.email;
    mobileEmail.hidden = false;
  } else {
    emailLink.hidden = true;
    footerEmail.hidden = true;
    mobileEmail.hidden = true;
  }

  if (profile.phone) {
    const telHref = `tel:${profile.phone.replace(/[^\d+]/g, "")}`;
    phoneLink.href = telHref;
    phoneLink.querySelector("span").textContent = profile.phone;
    phoneLink.hidden = false;
    footerPhone.href = telHref;
    footerPhone.textContent = profile.phone;
    footerPhone.hidden = false;
  } else {
    phoneLink.hidden = true;
    footerPhone.hidden = true;
  }

  if (profile.location) {
    locationRow.querySelector("span").textContent = profile.location;
    locationRow.hidden = false;
  } else {
    locationRow.hidden = true;
  }

  renderSocials($("#contactSocials"), profile.socials);
  renderSocials($("#footerSocials"), profile.socials);
  renderSocials($("#mobileSocials"), profile.socials);
}

function hydrateFooter(content) {
  const { profile, sections } = content;
  const blurb = $("#footerBrandText");
  if (blurb) {
    blurb.textContent =
      profile.role && profile.tagline
        ? `${profile.role} — ${profile.tagline.charAt(0).toLowerCase()}${profile.tagline.slice(1)}`
        : profile.intro || "";
  }
  setText("#footerNote", sections.footer.note || "");
  const year = $("#year");
  if (year) year.textContent = String(new Date().getFullYear());
}

/* Rebuild the JSON-LD from the live content so structured data always
   matches what the admin saved (role, current employer, skills, socials). */
function updateStructuredData(content) {
  const script = $("#structuredData");
  if (!script) return;
  const { profile, experience = [], education = [], skillGroups = [] } = content;
  const site = "https://www.muhammad-talha.com/";
  const personId = `${site}#person`;
  const currentJob = experience.find((job) => job.current) || experience[0];
  const school = education[0];
  const knowsAbout = skillGroups
    .flatMap((group) => group.items || [])
    .filter((item, index, all) => all.indexOf(item) === index)
    .slice(0, 24);

  const person = {
    "@type": "Person",
    "@id": personId,
    name: profile.name,
    jobTitle: profile.role,
    description: profile.intro || profile.tagline,
    url: site,
    image: profile.photo || `${site}og-image.jpg`,
    email: profile.email ? `mailto:${profile.email}` : undefined,
    sameAs: (profile.socials || []).map((social) => social.url).filter(Boolean)
  };
  if (profile.location) person.homeLocation = { "@type": "Place", name: profile.location };
  person.address = {
    "@type": "PostalAddress",
    addressLocality: "Lahore",
    addressRegion: "Punjab",
    addressCountry: "PK"
  };
  person.areaServed = "Worldwide";
  if (currentJob?.company) person.worksFor = { "@type": "Organization", name: currentJob.company };
  if (school?.school) person.alumniOf = { "@type": "CollegeOrUniversity", name: school.school };
  if (knowsAbout.length) person.knowsAbout = knowsAbout;

  const data = {
    "@context": "https://schema.org",
    "@graph": [
      person,
      {
        "@type": "WebSite",
        "@id": `${site}#website`,
        url: site,
        name: `${profile.name} — Portfolio`,
        inLanguage: "en",
        publisher: { "@id": personId }
      },
      {
        "@type": "ProfilePage",
        "@id": `${site}#webpage`,
        url: site,
        name: `${profile.name} — ${profile.role}`,
        isPartOf: { "@id": `${site}#website` },
        mainEntity: { "@id": personId }
      }
    ]
  };
  script.textContent = JSON.stringify(data, null, 2).replace(/</g, "\\u003c");
}

function hydrate(content) {
  hydrateHeader(content);
  hydrateHero(content);
  hydrateWork(content);
  hydrateLab(content);
  hydrateAbout(content);
  hydrateExperience(content);
  hydrateStack(content);
  hydrateFocus(content);
  hydrateContact(content);
  hydrateFooter(content);
  updateStructuredData(content);
}

/* --------------------------------------------------------------------------
   Header, mobile menu, reveal, nav highlighting, back to top
   -------------------------------------------------------------------------- */
function initChrome() {
  const header = $("#siteHeader");
  const backToTop = $("#backToTop");

  const updateScrollUI = () => {
    const top = window.scrollY || document.documentElement.scrollTop || 0;
    if (header) header.classList.toggle("is-scrolled", top > 12);
    if (backToTop) backToTop.classList.toggle("is-visible", top > 760);
  };
  window.addEventListener("scroll", updateScrollUI, { passive: true });
  window.addEventListener("resize", updateScrollUI);
  updateScrollUI();

  backToTop?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: scrollBehavior }));

  /* Mobile menu */
  const menuToggle = $("#menuToggle");
  const mobileMenu = $("#mobileMenu");
  const mobileMenuClose = $("#mobileMenuClose");
  const mobilePanel = $(".mobile-menu-panel");

  const setMenu = (open) => {
    if (!menuToggle || !mobileMenu) return;
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    mobileMenu.classList.toggle("is-open", open);
    mobileMenu.setAttribute("aria-hidden", String(!open));
    document.body.classList.toggle("menu-open", open);
    if (open) {
      window.setTimeout(() => mobileMenuClose?.focus(), 80);
    }
  };

  menuToggle?.addEventListener("click", () => setMenu(!mobileMenu.classList.contains("is-open")));
  mobileMenuClose?.addEventListener("click", () => {
    setMenu(false);
    menuToggle?.focus();
  });

  mobileMenu?.addEventListener("click", (event) => {
    if (event.target === mobileMenu) setMenu(false);
  });

  $$(".mobile-nav a, .mobile-menu-foot a").forEach((link) => {
    link.addEventListener("click", () => setMenu(false));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mobileMenu?.classList.contains("is-open")) {
      setMenu(false);
      menuToggle?.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 900 && mobileMenu?.classList.contains("is-open")) setMenu(false);
  });

  /* Active nav link */
  const navLinks = $$(".desktop-nav a[data-nav]");
  const navTargetFor = { focus: "skills" };
  const sections = ["work", "experience", "skills", "focus", "about", "contact"]
    .map((id) => document.getElementById(id))
    .filter((section) => section && !section.hidden);

  if ("IntersectionObserver" in window && navLinks.length && sections.length) {
    const navObserver = new IntersectionObserver(
      (items) => {
        items.forEach((item) => {
          if (!item.isIntersecting) return;
          const id = navTargetFor[item.target.id] || item.target.id;
          navLinks.forEach((link) => link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`));
        });
      },
      { rootMargin: "-40% 0px -55% 0px", threshold: 0 }
    );
    sections.forEach((section) => navObserver.observe(section));
  }
}

function initReveal() {
  const items = $$("[data-reveal]");
  if (prefersReduced || !("IntersectionObserver" in window)) {
    items.forEach((item) => item.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        obs.unobserve(entry.target);
      });
    },
    { threshold: 0.06, rootMargin: "0px 0px -5% 0px" }
  );
  items.forEach((item) => observer.observe(item));
}

/* --------------------------------------------------------------------------
   Project dialog + read-only deck viewer
   -------------------------------------------------------------------------- */
const dialog = $("#projectDialog");
const video = $("#projectVideo");
const pdfScroller = $("#pdfScroller");
const pdfStatus = $("#pdfStatus");

const viewer = createPdfViewer({
  scroller: pdfScroller,
  pagesEl: $("#pdfPages"),
  statusEl: pdfStatus,
  pageInfoEl: $("#pdfPageInfo")
});

const dialogState = {
  projects: [],
  currentId: null,
  tab: "overview",
  lastFocus: null,
  deckLoadedFor: null
};

function currentProject() {
  return dialogState.projects.find((project) => project.id === dialogState.currentId) || null;
}

function populateProject(project, index) {
  const total = dialogState.projects.length;

  setText("#projectIndex", `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`);
  setText("#projectCategory", project.category || "Project");

  const kicker = $("#projectKicker");
  if (kicker) {
    kicker.textContent = project.kicker || "";
    kicker.hidden = !project.kicker;
    const separator = kicker.previousElementSibling;
    if (separator && separator.classList.contains("sep")) separator.hidden = !project.kicker;
  }

  const title = $("#projectTitle");
  if (title) {
    title.textContent = project.title;
    const subtitle = el("span", { id: "projectSubtitle" }, project.subtitle || "");
    if (!project.subtitle) subtitle.hidden = true;
    title.append(subtitle);
  }

  const tagline = $("#projectTagline");
  tagline.textContent = project.tagline || "";
  tagline.hidden = !project.tagline;

  const description = $("#projectDescription");
  description.textContent = project.description || "";
  description.hidden = !project.description;

  const highlights = $("#projectHighlights");
  highlights.replaceChildren(...project.highlights.map((item) => el("li", {}, item)));
  highlights.hidden = project.highlights.length === 0;
  const highlightsHeading = highlights.previousElementSibling;
  if (highlightsHeading) highlightsHeading.hidden = project.highlights.length === 0;

  const stack = $("#projectStack");
  stack.replaceChildren(...project.stack.map((item) => el("li", { class: "tag" }, item)));
  stack.hidden = project.stack.length === 0;
  const stackHeading = stack.previousElementSibling;
  if (stackHeading) stackHeading.hidden = project.stack.length === 0;

  const facts = $("#projectFacts");
  facts.replaceChildren();
  if (project.video && project.duration) facts.append(el("div", {}, el("dt", {}, "Walkthrough"), el("dd", {}, project.duration)));
  if (project.pdf && project.pdfNote) facts.append(el("div", {}, el("dt", {}, "Deck"), el("dd", {}, project.pdfNote)));
  facts.hidden = facts.children.length === 0;

  const link = $("#projectLink");
  if (project.link) {
    link.href = project.link;
    link.hidden = false;
  } else {
    link.hidden = true;
  }

  const videoWrap = $(".modal-video-wrap");
  if (videoWrap) videoWrap.hidden = !project.video;

  video.pause();
  video.removeAttribute("src");
  video.poster = project.thumbnail || "";
  if (project.video) {
    video.src = project.video;
    video.load();
  }

  const tabDeck = $("#tabDeck");
  if (tabDeck) {
    tabDeck.hidden = !project.pdf;
    tabDeck.textContent = project.pdfLabel || "Feature deck";
  }
  // With no deck there is only one view, so the tab bar adds nothing.
  const tabBar = $(".modal-tabs");
  if (tabBar) tabBar.hidden = !project.pdf;

  const next = dialogState.projects[(index + 1) % total];
  setText("#projectNextTitle", next && total > 1 ? next.title : "");
  const nextBtn = $("#projectNext");
  if (nextBtn) nextBtn.hidden = total <= 1;
}

function setTab(tab, { play = false } = {}) {
  const project = currentProject();
  if (!project) return;

  const nextTab = tab === "deck" && project.pdf ? "deck" : "overview";
  dialogState.tab = nextTab;
  const overview = nextTab === "overview";

  const tabOverviewBtn = $("#tabOverview");
  const tabDeckBtn = $("#tabDeck");

  tabOverviewBtn.classList.toggle("is-active", overview);
  tabDeckBtn.classList.toggle("is-active", !overview);
  tabOverviewBtn.setAttribute("aria-selected", String(overview));
  tabDeckBtn.setAttribute("aria-selected", String(!overview));
  tabOverviewBtn.tabIndex = overview ? 0 : -1;
  tabDeckBtn.tabIndex = overview ? -1 : 0;

  $("#panelOverview").hidden = !overview;
  $("#panelDeck").hidden = overview;

  if (overview) {
    viewer.destroy();
    dialogState.deckLoadedFor = null;
    if (play && project.video && !prefersReduced) {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
    }
    return;
  }

  video.pause();
  const deckTitle = `${project.title} — ${project.pdfLabel || "Feature deck"}${
    project.pdfNote ? ` · ${project.pdfNote}` : ""
  }`;
  setText("#pdfTitle", deckTitle);

  if (dialogState.deckLoadedFor !== project.id) {
    dialogState.deckLoadedFor = project.id;
    viewer.open(project.pdf);
  }
}

function openProject(id, { tab = "overview", play = true } = {}) {
  const index = dialogState.projects.findIndex((project) => project.id === id);
  if (index === -1) return;
  const project = dialogState.projects[index];

  if (!dialog || typeof dialog.showModal !== "function") {
    if (project.pdf) window.open(project.pdf, "_blank", "noopener");
    return;
  }

  const wasOpen = dialog.open;
  if (!wasOpen) dialogState.lastFocus = document.activeElement;

  dialogState.currentId = id;
  populateProject(project, index);

  if (!wasOpen) {
    dialog.showModal();
    document.body.classList.add("modal-open");
  }

  const overviewPanel = $("#panelOverview");
  if (overviewPanel) overviewPanel.scrollTop = 0;

  const wantedTab = tab === "deck" && project.pdf ? "deck" : "overview";
  setTab(wantedTab, { play: wantedTab === "overview" ? play : false });

  window.history.replaceState(null, "", `#project-${project.id}`);
}

function closeProject() {
  if (dialog?.open) dialog.close();
}

function initProjectDialog() {
  if (!dialog) return;

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-project-open]");
    if (!trigger) return;
    event.preventDefault();
    const tab = trigger.dataset.projectTab === "deck" ? "deck" : "overview";
    openProject(trigger.dataset.projectOpen, { tab, play: tab === "overview" });
  });

  $("#projectClose")?.addEventListener("click", closeProject);

  $("#tabOverview")?.addEventListener("click", () => setTab("overview", { play: true }));
  $("#tabDeck")?.addEventListener("click", () => setTab("deck"));

  $(".modal-tabs")?.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const target = dialogState.tab === "overview" ? $("#tabDeck") : $("#tabOverview");
    if (!target || target.hidden) return;
    event.preventDefault();
    setTab(target.id === "tabDeck" ? "deck" : "overview", { play: target.id === "tabOverview" });
    target.focus();
  });

  $("#projectNext")?.addEventListener("click", () => {
    const projects = dialogState.projects;
    const index = projects.findIndex((project) => project.id === dialogState.currentId);
    if (index === -1) return;
    const next = projects[(index + 1) % projects.length];
    const tab = dialogState.tab === "deck" && next.pdf ? "deck" : "overview";
    openProject(next.id, { tab, play: false });
  });

  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) closeProject();
  });

  dialog.addEventListener("close", () => {
    viewer.destroy();
    dialogState.deckLoadedFor = null;
    video.pause();
    video.removeAttribute("src");
    video.removeAttribute("poster");
    video.load();
    document.body.classList.remove("modal-open");
    if (window.location.hash.startsWith("#project-")) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    dialogState.currentId = null;
    const focusTarget = dialogState.lastFocus;
    dialogState.lastFocus = null;
    if (focusTarget && typeof focusTarget.focus === "function") focusTarget.focus({ preventScroll: true });
  });

  /* Read-only deck: zoom controls */
  $("#pdfZoomIn")?.addEventListener("click", () => viewer.zoomIn());
  $("#pdfZoomOut")?.addEventListener("click", () => viewer.zoomOut());
  $("#pdfZoomFit")?.addEventListener("click", () => viewer.fit());

  /* Read-only deck: discourage saving, printing and copying */
  pdfScroller?.addEventListener("contextmenu", (event) => event.preventDefault());
  pdfScroller?.addEventListener("dragstart", (event) => event.preventDefault());
  pdfScroller?.addEventListener("copy", (event) => event.preventDefault());

  let hintTimer = null;
  const showReadOnlyHint = () => {
    if (!pdfStatus) return;
    pdfStatus.textContent = "Viewing only — downloading, saving and printing are disabled.";
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      if (pdfStatus.textContent.startsWith("Viewing only")) pdfStatus.textContent = "";
    }, 2600);
  };

  document.addEventListener("keydown", (event) => {
    if (!dialog.open || dialogState.tab !== "deck") return;
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && ["s", "p"].includes(event.key.toLowerCase())) {
      event.preventDefault();
      showReadOnlyHint();
    }
  });

  /* Deep links typed or pasted into the same tab */
  window.addEventListener("hashchange", () => {
    const match = window.location.hash.match(/^#project-(.+)$/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (dialogState.projects.some((project) => project.id === id) && dialogState.currentId !== id) {
        openProject(id, { tab: "overview", play: false });
      }
    } else if (dialog.open) {
      closeProject();
    }
  });
}

function openDeepLinkedProject() {
  const match = window.location.hash.match(/^#project-(.+)$/);
  if (!match) return;
  const id = decodeURIComponent(match[1]);
  if (!dialogState.projects.some((project) => project.id === id)) return;
  window.setTimeout(() => openProject(id, { tab: "overview", play: false }), 240);
}

/* --------------------------------------------------------------------------
   Contact form (Formspree AJAX with native fallback)
   -------------------------------------------------------------------------- */
function initContactForm(content) {
  const form = $("#contactForm");
  if (!form) return;

  const formStatus = $("#formStatus");
  const submitBtn = $("#submitBtn");
  const submitLabel = $(".btn-label", submitBtn);

  if (formStatus && content.profile.email) {
    formStatus.replaceChildren(
      "Or email me directly at ",
      el("a", { href: `mailto:${content.profile.email}` }, content.profile.email),
      "."
    );
  }

  const defaultNote = formStatus ? formStatus.innerHTML : "";
  const originalLabel = submitLabel ? submitLabel.textContent : "Send message";
  let resetTimer = null;

  const setStatus = (html, type = "") => {
    if (!formStatus) return;
    formStatus.innerHTML = html;
    formStatus.className = `form-note${type ? ` is-${type}` : ""}`;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const data = new FormData(form);
    if (data.get("_gotcha")) return;

    if (resetTimer) window.clearTimeout(resetTimer);
    if (submitBtn) submitBtn.disabled = true;
    if (submitLabel) submitLabel.textContent = "Sending…";
    setStatus("Sending your message…");

    try {
      const response = await fetch(form.action, {
        method: "POST",
        body: data,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error("Form submission failed");

      form.reset();
      setStatus("Thanks — your message is in. I'll get back to you soon.", "success");
      if (submitLabel) submitLabel.textContent = "Message sent";
      resetTimer = window.setTimeout(() => {
        if (submitLabel) submitLabel.textContent = originalLabel;
        if (submitBtn) submitBtn.disabled = false;
        setStatus(defaultNote);
      }, 4500);
    } catch {
      const email = content.profile.email || "tssbetalha@gmail.com";
      setStatus(
        `Something went wrong. Please email me at <a href="mailto:${email}">${email}</a>.`,
        "error"
      );
      if (submitLabel) submitLabel.textContent = originalLabel;
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */
async function boot() {
  const content = await loadContent();

  dialogState.projects = content.projects || [];
  hydrate(content);
  initChrome();
  initReveal();
  initProjectDialog();
  initContactForm(content);
  openDeepLinkedProject();
}

boot();
