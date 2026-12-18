/* ==========================================================================
   Read-only PDF viewer built on PDF.js.
   Pages are painted onto canvases (no text layer, no annotations, no download
   or print controls). Canvases are recycled as you scroll to keep memory low.
   ========================================================================== */

const ZOOM_STEPS = [0.7, 0.85, 1, 1.15, 1.35, 1.6, 1.9, 2.3];
const FIT_INDEX = ZOOM_STEPS.indexOf(1);
const MAX_DPR = 2;
const MAX_RENDER_SCALE = 3.2;
const NEAR_MARGIN = 700;

export function createPdfViewer({ scroller, pagesEl, statusEl, pageInfoEl }) {
  let pdfjsLib = null;
  let doc = null;
  let entries = [];
  let observer = null;
  let loadToken = 0;
  let zoomIndex = FIT_INDEX;
  let active = false;
  let resizeTimer = null;
  let scrollFrame = null;
  const renderTasks = new Set();

  /* ---------------------------------------------------------------- helpers */
  const setStatus = (text) => {
    if (statusEl) statusEl.textContent = text || "";
  };

  const setPageInfo = (text) => {
    if (pageInfoEl) pageInfoEl.textContent = text;
  };

  async function getPdfjs() {
    if (!pdfjsLib) {
      const module = await import("./vendor/pdfjs/pdf.min.mjs");
      module.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
      pdfjsLib = module;
    }
    return pdfjsLib;
  }

  function fitWidth() {
    const styles = window.getComputedStyle(scroller);
    const padding = (Number.parseFloat(styles.paddingLeft) || 0) + (Number.parseFloat(styles.paddingRight) || 0);
    return Math.max(220, scroller.clientWidth - padding);
  }

  function applyZoom() {
    const width = Math.round(fitWidth() * ZOOM_STEPS[zoomIndex]);
    pagesEl.style.setProperty("--pdf-width", `${width}px`);
  }

  function releaseEntry(entry) {
    if (!entry) return;
    if (entry.task) {
      try {
        entry.task.cancel();
      } catch {
        /* already finished */
      }
      entry.task = null;
    }
    if (entry.canvas.width || entry.canvas.height) {
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    }
    entry.rendered = false;
    entry.el.classList.remove("is-rendered");
  }

  function currentPageIndex() {
    if (!entries.length) return 0;
    const scrollerRect = scroller.getBoundingClientRect();
    const probe = scrollerRect.top + scrollerRect.height * 0.35;
    let current = 0;
    for (let i = 0; i < entries.length; i += 1) {
      const rect = entries[i].el.getBoundingClientRect();
      if (rect.top <= probe) current = i;
      else break;
    }
    return current;
  }

  function updatePageInfo() {
    if (!entries.length) {
      setPageInfo("– / –");
      return;
    }
    setPageInfo(`${currentPageIndex() + 1} / ${entries.length}`);
  }

  /* ---------------------------------------------------------------- render */
  async function renderEntry(index) {
    const entry = entries[index];
    if (!entry || !doc || !active || entry.rendered || entry.rendering || entry.error) return;

    entry.rendering = true;
    const token = loadToken;

    try {
      if (!entry.page) entry.page = await doc.getPage(index + 1);
      if (token !== loadToken || !active) return;

      const page = entry.page;
      const base = page.getViewport({ scale: 1 });
      const cssWidth = entry.el.clientWidth || fitWidth();
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const scale = Math.min((cssWidth / base.width) * dpr, MAX_RENDER_SCALE);
      const viewport = page.getViewport({ scale });

      const canvas = entry.canvas;
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas is not available in this browser.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);

      const task = page.render({ canvasContext: context, viewport });
      entry.task = task;
      renderTasks.add(task);
      await task.promise;
      renderTasks.delete(task);
      entry.task = null;

      if (token !== loadToken || !active) return;
      entry.rendered = true;
      entry.el.classList.add("is-rendered");
    } catch (error) {
      if (error?.name !== "RenderingCancelledException" && error?.name !== "AbortException") {
        entry.error = true;
        entry.el.classList.add("is-error");
      }
    } finally {
      entry.rendering = false;
    }
  }

  function renderNearby() {
    if (!active || !entries.length) return;
    const scrollerRect = scroller.getBoundingClientRect();
    entries.forEach((entry, index) => {
      const rect = entry.el.getBoundingClientRect();
      const near = rect.bottom >= scrollerRect.top - NEAR_MARGIN && rect.top <= scrollerRect.bottom + NEAR_MARGIN;
      if (near) renderEntry(index);
      else if (entry.rendered) releaseEntry(entry);
    });
  }

  function observeEntries() {
    if (observer) observer.disconnect();
    if (!("IntersectionObserver" in window)) {
      entries.forEach((_, index) => renderEntry(index));
      return;
    }

    observer = new IntersectionObserver(
      (items) => {
        items.forEach((item) => {
          const index = Number(item.target.dataset.index);
          const entry = entries[index];
          if (!entry) return;
          if (item.isIntersecting) renderEntry(index);
          else if (entry.rendered) releaseEntry(entry);
        });
      },
      { root: scroller, rootMargin: `${NEAR_MARGIN}px 0px`, threshold: 0 }
    );

    entries.forEach((entry) => observer.observe(entry.el));
  }

  /* ------------------------------------------------------------------ zoom */
  function setZoomIndex(next) {
    if (!entries.length) return;
    const clamped = Math.min(ZOOM_STEPS.length - 1, Math.max(0, next));
    if (clamped === zoomIndex) return;

    const anchor = currentPageIndex();
    zoomIndex = clamped;
    applyZoom();
    entries.forEach(releaseEntry);

    window.requestAnimationFrame(() => {
      const target = entries[anchor];
      if (target) scroller.scrollTop = Math.max(0, target.el.offsetTop - 12);
      renderNearby();
      updatePageInfo();
    });
  }

  function zoomIn() {
    setZoomIndex(zoomIndex + 1);
  }

  function zoomOut() {
    setZoomIndex(zoomIndex - 1);
  }

  function fit() {
    if (zoomIndex === FIT_INDEX) {
      applyZoom();
      entries.forEach(releaseEntry);
      window.requestAnimationFrame(() => {
        renderNearby();
        updatePageInfo();
      });
      return;
    }
    setZoomIndex(FIT_INDEX);
  }

  /* ------------------------------------------------------------- lifecycle */
  function reset() {
    loadToken += 1;
    active = false;

    if (observer) {
      observer.disconnect();
      observer = null;
    }
    renderTasks.forEach((task) => {
      try {
        task.cancel();
      } catch {
        /* already finished */
      }
    });
    renderTasks.clear();

    entries.forEach((entry) => {
      entry.rendered = false;
      if (entry.canvas) {
        entry.canvas.width = 0;
        entry.canvas.height = 0;
      }
    });
    entries = [];

    if (doc) {
      const oldDoc = doc;
      doc = null;
      try {
        const result = oldDoc.destroy();
        if (result && typeof result.catch === "function") result.catch(() => {});
      } catch {
        /* ignore */
      }
    }

    pagesEl.replaceChildren();
    setStatus("");
    setPageInfo("– / –");
  }

  async function open(url) {
    reset();
    active = true;
    const token = ++loadToken;
    zoomIndex = FIT_INDEX;
    setStatus("Loading deck…");

    try {
      const pdfjs = await getPdfjs();
      if (token !== loadToken) return;

      const response = await fetch(url, { credentials: "same-origin" });
      if (!response.ok) throw new Error(`The deck could not be loaded (HTTP ${response.status}).`);
      const buffer = await response.arrayBuffer();
      if (token !== loadToken) return;

      setStatus("Preparing pages…");
      const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(buffer),
        isEvalSupported: false,
        disableAutoFetch: true,
        disableStream: true
      });
      const loadedDoc = await loadingTask.promise;
      if (token !== loadToken) {
        loadedDoc.destroy().catch(() => {});
        return;
      }
      doc = loadedDoc;

      const total = doc.numPages;
      const pagePromises = [];
      for (let i = 1; i <= total; i += 1) pagePromises.push(doc.getPage(i));
      const pages = await Promise.all(pagePromises);
      if (token !== loadToken) return;

      entries = pages.map((page, index) => {
        const viewport = page.getViewport({ scale: 1 });
        const pageEl = document.createElement("div");
        pageEl.className = "pdf-page";
        pageEl.dataset.index = String(index);
        pageEl.style.aspectRatio = `${viewport.width} / ${viewport.height}`;

        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        pageEl.append(canvas);
        pagesEl.append(pageEl);

        return { el: pageEl, canvas, page, rendered: false, rendering: false, error: false, task: null };
      });

      applyZoom();
      observeEntries();
      setStatus("");
      scroller.scrollTop = 0;
      window.requestAnimationFrame(() => {
        updatePageInfo();
        renderNearby();
      });
    } catch (error) {
      if (token !== loadToken) return;
      console.error("[pdf-viewer]", error);
      setStatus("");
      setPageInfo("– / –");
      const message = document.createElement("p");
      message.className = "pdf-error";
      message.textContent = "This deck couldn’t be displayed right now. Please try again in a moment.";
      pagesEl.replaceChildren(message);
    }
  }

  function destroy() {
    reset();
  }

  /* --------------------------------------------------------------- listeners */
  const onScroll = () => {
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = null;
      updatePageInfo();
    });
  };

  const onResize = () => {
    if (!active) return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!active || !entries.length) return;
      const anchor = currentPageIndex();
      applyZoom();
      entries.forEach(releaseEntry);
      window.requestAnimationFrame(() => {
        const target = entries[anchor];
        if (target) scroller.scrollTop = Math.max(0, target.el.offsetTop - 12);
        renderNearby();
        updatePageInfo();
      });
    }, 160);
  };

  scroller.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);

  return {
    open,
    destroy,
    zoomIn,
    zoomOut,
    fit,
    isActive: () => active && Boolean(doc)
  };
}
