const searchInput = document.getElementById("ref-search");
const sortSelect = document.getElementById("ref-sort");
const filterButtons = Array.from(document.querySelectorAll(".filter-pill"));
const refList = document.getElementById("ref-list");
const cards = Array.from(refList.querySelectorAll(".ref-card"));
const statusEl = document.getElementById("results-status");
const liveStatusEl = document.getElementById("results-live");
const emptyStateEl = document.getElementById("empty-state");
const resetFiltersBtn = document.getElementById("reset-filters-btn");
const copyAllBtn = document.getElementById("copy-all-btn");
const printBtn = document.getElementById("print-btn");
const themeToggleBtn = document.getElementById("theme-toggle");
const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');

let activeFilter = "all";
const feedbackTimers = new WeakMap();
let lastAnnouncement = "";
let statusDebounceTimer = 0;

/* --- Theme Toggle (follows dark-mode-toggle guidance) --- */
function getSystemDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getEffectiveTheme() {
  const current = colorSchemeMeta.content;
  if (current === "light" || current === "dark") return current;
  return getSystemDark() ? "dark" : "light";
}

function applyStoredTheme(value) {
  colorSchemeMeta.content = value === "light" || value === "dark" ? value : "light dark";
}

themeToggleBtn?.addEventListener("click", () => {
  const target = getEffectiveTheme() === "dark" ? "light" : "dark";
  const systemTheme = getSystemDark() ? "dark" : "light";

  if (target === systemTheme) {
    try {
      localStorage.removeItem("color-scheme");
    } catch {}
    applyStoredTheme("light dark");
  } else {
    try {
      localStorage.setItem("color-scheme", target);
    } catch {}
    applyStoredTheme(target);
  }
});

window.addEventListener("storage", (event) => {
  if (event.key === "color-scheme") {
    applyStoredTheme(event.newValue);
  }
});

/* --- Copy Logic (Invoker Commands + Fallback, Async Clipboard + legacyCopy) --- */
function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopy(text);
  }
}

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  clearTimeout(feedbackTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");

  let message = ok ? "Copied" : "Copy failed";
  if (message === lastAnnouncement) message += "\u00A0";
  lastAnnouncement = message;

  if (tip) tip.textContent = "";
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  requestAnimationFrame(() => {
    if (tip) tip.textContent = message;
  });

  feedbackTimers.set(
    button,
    setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      if (tip) tip.textContent = "";
    }, 2000)
  );
}

async function copyTarget(button, target) {
  const text = target.matches("input, textarea")
    ? target.value
    : target.innerText.replace(/\s+/g, " ").trim();
  if (!text) return;
  const ok = await writeClipboard(text);
  reportCopy(button, ok);
}

document.addEventListener(
  "command",
  (event) => {
    if (event.command.startsWith("--copy") && event.target) {
      copyTarget(event.source, event.target);
    }
  },
  true
);

if (!("CommandEvent" in window)) {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    const button = event.target.closest('button[command^="--copy"]');
    if (!button) return;
    const target = document.getElementById(button.getAttribute("commandfor"));
    if (target) copyTarget(button, target);
  });
}

copyAllBtn?.addEventListener("click", async () => {
  const visibleCitations = Array.from(refList.querySelectorAll(".ref-card:not([hidden]) .ref-citation"))
    .map((el) => el.innerText.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (visibleCitations.length === 0) {
    reportCopy(copyAllBtn, false);
    return;
  }

  const ok = await writeClipboard(visibleCitations.join("\n\n"));
  reportCopy(copyAllBtn, ok);
});

printBtn?.addEventListener("click", () => {
  window.print();
});

/* --- Search, Filter, and Sort --- */
function applyFilterAndSort({ announce = true, reorder = true } = {}) {
  const query = searchInput.value.trim().toLowerCase();
  const sortMode = sortSelect.value;

  const sortedCards = [...cards].sort((a, b) => {
    if (sortMode === "newest") {
      return Number(b.dataset.year) - Number(a.dataset.year) ||
        a.dataset.author.localeCompare(b.dataset.author);
    }
    if (sortMode === "oldest") {
      return Number(a.dataset.year) - Number(b.dataset.year) ||
        a.dataset.author.localeCompare(b.dataset.author);
    }
    if (sortMode === "original") {
      return Number(a.dataset.order) - Number(b.dataset.order);
    }
    return a.dataset.author.localeCompare(b.dataset.author) ||
      Number(a.dataset.year) - Number(b.dataset.year);
  });

  let visibleCount = 0;
  for (const card of sortedCards) {
    const matchesCategory = activeFilter === "all" || card.dataset.category === activeFilter;
    const matchesSearch = !query || card.textContent.toLowerCase().includes(query);
    const isVisible = matchesCategory && matchesSearch;
    card.hidden = !isVisible;
    if (isVisible) visibleCount += 1;
    if (reorder) refList.append(card);
  }

  const summaryText = `Showing ${visibleCount} of ${cards.length} references`;
  statusEl.textContent = summaryText;
  emptyStateEl.hidden = visibleCount > 0;

  if (announce && liveStatusEl) {
    clearTimeout(statusDebounceTimer);
    statusDebounceTimer = setTimeout(() => {
      liveStatusEl.textContent = summaryText;
    }, 300);
  }
}

searchInput?.addEventListener("input", () => applyFilterAndSort({ reorder: false }));
sortSelect?.addEventListener("change", () => applyFilterAndSort());

for (const btn of filterButtons) {
  btn.addEventListener("click", () => {
    activeFilter = btn.dataset.filter ?? "all";
    for (const pill of filterButtons) {
      pill.setAttribute("aria-pressed", String(pill === btn));
    }
    applyFilterAndSort({ reorder: false });
  });
}

resetFiltersBtn?.addEventListener("click", () => {
  searchInput.value = "";
  activeFilter = "all";
  sortSelect.value = "alpha";
  for (const pill of filterButtons) {
    pill.setAttribute("aria-pressed", String(pill.dataset.filter === "all"));
  }
  applyFilterAndSort();
  searchInput.focus();
});

applyFilterAndSort({ announce: false, reorder: false });
