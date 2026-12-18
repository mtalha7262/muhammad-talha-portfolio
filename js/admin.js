/* ==========================================================================
   Admin dashboard — login, section editors, modal forms, image uploads and
   saving. Everything is plain DOM; no framework, no build step.
   ========================================================================== */

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

/* --------------------------------------------------------------------------
   DOM helpers
   -------------------------------------------------------------------------- */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in el && key !== "list" && typeof value !== "string") {
      el[key] = value;
    } else {
      el.setAttribute(key, value === true ? "" : value);
    }
  }
  appendChildren(el, children);
  return el;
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

let idCounter = 0;
const nextId = () => `ctl-${++idCounter}`;

/* --------------------------------------------------------------------------
   Path helpers (a.b[0].c)
   -------------------------------------------------------------------------- */
function toParts(path) {
  return String(path).replace(/\[(\d+)\]/g, ".$1").split(".");
}

function getPath(obj, path) {
  let current = obj;
  for (const part of toParts(path)) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

function setPath(obj, path, value) {
  const parts = toParts(path);
  let current = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (current[key] === null || current[key] === undefined || typeof current[key] !== "object") {
      current[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    }
    current = current[key];
  }
  current[parts[parts.length - 1]] = value;
}

/* --------------------------------------------------------------------------
   State + element references
   -------------------------------------------------------------------------- */
const state = {
  content: null,
  savedSnapshot: "",
  section: "profile",
  session: null,
  saving: false
};

const loginView = $("#loginView");
const loginForm = $("#loginForm");
const loginPassword = $("#loginPassword");
const loginError = $("#loginError");
const loginErrorText = $("#loginErrorText");
const loginSubmit = $("#loginSubmit");
const loginHelp = $("#loginHelp");
const togglePassword = $("#togglePassword");

const appView = $("#appView");
const editor = $("#editor");
const sideNav = $("#sideNav");
const menuToggle = $("#menuToggle");
const saveBtn = $("#saveBtn");
const saveState = $("#saveState");
const logoutBtn = $("#logoutBtn");
const storageBadge = $("#storageBadge");
const toastEl = $("#toast");

const modal = {
  dialog: $("#editDialog"),
  form: $("#editForm"),
  body: $("#editDialogBody"),
  eyebrow: $("#editDialogEyebrow"),
  title: $("#editDialogTitle"),
  save: $("#editDialogSave"),
  draft: null,
  onSave: null
};

const confirmEl = $("#confirmDialog");

/* --------------------------------------------------------------------------
   Toast
   -------------------------------------------------------------------------- */
let toastTimer = null;
function toast(message, type = "info") {
  toastEl.textContent = message;
  toastEl.dataset.type = type;
  toastEl.classList.add("is-visible");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("is-visible"), type === "error" ? 4200 : 2800);
}

/* --------------------------------------------------------------------------
   Control builders
   -------------------------------------------------------------------------- */
function textCtl(root, path, { placeholder = "", type = "text", autocomplete, maxlength } = {}) {
  const input = h("input", { type, id: nextId(), placeholder, autocomplete, maxlength });
  input.dataset.bind = path;
  input.value = getPath(root, path) ?? "";
  return input;
}

function textareaCtl(root, path, { placeholder = "", rows, short = false } = {}) {
  const ta = h("textarea", { id: nextId(), placeholder, rows, class: short ? "is-short" : "" });
  ta.dataset.bind = path;
  ta.value = getPath(root, path) ?? "";
  return ta;
}

function linesCtl(root, path, { mode = "newline", placeholder = "", rows = 5 } = {}) {
  const ta = h("textarea", { id: nextId(), placeholder, rows });
  ta.dataset.lines = path;
  ta.dataset.mode = mode;
  const value = getPath(root, path);
  ta.value = Array.isArray(value) ? value.join(mode === "comma" ? ", " : "\n") : "";
  return ta;
}

function checkboxCtl(root, path, labelText) {
  const input = h("input", { type: "checkbox", id: nextId() });
  input.dataset.bind = path;
  input.dataset.type = "checkbox";
  input.checked = Boolean(getPath(root, path));
  return h("label", { class: "checkbox-row", for: input.id }, input, labelText);
}

function field(labelText, control, hint) {
  const wrap = h("div", { class: "field" });
  const hintEl = hint ? h("span", { class: "field-hint" }, hint) : null;
  if (control.id) {
    wrap.append(h("label", { for: control.id }, labelText, hintEl));
  } else {
    wrap.append(h("span", { class: "field-label" }, labelText, hintEl));
  }
  wrap.append(control);
  return wrap;
}

function imageField(root, path, { wide = false } = {}) {
  const preview = h("div", { class: `image-preview${wide ? " is-wide" : ""}` });

  const setPreview = (src) => {
    preview.replaceChildren();
    if (src) {
      const img = new Image();
      img.alt = "";
      img.src = src;
      img.addEventListener("error", () => preview.replaceChildren(icon("image")));
      preview.append(img);
    } else {
      preview.append(icon("image"));
    }
  };
  setPreview(getPath(root, path) || "");

  const urlInput = textCtl(root, path, { placeholder: "https://… or paste an uploaded URL" });
  urlInput.addEventListener("input", () => setPreview(urlInput.value.trim()));

  const fileInput = h("input", {
    type: "file",
    accept: "image/png,image/jpeg,image/webp,image/gif,image/avif",
    hidden: true
  });
  const progress = h("span", { class: "upload-progress", hidden: true });
  const uploadBtn = h("button", { type: "button", class: "btn btn-ghost btn-sm" }, icon("upload"), "Upload image");
  const removeBtn = h("button", { type: "button", class: "btn btn-ghost btn-sm" }, "Remove");

  uploadBtn.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (!file) return;

    uploadBtn.disabled = true;
    removeBtn.disabled = true;
    progress.hidden = false;
    progress.textContent = "Optimising image…";
    try {
      const blob = await prepareImage(file);
      progress.textContent = `Uploading ${Math.max(1, Math.round(blob.size / 1024))} KB…`;
      const uploadedUrl = await uploadFile(blob, { kind: "image" });
      setPath(root, path, uploadedUrl);
      urlInput.value = uploadedUrl;
      setPreview(uploadedUrl);
      refreshDirty();
      toast("Image uploaded.");
    } catch (error) {
      if (error && error.code === "unauthenticated") handleSessionExpired();
      else toast(error?.message || "The upload failed. Please try again.", "error");
    } finally {
      uploadBtn.disabled = false;
      removeBtn.disabled = false;
      progress.hidden = true;
    }
  });

  removeBtn.addEventListener("click", () => {
    setPath(root, path, "");
    urlInput.value = "";
    setPreview("");
    refreshDirty();
  });

  return h(
    "div",
    { class: "image-field" },
    preview,
    h("div", { class: "image-controls" }, urlInput, h("div", { class: "image-buttons" }, uploadBtn, removeBtn, progress), fileInput)
  );
}

/* Video / PDF field: pick a file, upload it (Vercel Blob when connected,
   otherwise /api/upload for files up to 4 MB), preview it, or paste a URL
   (a Vercel Blob URL or any https:// link to the file). */
