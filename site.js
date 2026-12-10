// Atomkrieg 1946, the public page: what every page shares (links, the download switch, the menu, release notes).
// Docs/dev/website.md. The front page adds manual.js and home.js; updates.html lists the release notes.

// Downloads are paused for now: every [data-download] is drawn as a disabled "back soon" button. true restores the links.
const DOWNLOAD_OPEN = false;

// Links in one place: fill in a channel and its buttons come alive (empty: dimmed, a data-hide-empty one hidden).
const LINKS = {
  download: "https://curse-of-scully.itch.io/atomkrieg-1946",
  youtube: "https://www.youtube.com/@Atomkrieg1946",
  tiktok: "https://www.tiktok.com/@atomkrieg.1946",
  instagram: "https://www.instagram.com/atomkrieg1946/",
};
const DOWNLOAD_PAUSED = "Downloads are paused for a moment. Follow us for the next release.";

const RELEASES_REPO = "Lawrence-Grintch/Atomkrieg-1946-releases";
const RELEASES_API = `https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=30`;
const RELEASES_PAGE = `https://github.com/${RELEASES_REPO}/releases`;
const CACHE_KEY = "atomkrieg-releases";
const CACHE_MS = 10 * 60 * 1000; // GitHub allows a visitor 60 calls an hour.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

setUpLinks();
setUpDownloads();
setUpMenu();
if (document.getElementById("news-list")) loadNews();
else watchReleaseLine();

/** Builds an element: attrs are set as attributes (class, text, on<event> and dataset are special), kids are
 *  nodes or strings (strings become text, never HTML). */
function el(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) node.append(kid);
  return node;
}

function setUpLinks() {
  for (const link of document.querySelectorAll("[data-social]")) {
    const url = LINKS[link.dataset.social];
    if (url) {
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
    } else if ("hideEmpty" in link.dataset) {
      link.hidden = true;
      link.style.display = "none";
    } else {
      link.classList.add("soon");
      link.title = "Channel coming soon";
    }
  }
}

// Open: every download button goes to the itch page. Paused: greyed like the game's disabled button, no link, not a tab stop.
function setUpDownloads() {
  for (const link of document.querySelectorAll("[data-download]")) {
    const long = link.querySelector(".long"), short = link.querySelector(".short");
    const label = long || link.querySelector("span:last-of-type") || link;
    if (!("label" in link.dataset)) link.dataset.label = label.textContent;
    if (DOWNLOAD_OPEN) {
      link.href = LINKS.download;
      link.target = "_blank";
      link.rel = "noopener";
      link.removeAttribute("aria-disabled");
      link.removeAttribute("role");
      link.removeAttribute("title");
      label.textContent = link.dataset.label;
      if (short) short.textContent = link.dataset.label;
    } else {
      link.removeAttribute("href");
      link.removeAttribute("target");
      link.setAttribute("role", "link");
      link.setAttribute("aria-disabled", "true");
      link.title = DOWNLOAD_PAUSED;
      // The nav's button is short ("Back soon"); the big ones say it in full.
      label.textContent = short ? link.dataset.short || "Back soon" : "Download · back soon";
      if (short) short.textContent = link.dataset.short || "Back soon";
    }
  }
  for (const part of document.querySelectorAll("[data-when]")) part.hidden = (part.dataset.when === "open") !== DOWNLOAD_OPEN;
}

// Phones: the links fold into a menu under the bar.
function setUpMenu() {
  const nav = document.getElementById("nav");
  const toggle = nav && nav.querySelector(".menu-toggle");
  if (!toggle) return;
  const close = () => {
    nav.classList.remove("open");
    toggle.setAttribute("aria-expanded", "false");
  };
  toggle.addEventListener("click", () => {
    const open = !nav.classList.contains("open");
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
  });
  nav.addEventListener("click", (event) => {
    if (event.target.closest(".nav-menu a")) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("open")) {
      close();
      toggle.focus();
    }
  });
}

// ---------- Release notes (public GitHub releases, the ones the game updates from) ----------

