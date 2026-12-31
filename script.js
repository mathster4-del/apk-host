/**
 * Garvit Gupta APK Hub — Pure Vanilla JavaScript client
 * Loads apps.json, renders deterministic app icon cards, supports live search,
 * sorting, direct APK downloads, link copying, and About modal.
 */

const MANIFEST_URL = "./apps.json";

const ICON_PALETTES = [
  "linear-gradient(135deg, #0d9488 0%, #0f766e 100%)",
  "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
  "linear-gradient(135deg, #059669 0%, #047857 100%)",
  "linear-gradient(135deg, #d97706 0%, #b45309 100%)",
  "linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)",
  "linear-gradient(135deg, #be185d 0%, #9d174d 100%)",
  "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
  "linear-gradient(135deg, #65a30d 0%, #4d7c0f 100%)",
];

const state = {
  apps: [],
  query: "",
  sortBy: "newest",
  loadError: null,
  loaded: false,
};

const els = {
  heroMeta: document.getElementById("hero-meta"),
  searchInput: document.getElementById("search-input"),
  searchClear: document.getElementById("search-clear"),
  sortSelect: document.getElementById("sort-select"),
  resultCount: document.getElementById("result-count"),
  appGrid: document.getElementById("app-grid"),
  statePanel: document.getElementById("state-panel"),
  stateTitle: document.getElementById("state-title"),
  stateMessage: document.getElementById("state-message"),
  stateAction: document.getElementById("state-action"),
  aboutModal: document.getElementById("about-modal"),
  openAboutBtn: document.getElementById("open-about-btn"),
  footerAboutBtn: document.getElementById("footer-about-btn"),
  closeAboutBtn: document.getElementById("close-about-btn"),
  modalDoneBtn: document.getElementById("modal-done-btn"),
  toast: document.getElementById("toast"),
};

let toastTimer = null;
let lastFocusedElement = null;

/* --------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function getInitials(name) {
  const words = String(name || "A")
    .trim()
    .split(/[\s\-_]+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return String(words[0] || "AP").slice(0, 2).toUpperCase();
}

function getIconGradient(name) {
  return ICON_PALETTES[hashString(String(name || "")) % ICON_PALETTES.length];
}

function parseSizeToBytes(sizeValue, fallbackBytes) {
  if (typeof fallbackBytes === "number" && Number.isFinite(fallbackBytes) && fallbackBytes >= 0) {
    return fallbackBytes;
  }
  const match = String(sizeValue || "")
    .trim()
    .match(/^([\d.,]+)\s*(b|kb|mb|gb)?$/i);
  if (!match) return 0;
  const num = parseFloat(match[1].replace(/,/g, ""));
  if (Number.isNaN(num)) return 0;
  const unit = (match[2] || "mb").toLowerCase();
  const multipliers = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 };
  return num * (multipliers[unit] || 1);
}

function formatTotalSize(bytes) {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const parsed = new Date(dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function sanitizeDownloadUrl(rawUrl, filename) {
  const candidate = String(rawUrl || (filename ? `./apks/${encodeURIComponent(filename)}` : "")).trim();
  if (!candidate) return "";
  if (candidate.startsWith("./") || candidate.startsWith("../") || candidate.startsWith("/")) {
    return candidate;
  }
  try {
    const parsed = new URL(candidate, window.location.href);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function showToast(message) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.hidden = false;
  if (toastTimer) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 3200);
}

function createSvgIcon(pathData, viewBox = "0 0 20 20", size = 18) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");

  const paths = Array.isArray(pathData) ? pathData : [pathData];
  paths.forEach((attrs) => {
    const path = document.createElementNS(ns, "path");
    Object.entries(attrs).forEach(([key, value]) => path.setAttribute(key, value));
    svg.appendChild(path);
  });
  return svg;
}

/* --------------------------------------------------------------------------
   Normalization, Filtering, and Sorting
   -------------------------------------------------------------------------- */