function mediaField(root, path, { kind = "video", accept, placeholder = "", hint = "" } = {}) {
  const isPdf = kind === "pdf";
  const preview = h("div", { class: "media-preview" });
  const meta = h("span", { class: "media-meta" });
  const bar = h("div", { class: "media-bar" }, h("span", { class: "media-bar-fill" }));
  const progress = h("div", { class: "media-progress", hidden: true }, bar, meta);
  let objectUrl = "";

  const setProgress = (percent, label) => {
    progress.hidden = false;
    bar.style.setProperty("--percent", `${Math.max(2, Math.min(100, percent))}%`);
    meta.textContent = label;
  };

  const setPreview = (src) => {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = "";
    }
    preview.replaceChildren();
    if (!src) {
      preview.dataset.kind = "empty";
      preview.append(icon(isPdf ? "file" : "play"));
      return;
    }
    if (isPdf) {
      preview.dataset.kind = "pdf";
      preview.append(h("span", { class: "media-badge" }, "PDF"), h("span", { class: "media-name" }, src.split("/").pop() || src));
      return;
    }
    preview.dataset.kind = "video";
    const video = h("video", { muted: true, playsInline: true, preload: "metadata", controls: true, src });
    // Keep the element as-is even if the file cannot be decoded yet (a path
    // that doesn't exist yet, or an upload that is not saved): the player
    // shows its own controls, and a reviewer can still hit play to check.
    preview.append(video);
  };
  setPreview(getPath(root, path) || "");

  const urlInput = textCtl(root, path, { placeholder });
  urlInput.addEventListener("input", () => setPreview(urlInput.value.trim()));

  const fileInput = h("input", { type: "file", accept, hidden: true });
  const limits = state.session?.uploads?.[kind];
  const limitText = limits ? formatBytes(limits.maxBytes) : "4 MB";
  const fileLabel = isPdf ? "PDF" : "MP4, WebM or MOV";
  const modeText =
    limits?.mode === "blob"
      ? `Upload a ${fileLabel} up to ${limitText} — it goes straight to Vercel Blob. `
      : `Upload a ${fileLabel} up to ${limitText}. ` +
        (state.session?.storage === "blob"
          ? ""
          : "Larger files need Vercel Blob (connected on Vercel — local dev uses ./uploads). ");
  const hintEl = h(
    "span",
    { class: "field-hint media-hint" },
    hint ? `${hint} ` : "",
    `${modeText}Or paste a direct file URL (https://…).`
  );
  const uploadBtn = h(
    "button",
    { type: "button", class: "btn btn-ghost btn-sm" },
    icon("upload"),
    isPdf ? "Upload PDF" : "Upload video"
  );
  const removeBtn = h("button", { type: "button", class: "btn btn-ghost btn-sm" }, "Remove");

  uploadBtn.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (!file) return;

    const fileKind = mediaKindOf(file);
    if (fileKind !== kind) {
      toast(isPdf ? "Please choose a PDF file." : "Please choose an MP4, WebM or MOV video.", "error");
      return;
    }

    uploadBtn.disabled = true;
    removeBtn.disabled = true;
    setProgress(0, `Uploading ${isPdf ? "PDF" : "video"} · ${formatBytes(file.size)}…`);
    try {
      const uploadedUrl = await uploadFile(file, {
        onProgress: (percent) =>
          setProgress(percent, `${percent >= 100 ? "Finishing" : "Uploading"} · ${percent}% of ${formatBytes(file.size)}`)
      });
      const previous = getPath(root, path);
      setPath(root, path, uploadedUrl);
      urlInput.value = uploadedUrl;
      setPreview(uploadedUrl);
      progress.hidden = true;
      refreshDirty();
      toast(isPdf ? "PDF uploaded. Press “Save changes” to publish." : "Video uploaded. Press “Save changes” to publish.");
      // Replace, don't accumulate: drop the previous file if we uploaded it.
      if (previous && previous !== uploadedUrl) deleteUploadedFile(previous);
    } catch (error) {
      progress.hidden = true;
      if (error && error.code === "unauthenticated") handleSessionExpired();
      else toast(error?.message || "The upload failed. Please try again.", "error");
    } finally {
      uploadBtn.disabled = false;
      removeBtn.disabled = false;
    }
  });

  removeBtn.addEventListener("click", () => {
    const previous = getPath(root, path);
    setPath(root, path, "");
    urlInput.value = "";
    setPreview("");
    refreshDirty();
    if (isUploadedByUs(previous)) deleteUploadedFile(previous);
  });

  return h(
    "div",
    { class: "media-field" },
    preview,
    h(
      "div",
      { class: "image-controls" },
      urlInput,
      h("div", { class: "image-buttons" }, uploadBtn, removeBtn),
      progress,
      hintEl,
      fileInput
    )
  );
}

/* Small single-file media helper used when Vercel Blob is not connected
   (local development). The browser context has no `process`, so the vendored
   Blob client bundle (which reads process.env) is only loaded — and then only
   `upload()` — on the Blob path. */
function mediaKindOf(file) {
  const type = (file?.type || "").toLowerCase();
  if (type === "application/pdf" || /\.pdf$/i.test(file?.name || "")) return "pdf";
  if (type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(file?.name || "")) return "video";
  return "";
}

