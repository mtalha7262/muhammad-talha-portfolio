/* ==========================================================================
   Muhammad Talha Sheraz — Portfolio interactions
   ========================================================================== */

(() => {
  "use strict";

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollBehavior = prefersReduced ? "auto" : "smooth";

  /* ------------------------------------------------------------------------
     Year
     ------------------------------------------------------------------------ */
  const yearEl = $("#year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ------------------------------------------------------------------------
     Header state, scroll progress, back-to-top
     ------------------------------------------------------------------------ */
  const header = $("#siteHeader");
  const progressBar = $("#scrollProgress");
  const backToTop = $("#backToTop");

  const updateScrollUI = () => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;

    if (header) header.classList.toggle("is-scrolled", scrollTop > 24);
    if (progressBar) {
      progressBar.style.width = scrollable > 0 ? `${Math.min(100, (scrollTop / scrollable) * 100)}%` : "0%";
    }
    if (backToTop) backToTop.classList.toggle("is-visible", scrollTop > 720);
  };

  window.addEventListener("scroll", updateScrollUI, { passive: true });
  window.addEventListener("resize", updateScrollUI);
  updateScrollUI();

  backToTop?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: scrollBehavior });
  });

  /* ------------------------------------------------------------------------
     Mobile menu
     ------------------------------------------------------------------------ */
  const menuToggle = $("#menuToggle");
  const mobileMenu = $("#mobileMenu");

  const setMenu = (open) => {
    if (!menuToggle || !mobileMenu) return;
    menuToggle.classList.toggle("is-open", open);
    mobileMenu.classList.toggle("is-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    mobileMenu.setAttribute("aria-hidden", String(!open));
    document.body.classList.toggle("menu-open", open);
  };

  menuToggle?.addEventListener("click", () => {
    setMenu(!mobileMenu.classList.contains("is-open"));
  });

  $$(".mobile-nav a").forEach((link) => {
    link.addEventListener("click", (event) => {
      const hash = link.getAttribute("href");
      if (!hash || !hash.startsWith("#")) {
        setMenu(false);
        return;
      }
      event.preventDefault();
      setMenu(false);
      const target = document.getElementById(hash.slice(1));
      window.setTimeout(() => {
        if (target) target.scrollIntoView({ behavior: scrollBehavior, block: "start" });
        else window.scrollTo({ top: 0, behavior: scrollBehavior });
      }, 60);
    });
  });

  $$(".mobile-menu-footer a").forEach((link) => {
    link.addEventListener("click", () => setMenu(false));
  });

  mobileMenu?.addEventListener("click", (event) => {
    if (event.target === mobileMenu) setMenu(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mobileMenu?.classList.contains("is-open")) {
      setMenu(false);
      menuToggle?.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 980 && mobileMenu?.classList.contains("is-open")) setMenu(false);
  });

  /* ------------------------------------------------------------------------
     Active nav link
     ------------------------------------------------------------------------ */
  const navLinks = $$(".desktop-nav a[data-nav]");
  const trackedSections = ["work", "about", "experience", "stack", "contact"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if ("IntersectionObserver" in window && navLinks.length && trackedSections.length) {
    const navObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = entry.target.id;
          navLinks.forEach((link) => {
            link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`);
          });
        });
      },
      { rootMargin: "-42% 0px -52% 0px", threshold: 0 }
    );
    trackedSections.forEach((section) => navObserver.observe(section));
  }

  /* ------------------------------------------------------------------------
     Reveal on scroll
     ------------------------------------------------------------------------ */
  const revealEls = $$(".reveal");

  if (prefersReduced || !("IntersectionObserver" in window)) {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  } else {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );
    revealEls.forEach((el) => revealObserver.observe(el));
  }

  /* ------------------------------------------------------------------------
     Animated counters
     ------------------------------------------------------------------------ */
  const counters = $$("[data-count]");

  const runCounter = (el) => {
    const target = Number.parseFloat(el.dataset.count || "0");
    const suffix = el.dataset.suffix || "";
    const prefix = el.dataset.prefix || "";
    const duration = 1300;
    const startTime = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = Math.round(target * eased);
      el.textContent = `${prefix}${value}${suffix}`;
      if (progress < 1) window.requestAnimationFrame(tick);
    };

    window.requestAnimationFrame(tick);
  };

  if (!prefersReduced && counters.length) {
    if ("IntersectionObserver" in window) {
      const counterObserver = new IntersectionObserver(
        (entries, observer) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            runCounter(entry.target);
            observer.unobserve(entry.target);
          });
        },
        { threshold: 0.55 }
      );
      counters.forEach((counter) => counterObserver.observe(counter));
    } else {
      counters.forEach(runCounter);
    }
  }

  /* ------------------------------------------------------------------------
     Project card pointer spotlight
     ------------------------------------------------------------------------ */
  $$(".project").forEach((card) => {
    card.addEventListener("pointermove", (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    });
  });

  /* ------------------------------------------------------------------------
     Project case studies + dialog
     ------------------------------------------------------------------------ */
  const projects = {
    nexus: {
      id: "nexus",
      index: "01",
      total: "03",
      accent: "#8b7cff",
      accent2: "#c3b9ff",
      accentSoft: "rgba(139, 124, 255, 0.2)",
      category: "AI App Builder · Software Product Generation System",
      kicker: "Epazz Inc. · 2025 — Present",
      title: "Nexus",
      subtitle: "AI App Builder",
      tagline: "From one prompt to a production-ready app.",
      description:
        "A multi-agent software product generation system that turns natural-language requirements or a document into a complete, secure, deployable application — with dedicated agents that plan, build, review, and refine the code.",
      highlights: [
        "Four working modes — Agent builds, Plan designs, Edit modifies, and Ask answers questions.",
        "Model routing and adjustable reasoning effort keep every build fast and cost-efficient.",
        "Generated apps ship with branded auth, role-based admin tools, live floor maps, and desk booking.",
        "A 24-point automated security review checks injection, authentication, secrets, headers, and dependencies before release.",
      ],
      stack: [
        "Multi-agent orchestration",
        "Agent harness",
        "LLM routing",
        "Code generation",
        "Security review",
        "AWS",
      ],
      video: "assets/p1/Portfolio_Showcase_Video.mp4",
      poster: "assets/p1/5de9bc66-073a-40af-b10d-0374794c19f1.png",
      duration: "3:28 walkthrough",
      pdf: "assets/p1/Portfolio_Showcase.pdf",
      pdfLabel: "Open feature deck",
      pdfDownloadLabel: "Download PDF (25 pages)",
      next: "sales",
    },
    sales: {
      id: "sales",
      index: "02",
      total: "03",
      accent: "#2fe0a2",
      accent2: "#7af5c8",
      accentSoft: "rgba(47, 224, 162, 0.18)",
      category: "Voice AI · Sales Automation",
      kicker: "Epazz Inc. · 2025 — Present",
      title: "SalesAgent",
      subtitle: "AI Sales Agent Platform",
      tagline: "Calls leads. Books demos. Closes the loop.",
      description:
        "An autonomous AI sales platform that lets non-technical teams create voice agents for outbound campaigns — handling lead engagement, qualification, follow-ups, objection handling, and demo booking end to end.",
      highlights: [
        "Create agents with AWS Nova Sonic, premade voices, voice cloning, and editable system prompts.",
        "Run outbound campaigns with bulk contacts, concurrency controls, and live call outcomes.",
        "Ground every conversation in a managed knowledge base and transfer hot calls to humans in priority order.",
        "Track calls, transcripts, recordings, demos, sales, token usage, and cost from one dashboard.",
      ],
      stack: [
        "Voice AI",
        "AWS Nova Sonic",
        "RAG",
        "Twilio",
        "Outlook / Teams",
        "Role-based access",
      ],
      video: "assets/p2/SalesAgent_Portfolio_Walkthrough.mp4",
      poster: "assets/p2/SalesAgent_Portfolio_Thumbnail.png",
      duration: "2:28 walkthrough",
      pdf: "assets/p2/SalesAgent_Screens_and_Features.pdf",
      pdfLabel: "Open feature guide",
      pdfDownloadLabel: "Download PDF (27 screens)",
      next: "enviz",
    },
    enviz: {
      id: "enviz",
      index: "03",
      total: "03",
      accent: "#4cd8e8",
      accent2: "#9be9f2",
      accentSoft: "rgba(76, 216, 232, 0.18)",
      category: "Energy Analytics · Forecasting",
      kicker: "enfo.ai · LUMS Energy Institute · 2024 — 2025",
      title: "enViz",
      subtitle: "Real-Time Energy Intelligence",
      tagline: "Every kilowatt, in real time.",
      description:
        "A real-time energy monitoring and analytics platform that turns meter data into live visibility, accurate billing forecasts, machine-health alerts, and solar sizing recommendations for multi-site operations.",
      highlights: [
        "Live machine-level power, current, voltage, power factor, and frequency with colour-coded health flags.",
        "Historical analysis across minute-to-year resolutions with tariff, load-hierarchy, and Sankey breakdowns.",
        "Bill forecasting, daily analysis, and machine-health monitoring against rated capacity.",
        "Fleet view for multi-site comparison, plus solar and battery sizing from measured load and emissions tracking.",
      ],
      stack: [
        "Time-series ML",
        "Energy analytics",
        "Forecasting",
        "R / Python",
        "Shiny",
        "Solar sizing",
      ],
      video: "assets/p3/enViz_Portfolio_Walkthrough.mp4",
      poster: "assets/p3/enViz_Portfolio_Thumbnail.jpg",
      duration: "4:02 walkthrough",
      pdf: "assets/p3/enViz_Feature_Guide.pdf",
      pdfLabel: "Open platform guide",
      pdfDownloadLabel: "Download PDF (17 features)",
      next: "nexus",
    },
  };

  const dialog = $("#projectDialog");
  const dialogScroll = $("#dialogScroll");
  const dialogVideo = $("#dialogVideo");
  const dialogIndex = $("#dialogIndex");
  const dialogCategory = $("#dialogCategory");
  const dialogKicker = $("#dialogKicker");
  const dialogTitle = $("#dialogTitle");
  const dialogTagline = $("#dialogTagline");
  const dialogDesc = $("#dialogDesc");
  const dialogHighlights = $("#dialogHighlights");
  const dialogStack = $("#dialogStack");
  const dialogPdf = $("#dialogPdf");
  const dialogPdfLabel = $("#dialogPdfLabel");
  const dialogPdfDownload = $("#dialogPdfDownload");
  const dialogPdfDownloadLabel = $("#dialogPdfDownloadLabel");
  const dialogDuration = $("#dialogDuration");
  const dialogVideoLink = $("#dialogVideoLink");
  const dialogNext = $("#dialogNext");
  const dialogNextTitle = $("#dialogNextTitle");
  const dialogClose = $("#dialogClose");

  let currentProjectId = null;
  let lastFocusedElement = null;

  const setText = (el, text) => {
    if (el) el.textContent = text;
  };

  const populateDialog = (project) => {
    if (!dialog) return;

    dialog.style.setProperty("--accent", project.accent);
    dialog.style.setProperty("--accent-2", project.accent2);
    dialog.style.setProperty("--accent-soft", project.accentSoft);

    setText(dialogIndex, `${project.index} / ${project.total}`);
    setText(dialogCategory, project.category);
    setText(dialogKicker, project.kicker);
    if (dialogTitle) {
      dialogTitle.textContent = "";
      dialogTitle.append(document.createTextNode(project.title));
      const subtitle = document.createElement("span");
      subtitle.textContent = project.subtitle;
      dialogTitle.append(subtitle);
    }
    setText(dialogTagline, project.tagline);
    setText(dialogDesc, project.description);
    setText(dialogDuration, project.duration);

    if (dialogHighlights) {
      dialogHighlights.textContent = "";
      project.highlights.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        dialogHighlights.append(li);
      });
    }

    if (dialogStack) {
      dialogStack.textContent = "";
      project.stack.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        dialogStack.append(li);
      });
    }

    if (dialogPdf) dialogPdf.href = project.pdf;
    setText(dialogPdfLabel, project.pdfLabel);
    if (dialogPdfDownload) dialogPdfDownload.href = project.pdf;
    setText(dialogPdfDownloadLabel, project.pdfDownloadLabel);
    if (dialogVideoLink) dialogVideoLink.href = project.video;

    const next = projects[project.next];
    if (next) setText(dialogNextTitle, `${next.title} — ${next.subtitle}`);

    if (dialogVideo) {
      dialogVideo.pause();
      dialogVideo.poster = project.poster;
      dialogVideo.src = project.video;
      dialogVideo.load();
    }
  };

  const openProject = (id, { play = true } = {}) => {
    const project = projects[id];
    if (!project || !dialog) return;

    if (typeof dialog.showModal !== "function") {
      window.open(project.pdf, "_blank", "noopener");
      return;
    }

    const wasOpen = dialog.open;
    if (!wasOpen) lastFocusedElement = document.activeElement;

    currentProjectId = id;
    populateDialog(project);

    if (!wasOpen) {
      dialog.showModal();
      document.body.classList.add("dialog-open");
    }

    if (dialogScroll) dialogScroll.scrollTop = 0;
    window.history.replaceState(null, "", `#project-${id}`);

    if (play && !prefersReduced && dialogVideo) {
      const attempt = dialogVideo.play();
      if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
    }
  };

  const closeProject = () => {
    if (dialog?.open) dialog.close();
  };

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-project-open]");
    if (!trigger) return;
    event.preventDefault();
    openProject(trigger.dataset.projectOpen);
  });

  dialogClose?.addEventListener("click", closeProject);

  dialogNext?.addEventListener("click", () => {
    if (!currentProjectId) return;
    const next = projects[currentProjectId]?.next;
    if (next) openProject(next);
  });

  dialog?.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) closeProject();
  });

  dialog?.addEventListener("close", () => {
    if (dialogVideo) {
      dialogVideo.pause();
      dialogVideo.removeAttribute("src");
      dialogVideo.removeAttribute("poster");
      dialogVideo.load();
    }
    document.body.classList.remove("dialog-open");
    if (window.location.hash.startsWith("#project-")) {
      window.history.replaceState(null, "", "#work");
    }
    currentProjectId = null;
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus({ preventScroll: true });
    }
    lastFocusedElement = null;
  });

  const hashProject = window.location.hash.match(/^#project-(nexus|sales|enviz)$/);
  if (hashProject) {
    window.setTimeout(() => openProject(hashProject[1], { play: false }), 220);
  }

  /* ------------------------------------------------------------------------
     Contact form (Formspree AJAX with native fallback)
     ------------------------------------------------------------------------ */
  const contactForm = $("#contactForm");
  if (contactForm) {
    const formStatus = $("#formStatus");
    const submitBtn = $("#submitBtn");
    const submitLabel = $(".btn-label", submitBtn);
    const originalLabel = submitLabel ? submitLabel.textContent : "Send message";
    const defaultNote = formStatus ? formStatus.innerHTML : "";
    let resetTimer = null;

    const setStatus = (html, type = "") => {
      if (!formStatus) return;
      formStatus.innerHTML = html;
      formStatus.className = `form-note${type ? ` is-${type}` : ""}`;
    };

    contactForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!contactForm.reportValidity()) return;

      const data = new FormData(contactForm);
      if (data.get("_gotcha")) return;

      if (resetTimer) window.clearTimeout(resetTimer);
      if (submitBtn) submitBtn.disabled = true;
      if (submitLabel) submitLabel.textContent = "Sending…";
      setStatus("Sending your message…");

      try {
        const response = await fetch(contactForm.action, {
          method: "POST",
          body: data,
          headers: { Accept: "application/json" },
        });

        if (!response.ok) throw new Error("Form submission failed");

        contactForm.reset();
        setStatus("Thanks — your message is in. I’ll get back to you soon.", "success");
        if (submitLabel) submitLabel.textContent = "Message sent";
        resetTimer = window.setTimeout(() => {
          if (submitLabel) submitLabel.textContent = originalLabel;
          if (submitBtn) submitBtn.disabled = false;
          setStatus(defaultNote);
        }, 4500);
      } catch (error) {
        setStatus(
          'Something went wrong. Please email me at <a href="mailto:tssbetalha@gmail.com">tssbetalha@gmail.com</a>.',
          "error"
        );
        if (submitLabel) submitLabel.textContent = originalLabel;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
})();