// The small version line: fetched only when it comes near the screen, so it never holds up the page.
function watchReleaseLine() {
  const labels = document.querySelectorAll("[data-release]");
  if (!labels.length) return;
  const show = () => fetchReleases().then((releases) => {
    const versions = parseVersions(releases);
    if (versions.length) showRelease(versions[0], releases[0]);
  }).catch(() => {});
  if (!("IntersectionObserver" in window)) {
    window.addEventListener("load", show, { once: true });
    return;
  }
  const watcher = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watcher.disconnect();
    show();
  }, { rootMargin: "600px 0px" });
  labels.forEach((label) => watcher.observe(label));
}

async function loadNews() {
  const list = document.getElementById("news-list");
  try {
    const releases = await fetchReleases();
    const versions = parseVersions(releases);
    if (!versions.length) throw new Error("no releases");
    showRelease(versions[0], releases[0]);
    showNews(list, versions);
  } catch {
    list.replaceChildren(el("p", { class: "muted" }, "The release notes couldn't load right now. ",
      el("a", { href: RELEASES_PAGE, text: "Read them on GitHub" }), "."));
  }
}

async function fetchReleases() {
  const cached = readCache();
  if (cached) return cached;
  const response = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`GitHub ${response.status}`);
  const releases = (await response.json()).filter((r) => !r.draft && !r.prerelease).map(({ tag_name, body, assets }) => ({
    tag_name,
    body,
    assets: (assets || []).map(({ name, size }) => ({ name, size })),
  }));
  writeCache(releases);
  return releases;
}

function readCache() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    return cached && Date.now() - cached.time < CACHE_MS ? cached.releases : null;
  } catch {
    return null;
  }
}

function writeCache(releases) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ time: Date.now(), releases }));
  } catch {
    // Storage may be blocked: the page simply asks GitHub again.
  }
}

// A release's text holds its version and the ones before it ("## 2026.11.08-1909-v1.11" and "- line"), so each version
// comes once, from the newest release that mentions it.
function parseVersions(releases) {
  const versions = new Map();
  for (const release of releases) {
    let current = null;
    for (const line of (release.body || "").split(/\r?\n/)) {
      const heading = line.match(/^##\s+(\d{4})\.(\d{2})\.(\d{2})-(\d{4})(?:-v(\d+\.\d+))?\s*$/);
      if (heading) {
        const [, year, month, day, time, number] = heading;
        const key = `${year}${month}${day}${time}`;
        current = versions.has(key) ? null : { key, number, date: `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`, lines: [] };
        if (current) versions.set(key, current);
      } else if (current && line.startsWith("- ")) {
        current.lines.push(line.slice(2).trim());
      }
    }
  }
  return [...versions.values()].sort((a, b) => b.key.localeCompare(a.key));
}

function showRelease(newest, release) {
  // The installer may come in parts: together they tell the download's size, which grows with the game.
  const bytes = ((release && release.assets) || []).filter((a) => /installer/i.test(a.name)).reduce((sum, a) => sum + a.size, 0);
  const parts = [newest.number ? `Latest v${newest.number}` : "Latest update", newest.date,
    DOWNLOAD_OPEN && bytes ? `about ${(bytes / 1e9).toFixed(1)} GB` : null, "updates itself"];
  const text = parts.filter(Boolean).join(" · ");
  for (const label of document.querySelectorAll("[data-release]")) label.textContent = text;
}

// updates.html: every version, newest first and open, the older ones folded.
function showNews(list, versions) {
  list.replaceChildren(...versions.map(newsCard));
  const toggle = document.getElementById("news-toggle");
  const count = document.getElementById("news-count");
  if (count) count.textContent = `${versions.length} updates`;
  if (!toggle) return;
  toggle.hidden = versions.length < 2;
  toggle.addEventListener("click", () => {
    const cards = [...list.querySelectorAll("details")];
    const open = cards.some((card, i) => i > 0 && !card.open);
    cards.forEach((card, i) => { card.open = open || i === 0; });
    toggle.textContent = open ? "Fold the older ones" : "Open them all";
  });
}

function newsCard(version, index) {
  const lines = el("ul", null, version.lines.map((text) => el("li", { text })));
  const summary = el("summary", null,
    el("span", { class: "release-number", text: version.number ? `v${version.number}` : "Update" }),
    el("span", { class: "release-date", text: version.date }),
    index === 0 ? el("span", { class: "release-new", text: "NEWEST" }) : null);
  const card = el("details", { class: "release-card" }, summary, lines);
  card.open = index === 0;
  return card;
}