// Safari reports an empty type for some .webm files and QuickTime for .mp4.
function mediaMimeFor(kind, file) {
  const name = (file?.name || "").toLowerCase();
  if (kind === "pdf") return "application/pdf";
  const type = (file?.type || "").toLowerCase();
  if (type === "video/mp4" || type === "video/webm" || type === "video/quicktime") return type;
  if (/\.webm$/.test(name)) return "video/webm";
  if (/\.mov$/.test(name)) return "video/quicktime";
  return "video/mp4";
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${value} B`;
}

let blobClientModule = null;
function loadBlobClient() {
  if (!blobClientModule) blobClientModule = import("./vendor/vercel-blob-client.js");
  return blobClientModule;
}

function uploadError(message, code = "") {
  const error = new Error(message);
  if (code) error.code = code;
  return error;
}

/* Same-origin POST /api/upload. Works without Vercel Blob (local ./uploads)
   and for anything up to 4 MB on Vercel. */
function uploadViaApi(blob, filename, { onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/upload");
    request.responseType = "json";
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("X-File-Type", blob.type || "application/octet-stream");
    request.setRequestHeader("X-File-Name", encodeURIComponent(filename || "file"));
    if (onProgress && request.upload) {
      request.upload.addEventListener("progress", (event) => {
        if (!event.lengthComputable) return;
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      });
    }
    request.addEventListener("load", () => {
      const data = request.response && typeof request.response === "object" ? request.response : {};
      if (request.status === 401) {
        reject(uploadError("Your session has expired.", "unauthenticated"));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        reject(uploadError(data.error || "The file could not be uploaded."));
        return;
      }
      if (!data.url) {
        reject(uploadError("The upload response was missing a file URL."));
        return;
      }
      onProgress?.(100);
      resolve(data.url);
    });
    request.addEventListener("error", () => reject(uploadError("The upload failed. Check your connection and try again.")));
    request.addEventListener("abort", () => reject(uploadError("The upload was cancelled.")));
    request.send(blob);
  });
}

/* Large media (video / PDF) through Vercel Blob: the browser asks
   /api/blob-upload?plan=1 where the file will live, then uploads straight to
   the Blob store. Two flavours, chosen by the server:
     - "presigned": OIDC store connection (the default). The route signs a
       short-lived delegation with issueSignedToken and the browser PUTs to a
       presigned URL (uploadPresigned).
     - "blob": a BLOB_READ_WRITE_TOKEN is configured. The route hands out a
       client token and the browser uses upload(). */
async function uploadMediaViaBlob(file, { onProgress } = {}) {
  const kind = mediaKindOf(file);
  const contentType = mediaMimeFor(kind, file);
  const clientPayload = JSON.stringify({ contentType });

  const planResponse = await fetch("/api/blob-upload?plan=1", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "blob.generate-presigned-url",
      payload: { pathname: file.name || "file", clientPayload, multipart: false }
    })
  });
  const plan = await planResponse.json().catch(() => ({}));
  if (planResponse.status === 401 || plan.code === "unauthenticated") {
    throw uploadError("Your session has expired.", "unauthenticated");
  }
  if (planResponse.status === 503 || plan.code === "blob-unconfigured") {
    throw uploadError(plan.error || "Vercel Blob is not connected.", "blob-unconfigured");
  }
  if (planResponse.status === 413) {
    throw uploadError("Vercel does not allow files larger than 4 MB without a Blob store. Connect Vercel Blob to upload videos and large PDFs.");
  }
  if (!planResponse.ok || !plan.pathname) {
    throw uploadError(plan.error || "The upload could not be prepared.");
  }
  if (Number.isFinite(Number(plan.maxBytes)) && file.size > Number(plan.maxBytes)) {
    throw uploadError(`${kind === "pdf" ? "PDFs" : "Videos"} can be up to ${formatBytes(plan.maxBytes)}.`);
  }

  const { upload, uploadPresigned } = await loadBlobClient();
  onProgress?.(1);
  const options = {
    access: "public",
    contentType,
    handleUploadUrl: "/api/blob-upload",
    clientPayload,
    multipart: file.size > 8 * 1024 * 1024,
    onUploadProgress: ({ percentage }) => onProgress?.(Math.min(99, Math.round(percentage)))
  };
  const uploadFn = plan.mode === "presigned" ? uploadPresigned : upload;
  const result = await uploadFn(plan.pathname, file, options);
  onProgress?.(100);
  return result.url;
}

/* Images always take the small server path; videos and PDFs prefer Blob when
   the dashboard reports a Blob store and fall back to /api/upload (≤ 4 MB). */
async function uploadFile(file, { kind = "", onProgress } = {}) {
  const resolvedKind = kind || mediaKindOf(file);
  if (kind && !file.type) {
    // Safari leaves `type` empty for some files; give the request a real MIME.
    file = new File([file], file.name, { type: mediaMimeFor(kind, file) });
  }

  if (resolvedKind !== "image" && state.session?.storage === "blob") {
    // Vercel Blob tokens only allow MP4, WebM and PDF; MOV stays on the small
    // /api/upload path (≤ 4 MB), where it is accepted by extension and magic bytes.
    const mime = mediaMimeFor(resolvedKind, file);
    const blobAllowed = resolvedKind === "pdf" || mime === "video/mp4" || mime === "video/webm";
    if (blobAllowed) {
      try {
        return await uploadMediaViaBlob(file, { onProgress });
      } catch (error) {
        if (error?.code === "unauthenticated" || error?.code === "blob-unconfigured") throw error;
        const tooBig = error?.status === 413 || /maximum|too large|size/i.test(error?.message || "");
        if (!tooBig) throw error;
        // Blob refused the size: fall through to the 4 MB endpoint below, which
        // gives a clearer message (or succeeds for a file just over the boundary).
      }
    }
  }

  // The small server endpoint always caps at 4 MB (Vercel's request body
  // limit), even when the session advertises larger Blob limits.
  const SMALL_UPLOAD_BYTES = 4 * 1024 * 1024;
  const smallLimit = Math.min(state.session?.uploads?.[kind]?.maxBytes || SMALL_UPLOAD_BYTES, SMALL_UPLOAD_BYTES);
  if (file.size > smallLimit) {
    const isBlobMode = state.session?.storage === "blob";
    const isMov = resolvedKind === "video" && mediaMimeFor(resolvedKind, file) === "video/quicktime";
    let message = "Connect Vercel Blob (on Vercel) to upload videos and PDFs above 4 MB.";
    if (isBlobMode && isMov) message = "MOV files are only supported up to 4 MB — convert it to MP4 or WebM to upload larger videos to Vercel Blob.";
    else if (isBlobMode) message = "The Vercel Blob upload was rejected — check the file type and size.";
    throw uploadError(`${kind === "pdf" ? "That PDF" : "That video"} is larger than ${formatBytes(smallLimit)}. ${message}`, "file-too-large");
  }
  return uploadViaApi(file, file.name, { onProgress });
}

/* Removes a file we uploaded earlier: a dev copy under /uploads/… or a
   Vercel Blob URL under uploads/. Anything else (external links, older
   project paths) is never touched. Best effort — failures are ignored. */
function isUploadedByUs(url) {
  if (!url) return false;
  if (url.startsWith("/uploads/")) return true;
  try {
    const parsed = new URL(url);
    return parsed.hostname.endsWith(".blob.vercel-storage.com") && parsed.pathname.startsWith("/uploads/");
  } catch {
    return false;
  }
}

async function deleteUploadedFile(url) {
  if (!isUploadedByUs(url)) return;
  try {
    await fetch(`/api/upload?url=${encodeURIComponent(url)}`, { method: "DELETE", credentials: "same-origin" });
  } catch {
    /* best effort */
  }
}

/* Repeatable rows (stats, facts, paragraphs, socials) */
function repeatList(root, { listPath, fields, addLabel, factory, single = false }) {
  const listEl = h("div", { class: "repeat-list" });
  const items = getPath(root, listPath) || [];

  items.forEach((item, index) => {
    const row = h("div", { class: `repeat-row${single ? " is-single" : ""}` });
    const fieldsWrap = h("div", { class: "repeat-fields" });

    fields.forEach((f) => {
      const path = `${listPath}[${index}]${single ? "" : `.${f.key}`}`;
      const control = f.multiline
        ? textareaCtl(root, path, { placeholder: f.placeholder, short: true })
        : textCtl(root, path, { placeholder: f.placeholder, type: f.type || "text" });
      control.setAttribute("aria-label", f.placeholder);
      fieldsWrap.append(control);
    });

    const removeBtn = h(
      "button",
      { type: "button", class: "icon-btn is-danger", title: "Remove", "aria-label": "Remove row" },
      icon("trash")
    );
    removeBtn.addEventListener("click", () => {
      const arr = getPath(root, listPath);
      arr.splice(index, 1);
      refreshDirty();
      renderSection();
    });

    row.append(fieldsWrap, removeBtn);
    listEl.append(row);
  });

  const addBtn = h("button", { type: "button", class: "add-row-btn" }, icon("plus"), addLabel);
  addBtn.addEventListener("click", () => {
    let arr = getPath(root, listPath);
    if (!Array.isArray(arr)) {
      arr = [];
      setPath(root, listPath, arr);
    }
    arr.push(factory());
    refreshDirty();
    renderSection();
    window.requestAnimationFrame(() => {
      const rows = $$(".repeat-row", editor);
      const last = rows[rows.length - 1];
      const firstInput = last ? last.querySelector("input, textarea") : null;
      firstInput?.focus();
    });
  });

  return h("div", {}, listEl, addBtn);
}

/* --------------------------------------------------------------------------
   Shared layout pieces
   -------------------------------------------------------------------------- */
function pageHead(title, text, eyebrow = "Manage") {
  return h(
    "header",
    { class: "page-head" },
    h("p", { class: "eyebrow" }, eyebrow),
    h("h1", {}, title),
    text ? h("p", {}, text) : null
  );
}

function card({ title, description, actions, children }) {
  const head =
    title || description || actions
      ? h(
          "div",
          { class: "card-head" },
          h("div", {}, title ? h("h2", {}, title) : null, description ? h("p", {}, description) : null),
          actions && actions.length ? h("div", { class: "card-actions" }, actions) : null
        )
      : null;
  return h("section", { class: "card" }, head, children);
}

function thumbEl(src) {
  const box = h("div", { class: "item-thumb" });
  if (src) {
    const img = new Image();
    img.alt = "";
    img.src = src;
    img.addEventListener("error", () => box.replaceChildren(icon("image")));
    box.append(img);
  } else {
    box.append(icon("image"));
  }
  return box;
}

function itemRow({ index, thumb, title, meta, onEdit, onUp, onDown, onDelete }) {
  return h(
    "div",
    { class: "item-row" },
    index !== undefined && index !== null ? h("span", { class: "item-index" }, String(index + 1).padStart(2, "0")) : null,
    thumb || null,
    h("div", { class: "item-main" }, h("strong", {}, title), meta ? h("span", {}, meta) : null),
    h(
      "div",
      { class: "item-actions" },
      h(
        "button",
        { type: "button", class: "icon-btn", title: "Move up", "aria-label": `Move ${title} up`, disabled: !onUp, onclick: onUp },
        icon("up")
      ),
      h(
        "button",
        { type: "button", class: "icon-btn", title: "Move down", "aria-label": `Move ${title} down`, disabled: !onDown, onclick: onDown },
        icon("down")
      ),
      h("button", { type: "button", class: "icon-btn", title: "Edit", "aria-label": `Edit ${title}`, onclick: onEdit }, icon("edit")),
      h(
        "button",
        { type: "button", class: "icon-btn is-danger", title: "Delete", "aria-label": `Delete ${title}`, onclick: onDelete },
        icon("trash")
      )
    )
  );
}

function emptyState(title, text) {
  return h("div", { class: "empty-state" }, h("strong", {}, title), h("span", {}, text));
}

function moveItem(list, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  refreshDirty();
  renderSection();
}

async function deleteItem(listPath, index, name) {
  const ok = await confirmDialog({
    title: `Delete “${name}”?`,
    message: "It disappears from your site as soon as you press “Save changes”. Until then you can still leave without saving.",
    okLabel: "Delete"
  });
  if (!ok) return;
  getPath(state.content, listPath).splice(index, 1);
  refreshDirty();
  renderSection();
  toast("Removed. Press “Save changes” to publish.");
}

/* --------------------------------------------------------------------------
   Section: Profile
   -------------------------------------------------------------------------- */
function buildProfile() {
  const root = state.content;
  return [
    pageHead(
      "Profile",
      "Your identity across the site — designation, hero headline, hiring message, intro, photo, résumé link and the quick stats shown under the hero."
    ),
    card({
      title: "Identity",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Full name", textCtl(root, "profile.name", { placeholder: "Muhammad Talha Sheraz" })),
          field("Short name", textCtl(root, "profile.shortName", { placeholder: "Talha" })),
          field(
            "Designation / role",
            textCtl(root, "profile.role", { placeholder: "Lead AI/ML Engineer" }),
            "Hero, caption & footer"
          ),
          field("Initials / monogram", textCtl(root, "profile.initials", { placeholder: "MT", maxlength: 4 }))
        ),
        field(
          "Hero headline",
          textareaCtl(root, "profile.tagline", { placeholder: "One sentence that sums up what you do", short: true }),
          "Shown as the large heading in the hero."
        ),
        field(
          "Hero intro",
          textareaCtl(root, "profile.intro", { placeholder: "Two lines about what you build and for whom" }),
          "The short paragraph under the headline."
        ),
        h(
          "div",
          { class: "grid-2" },
          field(
            "Hiring message",
            textCtl(root, "profile.availability", { placeholder: "Open to opportunities — full-time, contract & projects" }),
            "Hero & contact"
          ),
          field(
            "Résumé PDF",
            mediaField(root, "profile.resume", { kind: "pdf", accept: "application/pdf,.pdf" }),
            "Linked from every “Résumé” button on the site. Uploaded to Vercel Blob (50 MB max)."
          )
        )
      ]
    }),
    card({
      title: "Profile photo",
      description: "Shown in the hero and in the About section. Uploads are resized and compressed automatically.",
      children: [
        field("Photo", imageField(root, "profile.photo"), "JPG, PNG, or WebP. A square or portrait crop works best."),
        field("Photo description (alt text)", textCtl(root, "profile.photoAlt", { placeholder: "Portrait of Muhammad Talha Sheraz" }))
      ]
    }),
    card({
      title: "Quick stats",
      description: "Four short numbers under the hero headline. Keep them punchy.",
      children: [
        repeatList(root, {
          listPath: "profile.stats",
          fields: [
            { key: "value", placeholder: "3+" },
            { key: "label", placeholder: "Years in AI/ML" }
          ],
          addLabel: "Add stat",
          factory: () => ({ value: "", label: "" })
        })
      ]
    })
  ];
}

/* --------------------------------------------------------------------------
   Section: About
   -------------------------------------------------------------------------- */
function buildAbout() {
  const root = state.content;
  return [
    pageHead("About section", "The story block: heading, paragraphs, a pull quote, and the quick facts card."),
    card({
      title: "Copy",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Section label", textCtl(root, "sections.about.label", { placeholder: "About" })),
          field("Pull quote", textCtl(root, "sections.about.quote", { placeholder: "I care about outcomes, not just demos." }))
        ),
        field("Heading", textareaCtl(root, "sections.about.title", { placeholder: "Section heading", short: true })),
        h(
          "div",
          { class: "field" },
          h("span", { class: "field-label" }, "Paragraphs", h("span", { class: "field-hint" }, "One text block per row.")),
          repeatList(root, {
            listPath: "sections.about.paragraphs",
            single: true,
            fields: [{ key: "value", placeholder: "Write a paragraph…", multiline: true }],
            addLabel: "Add paragraph",
            factory: () => ""
          })
        )
      ]
    }),
    card({
      title: "Quick facts",
      description: "Short label / value pairs shown beside the About copy. Spoken languages are added automatically from the Languages section.",
      children: [
        repeatList(root, {
          listPath: "sections.about.facts",
          fields: [
            { key: "label", placeholder: "Currently" },
            { key: "value", placeholder: "Lead AI/ML Engineer at Epazz Inc." }
          ],
          addLabel: "Add fact",
          factory: () => ({ label: "", value: "" })
        })
      ]
    })
  ];
}

/* --------------------------------------------------------------------------
   Section: Projects
   -------------------------------------------------------------------------- */
function buildProjects() {
  const projects = state.content.projects;
  const rows = projects.map((project, index) =>
    itemRow({
      index,
      thumb: thumbEl(project.thumbnail),
      title: project.title,
      meta: [project.category, project.kicker].filter(Boolean).join(" · ") || "No category yet",
      onEdit: () => openProjectEditor(index),
      onUp: index > 0 ? () => moveItem(projects, index, -1) : null,
      onDown: index < projects.length - 1 ? () => moveItem(projects, index, 1) : null,
      onDelete: () => deleteItem("projects", index, project.title)
    })
  );

  return [
    pageHead(
      "Projects",
      "The flagship case studies in Selected work. Each one opens an in-page walkthrough film and a read-only feature deck — visitors can read the PDF but never download it."
    ),
    card({
      title: "Selected work",
      description: `${projects.length} ${projects.length === 1 ? "project" : "projects"} in the order shown on the site.`,
      actions: [h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => openProjectEditor(null) }, icon("plus"), "Add project")],
      children: [projects.length ? h("div", { class: "item-list" }, rows) : emptyState("No projects yet", "Add your first project to show it in Selected work.")]
    })
  ];
}

function openProjectEditor(index) {
  const isNew = index === null;
  const draft = isNew
    ? {
        id: "",
        title: "",
        subtitle: "",
        category: "",
        kicker: "",
        tagline: "",
        description: "",
        highlights: [],
        stack: [],
        thumbnail: "",
        video: "",
        duration: "",
        pdf: "",
        pdfLabel: "Feature deck",
        pdfNote: "",
        link: ""
      }
    : structuredClone(state.content.projects[index]);

  const fields = [
    h(
      "div",
      { class: "grid-2" },
      field("Title", textCtl(draft, "title", { placeholder: "Nexus" })),
      field("Subtitle", textCtl(draft, "subtitle", { placeholder: "AI App Builder" }))
    ),
    h(
      "div",
      { class: "grid-2" },
      field("Category", textCtl(draft, "category", { placeholder: "Voice AI · Sales" })),
      field("Kicker", textCtl(draft, "kicker", { placeholder: "Epazz Inc. · 2025 — Present" }))
    ),
    field("Tagline", textCtl(draft, "tagline", { placeholder: "One line that sells the project" })),
    field("Description", textareaCtl(draft, "description", { placeholder: "What it is, who it is for, and why it matters" })),
    field("Highlights", linesCtl(draft, "highlights", { placeholder: "One highlight per line" }), "One per line."),
    field("Stack & focus", linesCtl(draft, "stack", { mode: "comma", placeholder: "Voice AI, RAG, AWS", rows: 3 }), "Separate with commas."),
    field(
      "Thumbnail",
      imageField(draft, "thumbnail", { wide: true }),
      "Shown on the project card and used as the video poster."
    ),
    // Full-width row: the video and its duration sit side by side, the PDF
    // row follows. (Video and PDF together are too wide for grid-3.)
    h(
      "div",
      { class: "grid-2" },
      field(
        "Walkthrough video",
        mediaField(draft, "video", {
          kind: "video",
          accept: "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
        })
      ),
      field("Video duration", textCtl(draft, "duration", { placeholder: "3:28 walkthrough" }))
    ),
    h(
      "div",
      { class: "grid-2" },
      field(
        "Feature deck PDF",
        mediaField(draft, "pdf", {
          kind: "pdf",
          accept: "application/pdf,.pdf"
        })
      ),
      h(
        "div",
        { class: "grid-2" },
        field("Deck label", textCtl(draft, "pdfLabel", { placeholder: "Feature deck" })),
        field("Deck note", textCtl(draft, "pdfNote", { placeholder: "25 pages" }))
      )
    ),
    h(
      "p",
      { class: "field-hint", style: "margin:-6px 0 16px" },
      "The PDF is rendered inside the site in a read-only viewer — no download or save button is shown to visitors. Uploaded videos and PDFs go live when you press “Save changes”."
    ),
    h(
      "div",
      { class: "grid-2" },
      field("External link (optional)", textCtl(draft, "link", { placeholder: "https://…" })),
      field("Link slug", textCtl(draft, "id", { placeholder: "auto from title" }), "Used in #project-… links.")
    )
  ];

  openEditor({
    eyebrow: isNew ? "New project" : "Edit project",
    title: isNew ? "Add a project" : draft.title || "Edit project",
    fields,
    draft,
    saveLabel: isNew ? "Add project" : "Save project",
    onSave: () => {
      if (!draft.title.trim()) {
        toast("Please give the project a title.", "error");
        return false;
      }
      if (isNew) state.content.projects.push(draft);
      else state.content.projects[index] = draft;
      refreshDirty();
      renderSection();
      toast("Project updated. Press “Save changes” to publish.");
      return true;
    }
  });
}

/* --------------------------------------------------------------------------
   Section: Lab projects
   -------------------------------------------------------------------------- */
function buildLab() {
  const items = state.content.labProjects;
  const rows = items.map((item, index) =>
    itemRow({
      index,
      thumb: thumbEl(item.image),
      title: item.title,
      meta: item.category || "No category yet",
      onEdit: () => openLabEditor(index),
      onUp: index > 0 ? () => moveItem(items, index, -1) : null,
      onDown: index < items.length - 1 ? () => moveItem(items, index, 1) : null,
      onDelete: () => deleteItem("labProjects", index, item.title)
    })
  );

  return [
    pageHead("Lab projects", "Smaller experiments and side builds shown under “More from the lab”."),
    card({
      title: "Experiments",
      description: `${items.length} ${items.length === 1 ? "item" : "items"}. Each links out to a repo or write-up.`,
      actions: [h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => openLabEditor(null) }, icon("plus"), "Add experiment")],
      children: [items.length ? h("div", { class: "item-list" }, rows) : emptyState("Nothing here yet", "Add a side project or experiment.")]
    })
  ];
}

function openLabEditor(index) {
  const isNew = index === null;
  const draft = isNew ? { title: "", category: "", description: "", image: "", url: "", linkLabel: "View repo" } : structuredClone(state.content.labProjects[index]);

  const fields = [
    h(
      "div",
      { class: "grid-2" },
      field("Title", textCtl(draft, "title", { placeholder: "AI Doctor" })),
      field("Category", textCtl(draft, "category", { placeholder: "Vision + Voice · Healthcare" }))
    ),
    field("Description", textareaCtl(draft, "description", { placeholder: "One or two lines about what it does" })),
    field("Image", imageField(draft, "image", { wide: true }), "Optional. Leave empty to show a plain text card."),
    h(
      "div",
      { class: "grid-2" },
      field("Link URL", textCtl(draft, "url", { placeholder: "https://github.com/…", type: "url" })),
      field("Link label", textCtl(draft, "linkLabel", { placeholder: "View repo" }))
    )
  ];

  openEditor({
    eyebrow: isNew ? "New experiment" : "Edit experiment",
    title: isNew ? "Add an experiment" : draft.title || "Edit experiment",
    fields,
    draft,
    saveLabel: isNew ? "Add experiment" : "Save experiment",
    onSave: () => {
      if (!draft.title.trim()) {
        toast("Please give the experiment a title.", "error");
        return false;
      }
      if (isNew) state.content.labProjects.push(draft);
      else state.content.labProjects[index] = draft;
      refreshDirty();
      renderSection();
      toast("Lab project updated. Press “Save changes” to publish.");
      return true;
    }
  });
}

/* --------------------------------------------------------------------------
   Section: Skills
   -------------------------------------------------------------------------- */
function buildSkills() {
  const groups = state.content.skillGroups;
  const rows = groups.map((group, index) =>
    itemRow({
      index,
      title: group.title,
      meta: `${group.items.length} ${group.items.length === 1 ? "skill" : "skills"}${group.description ? ` · ${group.description}` : ""}`,
      onEdit: () => openSkillEditor(index),
      onUp: index > 0 ? () => moveItem(groups, index, -1) : null,
      onDown: index < groups.length - 1 ? () => moveItem(groups, index, 1) : null,
      onDelete: () => deleteItem("skillGroups", index, group.title)
    })
  );

  return [
    pageHead(
      "Skills",
      "Skill groups shown in the “Skills & stack” section. Programming languages such as JavaScript and Python live in the Languages group; spoken languages are managed separately."
    ),
    card({
      title: "Skill groups",
      description: `${groups.length} ${groups.length === 1 ? "group" : "groups"}. Order here is the order on the site.`,
      actions: [h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => openSkillEditor(null) }, icon("plus"), "Add group")],
      children: [groups.length ? h("div", { class: "item-list" }, rows) : emptyState("No skill groups", "Add a group such as “Languages” or “AI, ML & Agents”.")]
    })
  ];
}

function openSkillEditor(index) {
  const isNew = index === null;
  const draft = isNew ? { id: "", title: "", description: "", items: [] } : structuredClone(state.content.skillGroups[index]);

  const fields = [
    field("Group title", textCtl(draft, "title", { placeholder: "Languages" })),
    field("Description", textareaCtl(draft, "description", { placeholder: "A short line about this group", short: true })),
    field("Skills", linesCtl(draft, "items", { placeholder: "Python\nJavaScript\nReact\nSQL", rows: 8 }), "One skill per line.")
  ];

  openEditor({
    eyebrow: isNew ? "New skill group" : "Edit skill group",
    title: isNew ? "Add a skill group" : draft.title || "Edit skill group",
    fields,
    draft,
    saveLabel: isNew ? "Add group" : "Save group",
    onSave: () => {
      if (!draft.title.trim()) {
        toast("Please give the group a title.", "error");
        return false;
      }
      if (isNew) state.content.skillGroups.push(draft);
      else state.content.skillGroups[index] = draft;
      refreshDirty();
      renderSection();
      toast("Skills updated. Press “Save changes” to publish.");
      return true;
    }
  });
}

/* --------------------------------------------------------------------------
   Section: Focus areas (Data Science + Full Stack — "Beyond the core")
   -------------------------------------------------------------------------- */
function buildFocus() {
  const areas = state.content.focusAreas || [];
  const rows = areas.map((area, index) =>
    itemRow({
      index,
      title: area.title,
      meta: `${area.items.length} ${area.items.length === 1 ? "skill" : "skills"}${area.tagline ? ` · ${area.tagline}` : ""}`,
      onEdit: () => openFocusEditor(index),
      onUp: index > 0 ? () => moveItem(areas, index, -1) : null,
      onDown: index < areas.length - 1 ? () => moveItem(areas, index, 1) : null,
      onDelete: () => deleteItem("focusAreas", index, area.title)
    })
  );

  return [
    pageHead(
      "Focus areas",
      "The light-touch “Beyond the core” section: Data Science and Full Stack Development sit beside your main AI/ML profile. Keep each card short — a title, a one-line tagline, a sentence, and a focused skill list."
    ),
    card({
      title: "Supporting capabilities",
      description: `${areas.length} ${areas.length === 1 ? "area" : "areas"}. Order here is the order on the site.`,
      actions: [h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => openFocusEditor(null) }, icon("plus"), "Add focus area")],
      children: [
        areas.length
          ? h("div", { class: "item-list" }, rows)
          : emptyState("No focus areas yet", "Add “Data Science” or “Full Stack Development”.")
      ]
    })
  ];
}

function openFocusEditor(index) {
  const isNew = index === null;
  const draft = isNew
    ? { id: "", title: "", tagline: "", description: "", items: [] }
    : structuredClone(state.content.focusAreas[index]);

  const fields = [
    h(
      "div",
      { class: "grid-2" },
      field("Title", textCtl(draft, "title", { placeholder: "Data Science" })),
      field("Tagline", textCtl(draft, "tagline", { placeholder: "From raw data to decisions." }))
    ),
    field("Description", textareaCtl(draft, "description", { placeholder: "One or two lines about this capability", short: true })),
    field(
      "Skills",
      linesCtl(draft, "items", { placeholder: "Python\nPandas\nMachine Learning\nData Visualization", rows: 8 }),
      "One skill per line."
    )
  ];

  openEditor({
    eyebrow: isNew ? "New focus area" : "Edit focus area",
    title: isNew ? "Add a focus area" : draft.title || "Edit focus area",
    fields,
    draft,
    saveLabel: isNew ? "Add focus area" : "Save focus area",
    onSave: () => {
      if (!draft.title.trim()) {
        toast("Please give the focus area a title.", "error");
        return false;
      }
      if (isNew) state.content.focusAreas.push(draft);
      else state.content.focusAreas[index] = draft;
      refreshDirty();
      renderSection();
      toast("Focus area updated. Press “Save changes” to publish.");
      return true;
    }
  });
}

/* --------------------------------------------------------------------------
   Section: Languages (spoken)
   -------------------------------------------------------------------------- */
function buildLanguages() {
  const root = state.content;
  const languages = root.languages;

  const listEl = h("div", { class: "inline-list" });
  languages.forEach((lang, index) => {
    const nameInput = textCtl(root, `languages[${index}].name`, { placeholder: "Language" });
    nameInput.setAttribute("aria-label", "Language");
    const levelInput = textCtl(root, `languages[${index}].level`, { placeholder: "Native / Professional working proficiency" });
    levelInput.setAttribute("aria-label", "Proficiency");

    const removeBtn = h("button", { type: "button", class: "icon-btn is-danger", title: "Remove", "aria-label": `Remove ${lang.name || "language"}` }, icon("trash"));
    removeBtn.addEventListener("click", () => {
      languages.splice(index, 1);
      refreshDirty();
      renderSection();
    });

    listEl.append(h("div", { class: "inline-row" }, nameInput, levelInput, removeBtn));
  });

  const addBtn = h("button", { type: "button", class: "add-row-btn" }, icon("plus"), "Add language");
  addBtn.addEventListener("click", () => {
    state.content.languages.push({ name: "", level: "" });
    refreshDirty();
    renderSection();
    window.requestAnimationFrame(() => {
      const rows = $$(".inline-row", editor);
      const last = rows[rows.length - 1];
      last?.querySelector("input")?.focus();
    });
  });

  return [
    pageHead(
      "Languages",
      "Spoken languages shown in the About card and in the “Languages I speak” block of the Skills section."
    ),
    card({
      title: "Spoken languages",
      description: "Add each language you speak with a short proficiency note.",
      children: [languages.length ? listEl : emptyState("No languages yet", "Add a language such as English or Urdu."), addBtn]
    }),
    card({
      title: "Programming languages",
      description: "JavaScript, Python, SQL and friends are listed under Skills → Languages group.",
      children: [
        h(
          "button",
          { type: "button", class: "btn btn-ghost btn-sm", onclick: () => selectSection("skills") },
          icon("edit"),
          "Edit skill groups"
        )
      ]
    })
  ];
}

/* --------------------------------------------------------------------------
   Section: Experience
   -------------------------------------------------------------------------- */
function buildExperience() {
  const items = state.content.experience;
  const rows = items.map((job, index) =>
    itemRow({
      index,
      title: job.role,
      meta: [job.company, job.period].filter(Boolean).join(" · ") || "Add company and dates",
      onEdit: () => openExperienceEditor(index),
      onUp: index > 0 ? () => moveItem(items, index, -1) : null,
      onDown: index < items.length - 1 ? () => moveItem(items, index, 1) : null,
      onDelete: () => deleteItem("experience", index, job.role)
    })
  );

  return [
    pageHead("Experience", "Roles shown on the timeline, newest first. Each role lists its achievements and a few tags."),
    card({
      title: "Work history",
      description: `${items.length} ${items.length === 1 ? "role" : "roles"}.`,
      actions: [h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => openExperienceEditor(null) }, icon("plus"), "Add role")],
      children: [items.length ? h("div", { class: "item-list" }, rows) : emptyState("No roles yet", "Add your first role.")]
    })
  ];
}

function openExperienceEditor(index) {
  const isNew = index === null;
  const draft = isNew
    ? { role: "", company: "", period: "", current: false, bullets: [], tags: [] }
    : structuredClone(state.content.experience[index]);

  const fields = [
    h(
      "div",
      { class: "grid-2" },
      field("Role", textCtl(draft, "role", { placeholder: "Lead AI/ML Engineer" })),
      field("Company", textCtl(draft, "company", { placeholder: "Epazz Inc." }))
    ),
    field("Period", textCtl(draft, "period", { placeholder: "Sept 2025 — Present" })),
    checkboxCtl(draft, "current", "This is my current role"),
    field("Achievements", linesCtl(draft, "bullets", { placeholder: "One achievement per line", rows: 7 }), "One per line."),
    field("Tags", linesCtl(draft, "tags", { mode: "comma", placeholder: "Agentic AI, RAG, Voice AI", rows: 3 }), "Separate with commas.")
  ];

  openEditor({
    eyebrow: isNew ? "New role" : "Edit role",
    title: isNew ? "Add a role" : draft.role || "Edit role",
    fields,
    draft,
    saveLabel: isNew ? "Add role" : "Save role",
    onSave: () => {
      if (!draft.role.trim()) {
        toast("Please enter the role title.", "error");
        return false;
      }
      if (isNew) state.content.experience.push(draft);
      else state.content.experience[index] = draft;
      refreshDirty();
      renderSection();
      toast("Experience updated. Press “Save changes” to publish.");
      return true;
    }
  });
}

/* --------------------------------------------------------------------------
   Section: Education
   -------------------------------------------------------------------------- */
function buildEducation() {
  const items = state.content.education;
  const rows = items.map((item, index) =>
    itemRow({
      index,
      title: item.degree,
      meta: [item.school, item.period].filter(Boolean).join(" · ") || "Add school and years",
      onEdit: () => openEducationEditor(index),
      onUp: index > 0 ? () => moveItem(items, index, -1) : null,
      onDown: index < items.length - 1 ? () => moveItem(items, index, 1) : null,
      onDelete: () => deleteItem("education", index, item.degree)
    })
  );

  return [
    pageHead("Education", "Qualifications shown at the bottom of the Experience section."),
    card({
      title: "Qualifications",
      description: `${items.length} ${items.length === 1 ? "entry" : "entries"}.`,
      actions: [h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => openEducationEditor(null) }, icon("plus"), "Add education")],
      children: [items.length ? h("div", { class: "item-list" }, rows) : emptyState("No education yet", "Add your degree or certification.")]
    })
  ];
}

function openEducationEditor(index) {
  const isNew = index === null;
  const draft = isNew ? { degree: "", school: "", period: "", details: "" } : structuredClone(state.content.education[index]);

  const fields = [
    field("Degree / qualification", textCtl(draft, "degree", { placeholder: "BS Computer Science" })),
    h(
      "div",
      { class: "grid-2" },
      field("Institution", textCtl(draft, "school", { placeholder: "University of Gujrat" })),
      field("Years", textCtl(draft, "period", { placeholder: "2019 — 2023" }))
    ),
    field("Details", textareaCtl(draft, "details", { placeholder: "Coursework, honours, or a short note", short: true }))
  ];

  openEditor({
    eyebrow: isNew ? "New qualification" : "Edit qualification",
    title: isNew ? "Add education" : draft.degree || "Edit education",
    fields,
    draft,
    saveLabel: isNew ? "Add education" : "Save education",
    onSave: () => {
      if (!draft.degree.trim()) {
        toast("Please enter the degree or qualification.", "error");
        return false;
      }
      if (isNew) state.content.education.push(draft);
      else state.content.education[index] = draft;
      refreshDirty();
      renderSection();
      toast("Education updated. Press “Save changes” to publish.");
      return true;
    }
  });
}

/* --------------------------------------------------------------------------
   Section: Section headings (page copy)
   -------------------------------------------------------------------------- */
function buildCopy() {
  const root = state.content;
  return [
    pageHead("Section headings", "The labels, headings, and intros that frame each part of the page."),
    card({
      title: "Selected work",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Label", textCtl(root, "sections.work.label", { placeholder: "Selected work" })),
          field("Heading", textCtl(root, "sections.work.title", { placeholder: "Three builds. Real production outcomes." }))
        ),
        field("Intro", textareaCtl(root, "sections.work.intro", { placeholder: "One or two lines introducing the work", short: true }))
      ]
    }),
    card({
      title: "More from the lab",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Label", textCtl(root, "sections.lab.label", { placeholder: "More from the lab" })),
          field("Heading", textCtl(root, "sections.lab.title", { placeholder: "Smaller experiments, same curiosity." }))
        ),
        field("Intro", textareaCtl(root, "sections.lab.intro", { placeholder: "One line about side projects", short: true })),
        h(
          "div",
          { class: "grid-2" },
          field("Link label", textCtl(root, "sections.lab.linkLabel", { placeholder: "Explore GitHub" })),
          field("Link URL", textCtl(root, "sections.lab.linkUrl", { placeholder: "https://github.com/mtalha7262", type: "url" }))
        )
      ]
    }),
    card({
      title: "Experience",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Label", textCtl(root, "sections.experience.label", { placeholder: "Experience" })),
          field("Heading", textCtl(root, "sections.experience.title", { placeholder: "A track record of shipping." }))
        ),
        field("Intro", textareaCtl(root, "sections.experience.intro", { placeholder: "One line about your track record", short: true }))
      ]
    }),
    card({
      title: "Skills & stack",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Label", textCtl(root, "sections.stack.label", { placeholder: "Skills & stack" })),
          field("Heading", textCtl(root, "sections.stack.title", { placeholder: "The toolkit behind the shipping." }))
        ),
        field("Intro", textareaCtl(root, "sections.stack.intro", { placeholder: "One or two lines about your toolkit", short: true })),
        h(
          "div",
          { class: "grid-2" },
          field("Spoken languages heading", textCtl(root, "sections.stack.languagesTitle", { placeholder: "Languages I speak" })),
          field("Also-fluent heading", textCtl(root, "sections.stack.alsoTitle", { placeholder: "Also fluent in" }))
        ),
        field("Also fluent in", linesCtl(root, "sections.stack.also", { placeholder: "One item per line", rows: 4 }), "One item per line.")
      ]
    }),
    card({
      title: "Beyond the core (Focus areas)",
      description: "The light-touch section for Data Science and Full Stack Development. Edit the cards themselves under Focus areas.",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Label", textCtl(root, "sections.focus.label", { placeholder: "Beyond the core" })),
          field("Heading", textCtl(root, "sections.focus.title", { placeholder: "Data science depth. Full-stack range." }))
        ),
        field("Intro", textareaCtl(root, "sections.focus.intro", { placeholder: "One or two lines framing these supporting capabilities", short: true })),
        h(
          "button",
          { type: "button", class: "btn btn-ghost btn-sm", onclick: () => selectSection("focus") },
          icon("edit"),
          "Edit focus area cards"
        )
      ]
    }),
    card({
      title: "Contact",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Label", textCtl(root, "sections.contact.label", { placeholder: "Contact" })),
          field("Heading", textCtl(root, "sections.contact.title", { placeholder: "Have a hard AI problem? Let’s ship it." }))
        ),
        field("Intro", textareaCtl(root, "sections.contact.intro", { placeholder: "Invite people to get in touch", short: true }))
      ]
    }),
    card({
      title: "Footer",
      children: [field("Footer note", textCtl(root, "sections.footer.note", { placeholder: "Built with intent. Deployed on Vercel." }))]
    })
  ];
}

/* --------------------------------------------------------------------------
   Section: Contact & socials
   -------------------------------------------------------------------------- */
function buildContact() {
  const root = state.content;
  return [
    pageHead("Contact & socials", "How people reach you — shown in the contact section, the footer, and the contact links."),
    card({
      title: "Contact details",
      children: [
        h(
          "div",
          { class: "grid-2" },
          field("Email", textCtl(root, "profile.email", { placeholder: "tssbetalha@gmail.com", type: "email" })),
          field("Phone", textCtl(root, "profile.phone", { placeholder: "+92 316 7262057", type: "tel" }))
        ),
        field("Location", textCtl(root, "profile.location", { placeholder: "Lahore, Punjab, Pakistan" }))
      ]
    }),
    card({
      title: "Social links",
      description: "Shown in the contact section and the footer. Leave a label empty to hide a link.",
      children: [
        repeatList(root, {
          listPath: "profile.socials",
          fields: [
            { key: "label", placeholder: "LinkedIn" },
            { key: "url", placeholder: "https://www.linkedin.com/in/…", type: "url" }
          ],
          addLabel: "Add social link",
          factory: () => ({ label: "", url: "" })
        })
      ]
    })
  ];
}

/* --------------------------------------------------------------------------
   Section registry + rendering
   -------------------------------------------------------------------------- */
const SECTIONS = {
  profile: buildProfile,
  about: buildAbout,
  projects: buildProjects,
  lab: buildLab,
  skills: buildSkills,
  focus: buildFocus,
  languages: buildLanguages,
  experience: buildExperience,
  education: buildEducation,
  copy: buildCopy,
  contact: buildContact
};

function renderSection() {
  if (!state.content) return;
  const builder = SECTIONS[state.section] || buildProfile;
  editor.replaceChildren(...builder());
  updateCounts();
  refreshDirty();
}

function updateCounts() {
  $$("[data-count-for]").forEach((el) => {
    const value = state.content ? state.content[el.dataset.countFor] : null;
    el.textContent = Array.isArray(value) ? String(value.length) : "";
  });
}

function selectSection(section) {
  if (!SECTIONS[section]) return;
  state.section = section;
  $$(".nav-item", sideNav).forEach((item) => item.classList.toggle("is-active", item.dataset.section === section));
  closeMobileNav();
  renderSection();
  window.scrollTo({ top: 0, behavior: "auto" });
}

/* --------------------------------------------------------------------------
   Modal editor
   -------------------------------------------------------------------------- */
function openEditor({ eyebrow, title, fields, draft, onSave, saveLabel }) {
  modal.draft = draft;
  modal.onSave = onSave;
  modal.eyebrow.textContent = eyebrow;
  modal.title.textContent = title;
  modal.body.replaceChildren(...fields);
  modal.save.textContent = saveLabel || "Save";
  if (!modal.dialog.open) modal.dialog.showModal();
  window.requestAnimationFrame(() => {
    const first = modal.body.querySelector('input[type="text"], textarea');
    first?.focus();
  });
}

function closeEditor() {
  if (modal.dialog.open) modal.dialog.close();
}

modal.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!modal.onSave) return;
  const result = modal.onSave(modal.draft);
  if (result !== false) closeEditor();
});

$("#editDialogClose").addEventListener("click", closeEditor);
$("#editDialogCancel").addEventListener("click", closeEditor);
modal.dialog.addEventListener("close", () => {
  modal.draft = null;
  modal.onSave = null;
});

modal.dialog.addEventListener("click", (event) => {
  if (event.target === modal.dialog) closeEditor();
});

/* --------------------------------------------------------------------------
   Confirm dialog
   -------------------------------------------------------------------------- */
function confirmDialog({ title, message, okLabel = "Delete" }) {
  return new Promise((resolve) => {
    $("#confirmTitle").textContent = title;
    $("#confirmMessage").textContent = message;
    const ok = $("#confirmOk");
    const cancel = $("#confirmCancel");
    ok.textContent = okLabel;

    let result = false;
    const cleanup = () => {
      ok.removeEventListener("click", onOk);
      cancel.removeEventListener("click", onCancel);
      confirmEl.removeEventListener("close", onClose);
      confirmEl.removeEventListener("click", onBackdrop);
    };
    const onOk = () => {
      result = true;
      confirmEl.close();
    };
    const onCancel = () => confirmEl.close();
    const onClose = () => {
      cleanup();
      resolve(result);
    };
    const onBackdrop = (event) => {
      if (event.target === confirmEl) confirmEl.close();
    };

    ok.addEventListener("click", onOk);
    cancel.addEventListener("click", onCancel);
    confirmEl.addEventListener("close", onClose);
    confirmEl.addEventListener("click", onBackdrop);
    confirmEl.showModal();
    cancel.focus();
  });
}

/* --------------------------------------------------------------------------
   Bound inputs
   -------------------------------------------------------------------------- */
function applyBoundInput(el) {
  if (!(el instanceof HTMLElement)) return;
  // Inputs inside the open editor modal bind to the draft, not the saved content.
  const inModal = Boolean(modal.body?.contains(el));
  const root = inModal ? modal.draft : state.content;
  if (!root) return;

  if (el.dataset.bind) {
    const value = el.dataset.type === "checkbox" ? Boolean(el.checked) : el.value;
    setPath(root, el.dataset.bind, value);
    refreshDirty();
  } else if (el.dataset.lines) {
    const mode = el.dataset.mode || "newline";
    const value =
      mode === "comma"
        ? el.value
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
        : el.value
            .split(/\r?\n/)
            .map((part) => part.trim())
            .filter(Boolean);
    setPath(root, el.dataset.lines, value);
    refreshDirty();
  }
}

document.addEventListener("input", (event) => applyBoundInput(event.target));
document.addEventListener("change", (event) => {
  if (event.target instanceof HTMLElement && event.target.dataset.type === "checkbox") applyBoundInput(event.target);
});

/* --------------------------------------------------------------------------
   Dirty tracking + saving
   -------------------------------------------------------------------------- */
function isDirty() {
  if (!state.content) return false;
  return JSON.stringify(state.content) !== state.savedSnapshot;
}

function setSaveState(mode) {
  saveState.dataset.state = mode;
  saveState.textContent =
    {
      saved: "All changes saved",
      dirty: "Unsaved changes",
      saving: "Saving…",
      error: "Save failed — try again"
    }[mode] || "";
}

function refreshDirty() {
  if (!state.content) return;
  const dirty = isDirty();
  saveBtn.disabled = !dirty || state.saving;
  if (!state.saving) setSaveState(dirty ? "dirty" : "saved");
}

async function save() {
  if (state.saving || !state.content) return;
  state.saving = true;
  saveBtn.disabled = true;
  setSaveState("saving");

  try {
    const response = await fetch("/api/content", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: state.content })
    });

    if (response.status === 401) {
      handleSessionExpired();
      return;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not save your changes.");

    state.content = data.content;
    state.savedSnapshot = JSON.stringify(state.content);
    renderSection();
    toast("Changes saved — your site is up to date.");
  } catch (error) {
    setSaveState("error");
    toast(error?.message || "Could not save your changes. Please try again.", "error");
  } finally {
    state.saving = false;
    refreshDirty();
  }
}

saveBtn.addEventListener("click", save);

window.addEventListener("beforeunload", (event) => {
  if (state.content && isDirty()) {
    event.preventDefault();
    event.returnValue = "";
  }
});

/* --------------------------------------------------------------------------
   Image preparation (resize + compress in the browser before upload)
   -------------------------------------------------------------------------- */

function loadImageSource(file) {
  if ("createImageBitmap" in window) {
    return createImageBitmap(file).catch(() => loadImageElement(file));
  }
  return loadImageElement(file);
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That image could not be read."));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));
}

async function prepareImage(file) {
  if (!file || !file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
  if (!allowed.includes(file.type)) throw new Error("Use a JPG, PNG, WebP, GIF, or AVIF image.");
  if (file.size > 20 * 1024 * 1024) throw new Error("That image is larger than 20 MB. Please choose a smaller one.");
  if (file.type === "image/gif" && file.size <= 3.2 * 1024 * 1024) return file;

  const source = await loadImageSource(file);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  if (typeof source.close === "function") source.close();

  let quality = 0.86;
  let blob = await canvasToBlob(canvas, "image/webp", quality);
  if (!blob || blob.type !== "image/webp") blob = await canvasToBlob(canvas, "image/jpeg", quality);
  if (!blob) throw new Error("That image could not be processed.");

  while (blob.size > 3.4 * 1024 * 1024 && quality > 0.5) {
    quality -= 0.1;
    blob = await canvasToBlob(canvas, blob.type, quality);
  }
  if (blob.size > 4 * 1024 * 1024) {
    throw new Error("That image is still too large after optimisation. Please use a smaller file.");
  }
  return blob;
}

/* --------------------------------------------------------------------------
   Auth + boot
   -------------------------------------------------------------------------- */
function showLogin({ configured = true, message = "" } = {}) {
  appView.hidden = true;
  loginView.hidden = false;
  loginError.hidden = !message;
  if (message) loginErrorText.textContent = message;
  loginHelp.hidden = configured !== false;
  loginSubmit.disabled = configured === false;
  if (configured !== false) window.setTimeout(() => loginPassword.focus(), 40);
}

function handleSessionExpired() {
  state.content = null;
  state.savedSnapshot = "";
  state.session = null;
  closeMobileNav();
  if (modal.dialog.open) modal.dialog.close();
  showLogin({ configured: true, message: "Your session has expired. Please sign in again." });
}

async function loadContent() {
  editor.replaceChildren(h("div", { class: "loading-state" }, h("span", { class: "spinner" }), "Loading your content…"));
  const response = await fetch("/api/content", { credentials: "same-origin" });
  if (!response.ok) throw new Error("Could not load your content.");
  const data = await response.json();
  state.content = data.content;
  state.savedSnapshot = JSON.stringify(data.content);
  state.section = "profile";
  $$(".nav-item", sideNav).forEach((item) => item.classList.toggle("is-active", item.dataset.section === "profile"));
  renderSection();
}

async function enterApp(session) {
  state.session = session;
  loginView.hidden = true;
  appView.hidden = false;
  storageBadge.textContent = session.storage === "blob" ? "Vercel Blob" : "Local files";
  storageBadge.title =
    session.storage === "blob"
      ? "Content is stored in your Vercel Blob store and served to the live site. Videos and PDFs upload straight to Blob."
      : "Local development: content is stored in .data/content.json and uploads in ./uploads. Connect a Vercel Blob store for production — that is what unlocks videos and PDFs above 4 MB.";
  try {
    await loadContent();
  } catch (error) {
    editor.replaceChildren(emptyState("Could not load content", error?.message || "Reload the page to try again."));
  }
}

async function boot() {
  try {
    const response = await fetch("/api/auth/session", { credentials: "same-origin" });
    const data = await response.json();
    if (data.authenticated) await enterApp(data);
    else showLogin({ configured: data.configured });
  } catch {
    showLogin({ configured: true, message: "Could not reach the server. Check your connection and reload." });
  }
}

/* Login form */
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = loginPassword.value;
  if (!password) {
    loginError.hidden = false;
    loginErrorText.textContent = "Please enter your password.";
    loginPassword.focus();
    return;
  }

  loginError.hidden = true;
  loginSubmit.disabled = true;
  loginSubmit.querySelector(".btn-label").textContent = "Signing in…";

  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      loginError.hidden = false;
      loginErrorText.textContent = data.error || "Sign in failed. Please try again.";
      loginPassword.select();
      return;
    }

    loginPassword.value = "";
    const session = await fetch("/api/auth/session", { credentials: "same-origin" }).then((r) => r.json());
    await enterApp(session);
  } catch {
    loginError.hidden = false;
    loginErrorText.textContent = "Could not reach the server. Check your connection and try again.";
  } finally {
    loginSubmit.disabled = false;
    loginSubmit.querySelector(".btn-label").textContent = "Sign in";
  }
});

togglePassword.addEventListener("click", () => {
  const show = loginPassword.type === "password";
  loginPassword.type = show ? "text" : "password";
  togglePassword.setAttribute("aria-pressed", String(show));
  togglePassword.setAttribute("aria-label", show ? "Hide password" : "Show password");
  togglePassword.replaceChildren(icon(show ? "eye-off" : "eye"));
  loginPassword.focus();
});

logoutBtn.addEventListener("click", async () => {
  if (isDirty()) {
    const ok = await confirmDialog({
      title: "Sign out with unsaved changes?",
      message: "You have changes that haven’t been saved. They will be lost if you sign out now.",
      okLabel: "Sign out"
    });
    if (!ok) return;
  }
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  } catch {
    /* ignore */
  }
  state.content = null;
  state.savedSnapshot = "";
  state.session = null;
  closeMobileNav();
  showLogin({ configured: true });
});

/* Navigation */
sideNav.addEventListener("click", (event) => {
  const button = event.target.closest(".nav-item");
  if (!button) return;
  selectSection(button.dataset.section);
});

function closeMobileNav() {
  appView.classList.remove("nav-open");
  menuToggle.setAttribute("aria-expanded", "false");
}

menuToggle.addEventListener("click", () => {
  const open = !appView.classList.contains("nav-open");
  appView.classList.toggle("nav-open", open);
  menuToggle.setAttribute("aria-expanded", String(open));
});

appView.addEventListener("click", (event) => {
  if (appView.classList.contains("nav-open") && event.target === appView) closeMobileNav();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && appView.classList.contains("nav-open")) {
    closeMobileNav();
    menuToggle.focus();
  }
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 960) closeMobileNav();
});

boot();
