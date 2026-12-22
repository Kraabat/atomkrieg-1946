// Atomkrieg 1946, the public page: what every page shares (social links, the phone menu).
// Docs/dev/website.md. The front page adds manual.js and home.js. Builds are for developers and testers only, so the site
// shows no downloads, versions or release notes (Lauri 2026-12-21).

// Links in one place: fill in a channel and its buttons come alive (empty: dimmed, a data-hide-empty one hidden).
const LINKS = {
  youtube: "https://www.youtube.com/@Atomkrieg1946",
  tiktok: "https://www.tiktok.com/@atomkrieg.1946",
  instagram: "https://www.instagram.com/atomkrieg1946/",
};

setUpLinks();
setUpMenu();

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
