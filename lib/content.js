/* ==========================================================================
   Content service: merges stored content over defaults, validates and
   sanitises everything the admin dashboard sends before it is persisted.
   ========================================================================== */

import { defaultContent } from "../shared/default-content.js";
import { readStoredContent, writeStoredContent } from "./storage.js";
import { HttpError } from "./http.js";

export const MAX_CONTENT_BYTES = 400 * 1024;

/* --------------------------------------------------------------------------
   Primitive sanitisers
   -------------------------------------------------------------------------- */

function str(value, max = 400) {
  if (value === null || value === undefined) return "";
  let text = String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (text.length > max) text = text.slice(0, max).trim();
  return text;
}

function longStr(value, max = 4000) {
  return str(value, max);
}

function bool(value) {
  return value === true || value === "true" || value === 1;
}

function int(value, min, max, fallback) {
  const num = Number.parseInt(value, 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function strList(value, { maxItems = 30, maxLength = 160 } = {}) {
  return list(value)
    .map((item) => str(item, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
}

const SAFE_LINK_PROTOCOLS = new Set(["https:", "http:", "mailto:", "tel:"]);

/** Accepts http(s)/mailto/tel links and safe relative paths; rejects the rest. */
export function safeLink(value, max = 600) {
  const raw = str(value, max);
  if (!raw) return "";
  if (/[<>"'`]/.test(raw)) return "";

  // Fragment / relative links.
  if (raw.startsWith("#")) return raw.length <= 80 ? raw : "";

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  if (!hasScheme) {
    if (raw.startsWith("//")) return "";
    // Relative path without scheme (assets/p1/file.pdf, images/profile.png, /uploads/x.png).
    return raw;
  }

  if (/\s/.test(raw)) return "";

  try {
    const url = new URL(raw);
    if (!SAFE_LINK_PROTOCOLS.has(url.protocol.toLowerCase())) return "";
    return url.href;
  } catch {
    return "";
  }
}

/** Media paths: http(s) URLs or relative paths only. */
export function safeAsset(value, max = 600) {
  const link = safeLink(value, max);
  if (!link) return "";
  if (/^(mailto|tel):/i.test(link)) return "";
  return link;
}

function safeEmail(value) {
  const email = str(value, 254);
  if (!email) return "";
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(email) ? email : "";
}

function slugify(value, fallback) {
  const slug = String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || fallback;
}

function uniqueId(base, used) {
  let id = base;
  let counter = 2;
  while (used.has(id)) {
    id = `${base}-${counter}`;
    counter += 1;
  }
  used.add(id);
  return id;
}

/* --------------------------------------------------------------------------
   Merge + sanitise
   -------------------------------------------------------------------------- */

function mergeDefaults(defaults, raw) {
  if (Array.isArray(defaults)) return Array.isArray(raw) ? raw : defaults;
  if (defaults && typeof defaults === "object") {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaults;
    const merged = {};
    for (const key of Object.keys(defaults)) {
      merged[key] = mergeDefaults(defaults[key], raw[key]);
    }
    return merged;
  }
  if (raw === undefined || raw === null) return defaults;
  return raw;
}

function sanitizeSocials(items) {
  return list(items)
    .map((item) => ({ label: str(item?.label, 40), url: safeLink(item?.url, 400) }))
    .filter((item) => item.label && item.url)
    .slice(0, 10);
}

function sanitizeStats(items) {
  return list(items)
    .map((item) => ({ value: str(item?.value, 16), label: str(item?.label, 60) }))
    .filter((item) => item.value && item.label)
    .slice(0, 8);
}

function sanitizeFacts(items) {
  return list(items)
    .map((item) => ({ label: str(item?.label, 40), value: str(item?.value, 160) }))
    .filter((item) => item.label && item.value)
    .slice(0, 10);
}

function sanitizeProject(raw, index, usedIds) {
  const title = str(raw?.title, 80) || `Project ${index + 1}`;
  const id = uniqueId(slugify(raw?.id || title, `project-${index + 1}`), usedIds);

  return {
    id,
    title,
    subtitle: str(raw?.subtitle, 100),
    category: str(raw?.category, 60),
    kicker: str(raw?.kicker, 120),
    tagline: str(raw?.tagline, 200),
    description: longStr(raw?.description, 1200),
    highlights: strList(raw?.highlights, { maxItems: 10, maxLength: 400 }),
    stack: strList(raw?.stack, { maxItems: 16, maxLength: 60 }),
    thumbnail: safeAsset(raw?.thumbnail, 600),
    video: safeAsset(raw?.video, 600),
    duration: str(raw?.duration, 40),
    pdf: safeAsset(raw?.pdf, 600),
    pdfLabel: str(raw?.pdfLabel, 40) || "Feature deck",
    pdfNote: str(raw?.pdfNote, 40),
    link: safeAsset(raw?.link, 600)
  };
}

function sanitizeLabProject(raw, index) {
  const title = str(raw?.title, 80) || `Experiment ${index + 1}`;
  return {
    title,
    category: str(raw?.category, 60),
    description: longStr(raw?.description, 600),
    image: safeAsset(raw?.image, 600),
    url: safeAsset(raw?.url, 600),
    linkLabel: str(raw?.linkLabel, 30) || "View project"
  };
}

function sanitizeSkillGroup(raw, index, usedIds) {
  const title = str(raw?.title, 60) || `Group ${index + 1}`;
  const id = uniqueId(slugify(raw?.id || title, `group-${index + 1}`), usedIds);
  return {
    id,
    title,
    description: longStr(raw?.description, 400),
    items: strList(raw?.items, { maxItems: 40, maxLength: 60 })
  };
}

function sanitizeFocusArea(raw, index, usedIds) {
  const title = str(raw?.title, 60) || `Focus area ${index + 1}`;
  const id = uniqueId(slugify(raw?.id || title, `focus-${index + 1}`), usedIds);
  return {
    id,
    title,
    tagline: str(raw?.tagline, 120),
    description: longStr(raw?.description, 400),
    items: strList(raw?.items, { maxItems: 24, maxLength: 60 })
  };
}

function sanitizeLanguage(raw) {
  return {
    name: str(raw?.name, 60),
    level: str(raw?.level, 80)
  };
}

function sanitizeExperience(raw, index) {
  return {
    role: str(raw?.role, 100) || `Role ${index + 1}`,
    company: str(raw?.company, 120),
    period: str(raw?.period, 60),
    current: bool(raw?.current),
    bullets: strList(raw?.bullets, { maxItems: 12, maxLength: 600 }),
    tags: strList(raw?.tags, { maxItems: 12, maxLength: 40 })
  };
}

function sanitizeEducation(raw, index) {
  return {
    degree: str(raw?.degree, 100) || `Qualification ${index + 1}`,
    school: str(raw?.school, 120),
    period: str(raw?.period, 60),
    details: longStr(raw?.details, 600)
  };
}

/* --------------------------------------------------------------------------
   Legacy content upgrades
   Stored documents from earlier versions keep working; retired copy (such as
   the old "available for freelance" lines) is swapped for the current default.
   -------------------------------------------------------------------------- */
function migrateLegacy(rawDoc) {
  if (!rawDoc || typeof rawDoc !== "object" || Array.isArray(rawDoc)) return {};
  const doc = structuredClone(rawDoc);
  const version = Number(doc.meta?.version) || 1;

  const availability = doc.profile?.availability;
  if (typeof availability === "string" && /freelanc/i.test(availability)) {
    doc.profile.availability = defaultContent.profile.availability;
  }

  const contactIntro = doc.sections?.contact?.intro;
  if (typeof contactIntro === "string" && /freelanc/i.test(contactIntro)) {
    doc.sections.contact.intro = defaultContent.sections.contact.intro;
  }

  // v2 -> v3: the Full Stack area gains Flutter (mobile apps, listed first) and Angular.
  if (version < 3 && Array.isArray(doc.focusAreas)) {
    for (const area of doc.focusAreas) {
      if (!area || typeof area !== "object" || !Array.isArray(area.items)) continue;
      const isFullStack = area.id === "full-stack" || /full[\s-]?stack/i.test(String(area.title || ""));
      if (!isFullStack) continue;
      const items = area.items.map((item) => str(item, 60)).filter(Boolean);
      const hasFlutter = items.some((item) => /^flutter$/i.test(item));
      const hasAngular = items.some((item) => /^angular$/i.test(item));
      const next = [...items];
      if (!hasFlutter) next.unshift("Flutter");
      if (!hasAngular) {
        const reactIndex = next.findIndex((item) => /^react$/i.test(item));
        if (reactIndex >= 0) next.splice(reactIndex + 1, 0, "Angular");
        else next.push("Angular");
      }
      area.items = next;
    }
  }

  // v3 -> v4: media moved out of the repository. Saved documents that still
  // point at the old project paths (assets/…, images/…) would show broken
  // images now that those folders are not deployed; clear them so the site
  // falls back to its placeholders until the file is uploaded to Blob.
  if (version < 4) {
    const isLegacyRepoPath = (value) =>
      typeof value === "string" && /^(?:\.\/)?(?:assets|images)\//i.test(value);

    const clearMedia = (item, keys) => {
      if (!item || typeof item !== "object") return;
      for (const key of keys) {
        if (isLegacyRepoPath(item[key])) item[key] = "";
      }
    };

    clearMedia(doc.profile, ["photo", "resume"]);
    for (const item of Array.isArray(doc.projects) ? doc.projects : []) clearMedia(item, ["thumbnail", "video", "pdf"]);
    for (const item of Array.isArray(doc.labProjects) ? doc.labProjects : []) clearMedia(item, ["image"]);
  }

  return doc;
}

export function normalizeContent(rawDoc) {
  const source = migrateLegacy(rawDoc);
  const merged = mergeDefaults(defaultContent, source);

  const profileIn = merged.profile || {};
  const sectionsIn = merged.sections || {};

  const usedProjectIds = new Set();
  const usedGroupIds = new Set();
  const usedFocusIds = new Set();

  const doc = {
    meta: {
      version: 4,
      updatedAt: str(rawDoc?.meta?.updatedAt, 40) || ""
    },
    profile: {
      name: str(profileIn.name, 80) || defaultContent.profile.name,
      shortName: str(profileIn.shortName, 40) || defaultContent.profile.shortName,
      initials: str(profileIn.initials, 4) || defaultContent.profile.initials,
      role: str(profileIn.role, 100),
      tagline: str(profileIn.tagline, 160),
      intro: longStr(profileIn.intro, 600),
      photo: safeAsset(profileIn.photo, 600),
      photoAlt: str(profileIn.photoAlt, 160),
      availability: str(profileIn.availability, 100),
      location: str(profileIn.location, 100),
      email: safeEmail(profileIn.email),
      phone: str(profileIn.phone, 40),
      resume: safeAsset(profileIn.resume, 600),
      socials: sanitizeSocials(profileIn.socials),
      stats: sanitizeStats(profileIn.stats)
    },
    sections: {
      work: {
        label: str(sectionsIn.work?.label, 40),
        title: str(sectionsIn.work?.title, 160),
        intro: longStr(sectionsIn.work?.intro, 600)
      },
      lab: {
        label: str(sectionsIn.lab?.label, 40),
        title: str(sectionsIn.lab?.title, 160),
        intro: longStr(sectionsIn.lab?.intro, 400),
        linkLabel: str(sectionsIn.lab?.linkLabel, 40),
        linkUrl: safeAsset(sectionsIn.lab?.linkUrl, 600)
      },
      about: {
        label: str(sectionsIn.about?.label, 40),
        title: str(sectionsIn.about?.title, 180),
        paragraphs: strList(sectionsIn.about?.paragraphs, { maxItems: 8, maxLength: 1200 }),
        quote: str(sectionsIn.about?.quote, 200),
        facts: sanitizeFacts(sectionsIn.about?.facts)
      },
      experience: {
        label: str(sectionsIn.experience?.label, 40),
        title: str(sectionsIn.experience?.title, 160),
        intro: longStr(sectionsIn.experience?.intro, 400)
      },
      stack: {
        label: str(sectionsIn.stack?.label, 40),
        title: str(sectionsIn.stack?.title, 160),
        intro: longStr(sectionsIn.stack?.intro, 500),
        languagesTitle: str(sectionsIn.stack?.languagesTitle, 60),
        alsoTitle: str(sectionsIn.stack?.alsoTitle, 60),
        also: strList(sectionsIn.stack?.also, { maxItems: 16, maxLength: 60 })
      },
      focus: {
        label: str(sectionsIn.focus?.label, 40),
        title: str(sectionsIn.focus?.title, 160),
        intro: longStr(sectionsIn.focus?.intro, 500)
      },
      contact: {
        label: str(sectionsIn.contact?.label, 40),
        title: str(sectionsIn.contact?.title, 160),
        intro: longStr(sectionsIn.contact?.intro, 600)
      },
      footer: {
        note: str(sectionsIn.footer?.note, 120)
      }
    },
    projects: list(merged.projects)
      .slice(0, 24)
      .map((item, index) => sanitizeProject(item, index, usedProjectIds)),
    labProjects: list(merged.labProjects).slice(0, 12).map(sanitizeLabProject),
    skillGroups: list(merged.skillGroups)
      .slice(0, 14)
      .map((item, index) => sanitizeSkillGroup(item, index, usedGroupIds)),
    focusAreas: list(merged.focusAreas)
      .slice(0, 6)
      .map((item, index) => sanitizeFocusArea(item, index, usedFocusIds)),
    languages: list(merged.languages)
      .map(sanitizeLanguage)
      .filter((item) => item.name)
      .slice(0, 10),
    experience: list(merged.experience).slice(0, 20).map(sanitizeExperience),
    education: list(merged.education).slice(0, 10).map(sanitizeEducation)
  };

  return doc;
}

/* --------------------------------------------------------------------------
   Public API used by the handlers
   -------------------------------------------------------------------------- */

export async function getContent(req = null) {
  let stored = null;
  try {
    stored = await readStoredContent(req);
  } catch (error) {
    console.error("[content] could not read stored content, serving defaults:", error);
  }
  return normalizeContent(stored || defaultContent);
}

export async function saveContent(input, req = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "Content payload must be a JSON object.");
  }

  const serializedSize = Buffer.byteLength(JSON.stringify(input), "utf8");
  if (serializedSize > MAX_CONTENT_BYTES) {
    throw new HttpError(413, "Content is too large to save. Please shorten long texts.");
  }

  const doc = normalizeContent(input);
  doc.meta.updatedAt = new Date().toISOString();

  const result = await writeStoredContent(doc, req);
  return { content: doc, storage: result.mode };
}

/** Content + a flag telling the dashboard whether a saved override exists. */
export async function getAdminContent(req = null) {
  const stored = await readStoredContent(req).catch(() => null);
  return {
    content: normalizeContent(stored || defaultContent),
    customized: Boolean(stored),
    defaults: normalizeContent(defaultContent)
  };
}

export { defaultContent };
