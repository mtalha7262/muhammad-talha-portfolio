/* ==========================================================================
   Sub-pages (services, case studies, about, contact): shared chrome.
   Header state, mobile menu, back to top, year, and the contact form.
   The homepage uses js/app.js instead, which also hydrates Blob content.
   ========================================================================== */

(function () {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  /* Footer year ------------------------------------------------------------ */
  const year = $("#year");
  if (year) year.textContent = String(new Date().getFullYear());

  /* Header border + back-to-top visibility --------------------------------- */
  const header = $("#siteHeader");
  const backToTop = $("#backToTop");
  const updateScrollUI = () => {
    const top = window.scrollY || document.documentElement.scrollTop || 0;
    if (header) header.classList.toggle("is-scrolled", top > 12);
    if (backToTop) backToTop.classList.toggle("is-visible", top > 760);
  };
  updateScrollUI();
  window.addEventListener("scroll", updateScrollUI, { passive: true });
  backToTop?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* Mobile menu ------------------------------------------------------------ */
  const menuToggle = $("#menuToggle");
  const mobileMenu = $("#mobileMenu");
  const menuClose = $("#mobileMenuClose");

  const setMenu = (open) => {
    if (!menuToggle || !mobileMenu) return;
    mobileMenu.classList.toggle("is-open", open);
    mobileMenu.setAttribute("aria-hidden", String(!open));
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.body.classList.toggle("menu-open", open);
    if (open) menuClose?.focus();
    else menuToggle?.focus();
  };

  menuToggle?.addEventListener("click", () => {
    setMenu(!mobileMenu.classList.contains("is-open"));
  });
  menuClose?.addEventListener("click", () => setMenu(false));
  mobileMenu?.addEventListener("click", (event) => {
    if (event.target === mobileMenu) setMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mobileMenu?.classList.contains("is-open")) setMenu(false);
  });
  $$(".mobile-nav a, .mobile-menu-foot a").forEach((link) => {
    link.addEventListener("click", () => setMenu(false));
  });

  /* Contact form (Formspree endpoint defined on the form's action) ---------- */
  const form = $("#contactForm");
  if (form) {
    const formStatus = $("#formStatus");
    const submitBtn = $("#submitBtn");
    const submitLabel = $(".btn-label", submitBtn || document);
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