function normalizeApps(payload) {
  const rawList = Array.isArray(payload)
    ? payload
    : payload && Array.isArray(payload.apps)
      ? payload.apps
      : [];

  return rawList
    .filter((item) => item && typeof item === "object" && (item.name || item.filename))
    .map((item) => {
      const filename = String(item.filename || "");
      const name = String(item.name || filename.replace(/\.apk$/i, "") || "Untitled App");
      const sizeBytes = parseSizeToBytes(item.size, item.sizeBytes);
      const size = item.size ? String(item.size) : formatTotalSize(sizeBytes);
      const downloadUrl = sanitizeDownloadUrl(item.downloadUrl, filename);
      const lastUpdated = item.lastUpdated ? String(item.lastUpdated) : "";
      const version = item.version ? String(item.version) : "";
      const timestamp = lastUpdated ? Date.parse(lastUpdated) || 0 : 0;

      return {
        name,
        filename,
        size,
        sizeBytes,
        downloadUrl,
        lastUpdated,
        timestamp,
        version,
      };
    });
}

function getFilteredApps() {
  const q = state.query.trim().toLowerCase();
  const filtered = q
    ? state.apps.filter(
        (app) =>
          app.name.toLowerCase().includes(q) ||
          app.filename.toLowerCase().includes(q) ||
          app.version.toLowerCase().includes(q),
      )
    : [...state.apps];

  switch (state.sortBy) {
    case "name":
      filtered.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      break;
    case "size-desc":
      filtered.sort((a, b) => b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name));
      break;
    case "size-asc":
      filtered.sort((a, b) => a.sizeBytes - b.sizeBytes || a.name.localeCompare(b.name));
      break;
    case "newest":
    default:
      filtered.sort((a, b) => b.timestamp - a.timestamp || a.name.localeCompare(b.name));
      break;
  }

  return filtered;
}

/* --------------------------------------------------------------------------
   Rendering
   -------------------------------------------------------------------------- */

function renderHeroMeta() {
  els.heroMeta.replaceChildren();

  if (state.loadError) {
    const span = document.createElement("span");
    span.textContent = "Unable to load catalog";
    els.heroMeta.appendChild(span);
    return;
  }

  const count = state.apps.length;
  const totalBytes = state.apps.reduce((sum, app) => sum + app.sizeBytes, 0);
  const latest = state.apps.reduce(
    (best, app) => (app.timestamp > best.timestamp ? app : best),
    { timestamp: 0, lastUpdated: "" },
  );

  const parts = [`${count} ${count === 1 ? "app" : "apps"}`];
  if (count > 0 && totalBytes > 0) {
    parts.push(`${formatTotalSize(totalBytes)} total`);
  }
  if (latest.lastUpdated) {
    parts.push(`Updated ${formatDate(latest.lastUpdated)}`);
  }

  parts.forEach((text, index) => {
    if (index > 0) {
      const sep = document.createElement("span");
      sep.className = "sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "·";
      els.heroMeta.appendChild(sep);
    }
    const item = document.createElement("span");
    item.textContent = text;
    els.heroMeta.appendChild(item);
  });
}

function showState({ title, message, actionLabel, onAction }) {
  els.appGrid.hidden = true;
  els.appGrid.replaceChildren();
  els.statePanel.hidden = false;
  els.stateTitle.textContent = title;
  els.stateMessage.textContent = message;

  if (actionLabel && typeof onAction === "function") {
    els.stateAction.textContent = actionLabel;
    els.stateAction.hidden = false;
    els.stateAction.onclick = onAction;
  } else {
    els.stateAction.hidden = true;
    els.stateAction.onclick = null;
  }
}

async function handleDownloadClick(event, app) {
  if (!app.downloadUrl) {
    event.preventDefault();
    showToast("Download URL is missing for this app.");
    return;
  }

  // Only run a quick availability check on local relative APK links so sample
  // entries give a friendly message instead of opening a 404 page.
  const isLocalApk = app.downloadUrl.startsWith("./apks/");
  if (!isLocalApk) return;

  event.preventDefault();
  try {
    const response = await fetch(app.downloadUrl, { method: "HEAD" });
    if (!response.ok) {
      showToast(`${app.filename || app.name} isn't uploaded to apks/ yet.`);
      return;
    }
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    // Vite dev server returns index.html with 200 OK for missing routes (SPA fallback).
    if (contentType.includes("text/html")) {
      showToast(`Upload ${app.filename || app.name} to the apks/ folder to enable direct download.`);
      return;
    }

    const link = document.createElement("a");
    link.href = app.downloadUrl;
    link.setAttribute("download", app.filename || `${app.name}.apk`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast(`Downloading ${app.name}...`);
  } catch {
    showToast(`Could not reach ${app.filename || app.name}.`);
  }
}

async function handleCopyLink(button, app) {
  const absoluteUrl = new URL(app.downloadUrl, window.location.href).href;
  try {
    await navigator.clipboard.writeText(absoluteUrl);
  } catch {
    const helper = document.createElement("textarea");
    helper.value = absoluteUrl;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }

  button.classList.add("copied");
  showToast(`Copied download link for ${app.name}.`);
  window.setTimeout(() => {
    button.classList.remove("copied");
  }, 1600);
}

function buildAppCard(app) {
  const card = document.createElement("article");
  card.className = "app-card";
  card.setAttribute("role", "listitem");

  // Header: Icon + Name + Size Badge + Meta line
  const header = document.createElement("div");
  header.className = "card-header";

  const icon = document.createElement("div");
  icon.className = "app-icon";
  icon.style.background = getIconGradient(app.name);
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = getInitials(app.name);

  const titleGroup = document.createElement("div");
  titleGroup.className = "card-title-group";

  const titleRow = document.createElement("div");
  titleRow.className = "card-title-row";

  const title = document.createElement("h3");
  title.className = "app-name";
  title.textContent = app.name;

  const sizeBadge = document.createElement("span");
  sizeBadge.className = "size-badge";
  sizeBadge.textContent = app.size;

  titleRow.append(title, sizeBadge);

  const meta = document.createElement("p");
  meta.className = "app-meta";
  const metaParts = [];
  if (app.version) {
    metaParts.push(app.version.startsWith("v") ? app.version : `v${app.version}`);
  }
  if (app.lastUpdated) {
    metaParts.push(`Updated ${formatDate(app.lastUpdated)}`);
  }
  meta.textContent = metaParts.length > 0 ? metaParts.join(" · ") : "Android APK";

  titleGroup.append(titleRow, meta);
  header.append(icon, titleGroup);

  // Filename strip
  const filename = document.createElement("p");
  filename.className = "app-filename";
  filename.title = app.filename;
  filename.textContent = app.filename || "package.apk";

  // Actions: Direct Download + Copy Link
  const actions = document.createElement("div");
  actions.className = "card-actions";

  const downloadLink = document.createElement("a");
  downloadLink.className = "btn-download";
  downloadLink.href = app.downloadUrl || "#";
  if (app.filename) {
    downloadLink.setAttribute("download", app.filename);
  }
  downloadLink.appendChild(
    createSvgIcon([
      {
        d: "M10 3.5v9m0 0-3.5-3.5M10 12.5l3.5-3.5M4 15.5h12",
        stroke: "currentColor",
        "stroke-width": "1.9",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      },
    ]),
  );
  const label = document.createElement("span");
  label.textContent = "Download APK";
  downloadLink.appendChild(label);
  downloadLink.addEventListener("click", (event) => handleDownloadClick(event, app));

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "btn-copy";
  copyBtn.setAttribute("aria-label", `Copy download link for ${app.name}`);
  copyBtn.title = "Copy direct download link";
  copyBtn.appendChild(
    createSvgIcon([
      {
        d: "M8.5 11.5a3.5 3.5 0 0 0 4.95 0l2.12-2.12a3.5 3.5 0 0 0-4.95-4.95L9.4 5.64",
        stroke: "currentColor",
        "stroke-width": "1.7",
        "stroke-linecap": "round",
      },
      {
        d: "M11.5 8.5a3.5 3.5 0 0 0-4.95 0l-2.12 2.12a3.5 3.5 0 0 0 4.95 4.95l1.22-1.22",
        stroke: "currentColor",
        "stroke-width": "1.7",
        "stroke-linecap": "round",
      },
    ]),
  );
  copyBtn.addEventListener("click", () => handleCopyLink(copyBtn, app));

  actions.append(downloadLink, copyBtn);
  card.append(header, filename, actions);
  return card;
}

function renderCatalog() {
  if (!state.loaded) return;
  renderHeroMeta();

  if (state.loadError) {
    els.resultCount.textContent = "";
    showState({
      title: "Couldn't load the app list",
      message: "Check that apps.json exists in the site root or build folder and try again.",
      actionLabel: "Retry",
      onAction: () => loadManifest(),
    });
    return;
  }

  if (state.apps.length === 0) {
    els.resultCount.textContent = "0 apps";
    showState({
      title: "No APKs found yet",
      message:
        "Upload an .apk file into the apks/ folder on GitHub and commit. GitHub Actions will automatically populate apps.json and sync build/.",
    });
    return;
  }

  const filtered = getFilteredApps();
  els.resultCount.textContent =
    filtered.length === state.apps.length
      ? `${state.apps.length} ${state.apps.length === 1 ? "app" : "apps"}`
      : `Showing ${filtered.length} of ${state.apps.length}`;

  if (filtered.length === 0) {
    showState({
      title: "No matching apps",
      message: `No APKs matched "${state.query.trim()}". Try a different name or filename.`,
      actionLabel: "Clear search",
      onAction: () => {
        state.query = "";
        els.searchInput.value = "";
        els.searchClear.hidden = true;
        els.searchInput.focus();
        renderCatalog();
      },
    });
    return;
  }

  els.statePanel.hidden = true;
  els.appGrid.hidden = false;
  const fragment = document.createDocumentFragment();
  filtered.forEach((app) => fragment.appendChild(buildAppCard(app)));
  els.appGrid.replaceChildren(fragment);
}

/* --------------------------------------------------------------------------
   Data Loading
   -------------------------------------------------------------------------- */

async function loadManifest() {
  state.loadError = null;
  try {
    const response = await fetch(MANIFEST_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = await response.json();
    state.apps = normalizeApps(payload);
  } catch (err) {
    state.loadError = err instanceof Error ? err.message : "Fetch failed";
    state.apps = [];
  } finally {
    state.loaded = true;
    renderCatalog();
  }
}

/* --------------------------------------------------------------------------
   Modal Controls
   -------------------------------------------------------------------------- */

function openAboutModal() {
  if (!els.aboutModal) return;
  lastFocusedElement = document.activeElement;
  els.aboutModal.hidden = false;
  els.closeAboutBtn?.focus();
}

function closeAboutModal() {
  if (!els.aboutModal || els.aboutModal.hidden) return;
  els.aboutModal.hidden = true;
  if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
    lastFocusedElement.focus();
  }
}

/* --------------------------------------------------------------------------
   Event Listeners
   -------------------------------------------------------------------------- */

function bindEvents() {
  els.searchInput?.addEventListener("input", (event) => {
    state.query = event.target.value;
    els.searchClear.hidden = state.query.length === 0;
    renderCatalog();
  });

  els.searchClear?.addEventListener("click", () => {
    state.query = "";
    els.searchInput.value = "";
    els.searchClear.hidden = true;
    els.searchInput.focus();
    renderCatalog();
  });

  els.sortSelect?.addEventListener("change", (event) => {
    state.sortBy = event.target.value;
    renderCatalog();
  });

  els.openAboutBtn?.addEventListener("click", openAboutModal);
  els.footerAboutBtn?.addEventListener("click", openAboutModal);
  els.closeAboutBtn?.addEventListener("click", closeAboutModal);
  els.modalDoneBtn?.addEventListener("click", closeAboutModal);

  els.aboutModal?.addEventListener("click", (event) => {
    if (event.target === els.aboutModal) {
      closeAboutModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeAboutModal();
    } else if (
      event.key === "/" &&
      document.activeElement?.tagName !== "INPUT" &&
      document.activeElement?.tagName !== "TEXTAREA" &&
      els.aboutModal?.hidden
    ) {
      event.preventDefault();
      els.searchInput?.focus();
    }
  });
}

bindEvents();
loadManifest();
