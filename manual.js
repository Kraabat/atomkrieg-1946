// The Field Manual on the page: the game's booklet (Docs/dev/manual.md) drawn from data/game.json.
// Tabs BASIC TRAINING | ATOMIC REICH | COALITION | SOVIET UNION | COMMANDERS | IN THE FIELD; a faction tab shows its chapters
// as chips, the build-menu tiles of the chapter, and the picked page as an open spread. Deep links: #manual/<tab>/<page>
// (#manual/reich/bleiwolf, #manual/commanders/reid, #manual/training/oil); picking a page rewrites the hash in place.
// A page mounts only some tabs (the root's data-tabs: manual.html the booklet, commanders.html the generals); a link to a
// tab another page holds goes to that page (PAGE_OF). With data/maps.json a commander's file lists his battlefields.
// Every string from the data goes in as text (el() in site.js), never as HTML.

const FieldManual = (() => {
  const TABS = [
    { id: "training", label: "Basic Training", faction: "shared" },
    { id: "reich", label: "Atomic Reich", faction: "reich" },
    { id: "coalition", label: "Coalition", faction: "coalition" },
    { id: "soviet", label: "Soviet Union", faction: "soviet" },
    { id: "commanders", label: "Commanders", faction: "shared" },
    { id: "field", label: "In the Field", faction: "shared" },
  ];
  const SIDES = ["reich", "coalition", "soviet"];
  const PAGE_OF = (tab) => (tab === "commanders" ? "commanders.html" : "manual.html");
  const MOTTO = {
    reich: "Heavy, slow and terrifying.",
    coalition: "Fast, cheap and everywhere.",
    soviet: "Lightning in every gun.",
    shared: "What every army fields, whatever its flag.",
  };
  const CODE = { reich: "AR", coalition: "CO", soviet: "SU", shared: "FD" };
  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  const SVG_NS = "http://www.w3.org/2000/svg";

  // Basic training's quick start, written from the manual's guides and objects.json; pictures by entry id (first found).
  const FIRST_BATTLE = [
    { title: "Power and a base", pics: ["reaktor", "bauzentrum"],
      text: "Your command centre trains builders. Have one put up a power plant first and guard it: lose it, and production slows and powered defences go quiet." },
    { title: "Dig for isotope", pics: ["erz_kombinat", "erz_laster"],
      text: "A refinery comes with a free miner. Miners grind isotope crystals out of the fields and haul them home to pay for the war." },
    { title: "Raise an army", pics: ["panzer_dokk", "kaserne"],
      text: "Barracks train the infantry, the vehicle factory builds the armour, and the yards launch ships and aircraft. Read each unit's page before you pay for it." },
    { title: "Oil and upgrades", pics: ["oil_rig", "maintenance_bay"], guide: "oil",
      text: "An Oil Rig pumps barrels onto your Loading Docks. Oil buys upgrades and battleship plans, never units, and an upgrade is kept all battle." },
    { title: "Refine Uranium-235", pics: ["loading_dock", "erz_kombinat"], guide: "uranium",
      text: "Queue canisters at the refinery. Each one needs a free Loading Dock waiting for it, and every use spends the canister for good." },
    { title: "Feed the silo", pics: ["v4_silo", "allied_silo", "soviet_silo"], guide: "silo",
      text: "Every canister buys a minute of the silo's ten-minute countdown. Every side sees your clock from the moment the silo stands. Expect visitors." },
    { title: "Switch on the powers", pics: ["atom_labor", "horizont_scanner"], guide: "powers",
      text: "Fed a canister, radar and research buildings charge powers of their own: sweeps, scans and the lab's weapons, used from anywhere on the field." },
    { title: "Launch", pics: ["allied_silo", "soviet_silo", "v4_silo"], guide: "silo",
      text: "Charged, pick explored ground and fire. Everything in the blast is hit, your own things too, and the ground stays poisoned for the rest of the battle." },
  ];

  let data, root, booklet, reduceMotion, maps = [];
  const tabButtons = {}, panels = {}, built = {}, views = {};
  const idx = { factions: {}, sections: {}, entries: {}, guides: {}, commanders: {}, bySection: {} };
  let currentTab = null, lastHash = "", radio = null, radioButton = null;

  // ---------- Small helpers ----------

  const side = (f) => (SIDES.includes(f) || f === "shared" ? f : "shared");
  const fclass = (f) => `f-${side(f)}`;
  const factionName = (f) => (idx.factions[f] && idx.factions[f].name) || (f === "shared" ? "All sides" : f);
  const pad = (n) => String(n).padStart(2, "0");

  function pic(src, alt, w, h) {
    if (!src) return null;
    const img = el("img", { src, alt: alt || "", width: w, height: h, loading: "lazy", decoding: "async" });
    img.addEventListener("error", () => img.classList.add("missing"), { once: true });
    return img;
  }

  // Blueprint plate in a faction's colour with a picture on it.
  function blueprint(f, src, alt, extraClass) {
    return el("div", { class: `bp ${fclass(f)}${extraClass ? " " + extraClass : ""}` }, pic(src, alt, 400, 244));
  }

  // Text with "\n" line breaks and [[guide:id|Label]] / [[entry:id|Label]] / [[commander:id|Label]] links, as nodes.
  function inline(text) {
    const nodes = [];
    const parts = String(text == null ? "" : text).split(/(\[\[(?:guide|entry|commander):[^|\]]+\|[^\]]*\]\])/);
    for (const part of parts) {
      const link = /^\[\[(guide|entry|commander):([^|\]]+)\|([^\]]*)\]\]$/.exec(part);
      if (link) {
        const href = linkFor(link[1], link[2].trim());
        nodes.push(href ? el("a", { class: "xref", href, text: link[3] }) : link[3]);
        continue;
      }
      part.split("\n").forEach((line, i) => {
        if (i) nodes.push(el("br"));
        if (line) nodes.push(line);
      });
    }
    return nodes;
  }

  // Paragraphs: a blank line starts a new one.
  function paras(text, cls) {
    return String(text == null ? "" : text).split(/\n\s*\n/).filter((p) => p.trim()).map((p) => el("p", { class: cls }, inline(p.trim())));
  }

  function linkFor(kind, id) {
    if (kind === "guide") return idx.guides[id] ? hrefTo("training", id) : null;
    if (kind === "commander") return idx.commanders[id] ? hrefTo("commanders", id) : null;
    const entry = idx.entries[id];
    return entry ? hrefTo(tabOfEntry(entry), id) : null;
  }

  // "#manual/<tab>/<page>" on this page, or the page that holds that tab.
  function hrefTo(tab, id) {
    const hash = `#manual/${tab}${id ? "/" + encodeURIComponent(id) : ""}`;
    return panels[tab] ? hash : PAGE_OF(tab) + hash;
  }

  function tabOfSection(section) {
    if (!section) return "field";
    if (section.id === "how") return "training";
    if (SIDES.includes(section.faction)) return section.faction;
    return "field";
  }
  const tabOfEntry = (entry) => tabOfSection(idx.sections[entry.section]);

  // The isotope arcs round a booklet page (ManualArcs): a fixed random pattern per page, along the edges only.
  function arcs(seed, edges) {
    let s = (Math.abs(seed | 0) % 233280) + 1;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "arcs");
    svg.setAttribute("viewBox", "0 0 1000 1000");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const bolt = (horizontal, at, inward, cls) => {
      let d = "";
      const steps = 34 + Math.floor(rnd() * 12);
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * 1000;
        const kick = rnd() < 0.12 ? 2.6 : 1;
        const off = at + (rnd() - 0.5) * 9 * kick;
        d += `${i ? "L" : "M"}${horizontal ? `${t.toFixed(1)} ${off.toFixed(1)}` : `${off.toFixed(1)} ${t.toFixed(1)}`}`;
        // Now and then a short fork that reaches in over the page's margin.
        if (rnd() < 0.08) {
          const len = 8 + rnd() * 16;
          const fx = horizontal ? t + (rnd() - 0.5) * 30 : off + inward * len;
          const fy = horizontal ? off + inward * len : t + (rnd() - 0.5) * 30;
          d += `M${horizontal ? `${t.toFixed(1)} ${off.toFixed(1)}` : `${off.toFixed(1)} ${t.toFixed(1)}`}L${fx.toFixed(1)} ${fy.toFixed(1)}`;
          d += `M${horizontal ? `${t.toFixed(1)} ${off.toFixed(1)}` : `${off.toFixed(1)} ${t.toFixed(1)}`}`;
        }
      }
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      if (cls) path.setAttribute("class", cls);
      svg.append(path);
    };
    const e = edges || "tblr";
    if (e.includes("t")) { bolt(true, 9, 1); bolt(true, 14, 1, "core"); }
    if (e.includes("b")) { bolt(true, 991, -1); bolt(true, 986, -1, "core"); }
    if (e.includes("l")) bolt(false, 8, 1);
    if (e.includes("r")) bolt(false, 992, -1);
    return svg;
  }

  function scrollToEl(target, always) {
    if (!target) return;
    const top = target.getBoundingClientRect().top;
    if (!always && top > 40 && top < window.innerHeight * 0.45) return;
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  function setHash(hash) {
    lastHash = hash;
    if (location.hash !== hash) history.replaceState(history.state, "", hash);
  }

  function cells(pairs, f) {
    return el("dl", { class: `cells ${fclass(f)}` }, (pairs || []).map(([label, value]) => {
      const text = String(value == null ? "—" : value);
      const wide = text.length > 18 || /^(needs|builds)$/i.test(String(label));
      return el("div", { class: `cell${wide ? " wide" : ""}` }, el("dt", { text: label }), el("dd", { text }));
    }));
  }

  function pageNumbers(spread, n) {
    spread.querySelector(".page-l").append(el("span", { class: "page-no", "aria-hidden": "true", text: pad(n) }));
    spread.querySelector(".page-r").append(el("span", { class: "page-no", "aria-hidden": "true", text: pad(n + 1) }));
  }

  function turn(spread) {
    if (reduceMotion) return;
    spread.classList.remove("turn");
    void spread.offsetWidth;
    spread.classList.add("turn");
  }

  // ---------- Mount and tabs ----------

  function mount(rootEl, gameData, opts = {}) {
    root = rootEl;
    data = gameData;
    maps = Array.isArray(opts.maps) ? opts.maps : [];
    const wanted = (rootEl.dataset.tabs || "").split(/\s+/).filter(Boolean);
    booklet = document.getElementById("booklet") || root;
    reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const f of data.factions || []) idx.factions[f.id] = f;
    for (const s of data.sections || []) idx.sections[s.id] = s;
    for (const e of data.entries || []) {
      idx.entries[e.id] = e;
      (idx.bySection[e.section] = idx.bySection[e.section] || []).push(e);
    }
    for (const g of data.guides || []) idx.guides[g.id] = g;
    for (const c of data.commanders || []) idx.commanders[c.id] = c;

    const count = document.getElementById("booklet-count");
    if (count) count.textContent = `Band I · ${(data.entries || []).length} pages · ${(data.commanders || []).length} commanders · Restricted`;

    const list = el("div", { class: "book-tabs", role: "tablist", "aria-label": "Field Manual chapters" });
    const holder = el("div");
    for (const tab of TABS) {
      if (wanted.length && !wanted.includes(tab.id)) continue;
      const size = tabSize(tab.id);
      if (!size) continue;
      const button = el("button", {
        type: "button", role: "tab", id: `mt-${tab.id}`, class: `book-tab ${fclass(tab.faction === "shared" ? "shared" : tab.faction)}`,
        "aria-controls": `mp-${tab.id}`, "aria-selected": "false", tabindex: "-1",
      }, tab.label, el("small", { text: size }));
      button.addEventListener("click", () => select(tab.id, { hash: true }));
      tabButtons[tab.id] = button;
      list.append(button);
      const panel = el("div", { class: "book-panel", role: "tabpanel", id: `mp-${tab.id}`, "aria-labelledby": `mt-${tab.id}`, hidden: true });
      panels[tab.id] = panel;
      holder.append(panel);
    }
    list.addEventListener("keydown", (event) => moveFocus(event, Object.values(tabButtons), (b) => b.click()));
    if (Object.keys(tabButtons).length < 2) list.hidden = true;   // one tab: its page needs no tab row
    root.replaceChildren(list, holder);

    document.addEventListener("click", onLinkClick);
    window.addEventListener("hashchange", () => onHash(true));
    window.addEventListener("popstate", () => onHash(true));
    if (location.hash.startsWith("#manual/")) {
      route(location.hash);
      requestAnimationFrame(() => scrollToEl(routeTarget(location.hash), true));
    } else {
      select(Object.keys(panels)[0]);
    }
  }

  function tabSize(id) {
    const ofTab = (data.entries || []).filter((e) => tabOfEntry(e) === id);
    if (id === "training") return [`${FIRST_BATTLE.length} steps`, (data.guides || []).length ? `${data.guides.length} lessons` : ""].filter(Boolean).join(" · ");
    if (id === "commanders") return (data.commanders || []).length ? `${data.commanders.length} generals on file` : "";
    if (!ofTab.length) return "";
    if (id === "field") return `${ofTab.length} pages`;
    const units = ofTab.filter((e) => e.kind !== "building").length, buildings = ofTab.length - units;
    return [units ? `${units} units` : "", buildings ? `${buildings} buildings` : ""].filter(Boolean).join(" · ");
  }

  // Arrow keys, Home and End move along a tab row (and pick, the way a booklet's tabs do).
  function moveFocus(event, items, pick) {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const at = items.indexOf(document.activeElement);
    if (at < 0) return;
    let next = null;
    if (event.key in keys) next = (at + keys[event.key] + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next == null) return;
    event.preventDefault();
    items[next].focus();
    pick(items[next]);
  }

  function select(tab, opts = {}) {
    if (!panels[tab]) tab = Object.keys(panels)[0];
    if (!panels[tab]) return;
    for (const [id, button] of Object.entries(tabButtons)) {
      const on = id === tab;
      button.setAttribute("aria-selected", String(on));
      button.tabIndex = on ? 0 : -1;
      panels[id].hidden = !on;
    }
    if (currentTab !== tab) stopRadio();
    currentTab = tab;
    if (!built[tab]) {
      built[tab] = true;
      if (tab === "training") buildTraining(panels[tab]);
      else if (tab === "commanders") buildCommanders(panels[tab]);
      else buildFaction(panels[tab], tab);
    }
    if (opts.hash) {
      const view = views[tab];
      const page = view && (view.entry || view.commander);
      setHash(`#manual/${tab}${page ? "/" + encodeURIComponent(page) : ""}`);
    }
  }

  // ---------- Links and the hash ----------

  function onLinkClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest && event.target.closest('a[href^="#manual/"]');
    if (!link) return;
    event.preventDefault();
    const hash = link.getAttribute("href");
    if (location.hash !== hash) history.pushState(null, "", hash);
    lastHash = hash;
    route(hash);
    scrollToEl(routeTarget(hash), true);
  }

  function onHash(scroll) {
    if (location.hash === lastHash) return;
    lastHash = location.hash;
    if (!location.hash.startsWith("#manual/")) return;
    route(location.hash);
    if (scroll) scrollToEl(routeTarget(location.hash), true);
  }

  function parse(hash) {
    const m = /^#manual\/([\w-]+)(?:\/([^/?#]+))?/.exec(hash || "");
    if (!m) return null;
    let page = null;
    try { page = m[2] ? decodeURIComponent(m[2]) : null; } catch { page = null; }
    let tab = m[1];
    // A page id names its own tab, whatever tab the link said.
    if (page && idx.entries[page] && tab !== "training" && tab !== "commanders") tab = tabOfEntry(idx.entries[page]);
    return { tab, page };
  }

  function route(hash) {
    const r = parse(hash);
    if (!r) return;
    lastHash = hash;
    select(r.tab);
    if (!r.page) return;
    if (r.tab === "training") flashGuide(r.page);
    else if (r.tab === "commanders" && idx.commanders[r.page]) showCommander(r.page);
    else if (idx.entries[r.page]) showEntry(r.tab, r.page);
  }

  function routeTarget(hash) {
    const r = parse(hash);
    if (!r || !panels[r.tab]) return booklet;
    if (r.page && r.tab === "training") return document.getElementById(`guide-${r.page}`) || document.getElementById("first-battle") || booklet;
    if (r.page && views[r.tab] && views[r.tab].spread) return views[r.tab].spread;
    return booklet;
  }

  // ---------- A faction's chapters (and In the Field) ----------

  function buildFaction(panel, tab) {
    const f = tab === "field" ? "shared" : tab;
    const sections = (data.sections || []).filter((s) => tabOfSection(s) === tab && (idx.bySection[s.id] || []).length);
    const faction = idx.factions[f];
    const emblem = faction && faction.emblem
      ? pic(faction.emblem, "", 136, 136)
      : el("span", { class: "emblem none", "aria-hidden": "true", text: f === "shared" ? "★" : CODE[f] });
    if (emblem) emblem.classList.add("emblem");
    const all = sections.flatMap((s) => idx.bySection[s.id]);
    panel.className = `book-panel ${fclass(f)}`;
    panel.append(el("div", { class: "chapter-head" }, emblem,
      el("div", null, el("h3", { text: tab === "field" ? "In the Field" : factionName(f) }), el("p", { text: `${MOTTO[f]} ${tabSize(tab)}.` }))));

    const view = views[tab] = { section: null, entry: null, sections };
    view.tiles = el("div", { class: "tiles", id: `mtiles-${tab}` });
    if (sections.length > 1) {
      const chips = el("div", { class: "subtabs", role: "tablist", "aria-label": `${factionName(f)} chapters` });
      view.chips = {};
      for (const s of sections) {
        const chip = el("button", {
          type: "button", role: "tab", class: "subtab", id: `ms-${s.id}`, "aria-controls": view.tiles.id, "aria-selected": "false", tabindex: "-1",
        }, s.tab || s.title, el("b", { text: String(idx.bySection[s.id].length) }));
        chip.addEventListener("click", () => {
          showSection(tab, s.id);
          showEntry(tab, idx.bySection[s.id][0].id, { hash: true });
        });
        view.chips[s.id] = chip;
        chips.append(chip);
      }
      chips.addEventListener("keydown", (event) => moveFocus(event, Object.values(view.chips), (b) => b.click()));
      view.tiles.setAttribute("role", "tabpanel");
      panel.append(chips);
    } else {
      view.tiles.setAttribute("role", "group");
      view.tiles.setAttribute("aria-label", tab === "field" ? "In the Field" : factionName(f));
    }
    view.spread = el("article", { class: `spread ${fclass(f)}`, "aria-label": "Field Manual page" });
    view.status = el("p", { class: "sr-only", role: "status" });
    panel.append(view.tiles, view.spread, view.status);
    if (all.length) {
      showSection(tab, sections[0].id);
      showEntry(tab, all[0].id, { quiet: true });
    }
  }

  function showSection(tab, sectionId) {
    const view = views[tab];
    if (!view || view.section === sectionId) return;
    view.section = sectionId;
    if (view.chips) {
      for (const [id, chip] of Object.entries(view.chips)) {
        const on = id === sectionId;
        chip.setAttribute("aria-selected", String(on));
        chip.tabIndex = on ? 0 : -1;
      }
      view.tiles.setAttribute("aria-labelledby", `ms-${sectionId}`);
    }
    const entries = idx.bySection[sectionId] || [];
    view.tileButtons = {};
    view.tiles.replaceChildren(...entries.map((e) => {
      const button = el("button", { type: "button", class: `tile ${fclass(e.faction)}`, "aria-pressed": "false" },
        blueprint(e.faction, e.img, ""), el("span", { class: "cap", text: e.name }));
      button.addEventListener("click", () => {
        showEntry(tab, e.id, { hash: true });
        scrollToEl(view.spread, false);
      });
      view.tileButtons[e.id] = button;
      return button;
    }));
  }

  function showEntry(tab, id, opts = {}) {
    const view = views[tab];
    const e = idx.entries[id];
    if (!view || !e) return;
    showSection(tab, e.section);
    view.entry = id;
    for (const [key, button] of Object.entries(view.tileButtons || {})) button.setAttribute("aria-pressed", String(key === id));
    const list = idx.bySection[e.section] || [];
    const at = list.indexOf(e);
    view.spread.replaceChildren(...entrySpread(e, tab, list[at - 1], list[at + 1]));
    view.spread.className = `spread ${fclass(e.faction)}`;
    view.spread.append(arcs(hashSeed(e.id), "tb"));
    pageNumbers(view.spread, 2 * ((data.entries || []).indexOf(e) + (data.guides || []).length) + 6);
    if (!opts.quiet) {
      turn(view.spread);
      view.status.textContent = `${e.name}, ${e.role || ""}`;
    }
    if (opts.hash) setHash(`#manual/${tab}/${encodeURIComponent(id)}`);
    if (opts.focus) {
      const again = view.spread.querySelector(`[data-dir="${opts.focus}"]`);
      if (again) again.focus({ preventScroll: true });
    }
  }

  function hashSeed(text) {
    let h = 7;
    for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) % 100003;
    return h;
  }

  function entryCode(e) {
    if (e.code) return e.code;
    const f = side(e.faction);
    const same = (data.entries || []).filter((x) => side(x.faction) === f);
    return `${CODE[f]}-${pad(same.indexOf(e) + 1)}`;
  }

  function entrySpread(e, tab, prev, next) {
    const section = idx.sections[e.section] || {};
    const f = side(e.faction);
    const code = entryCode(e);
    const left = el("div", { class: "page page-l" },
      el("div", { class: `bp plate ${fclass(f)}` }, pic(e.img, `${e.name}, ${e.kind === "building" ? "building" : "unit"} picture`, 400, 244),
        el("span", { class: "plate-cap", text: `Fig. ${code}` })),
      cells(e.stats, f),
      needsBuilds(e, f));
    const emblem = idx.factions[f] && idx.factions[f].emblem ? pic(idx.factions[f].emblem, "", 68, 68) : null;
    const nav = el("div", { class: "spread-nav" },
      prev ? pager(tab, prev, "prev") : null,
      next ? pager(tab, next, "next") : null,
      el("a", { class: "permalink", href: `#manual/${tab}/${encodeURIComponent(e.id)}`, text: "Link to this page" }));
    const right = el("div", { class: "page page-r" },
      el("div", { class: "entry-head" },
        el("h3", { text: e.name }),
        el("span", { class: "code", text: code }),
        el("p", { class: "role", text: [e.role, section.title].filter(Boolean).join(" · ") })),
      el("hr", { class: "rule" }),
      el("p", { class: "side-line" }, emblem, `${factionName(f)} · ${e.kind === "building" ? "Building" : "Unit"}`),
      e.description || e.does ? el("div", { class: "does" }, paras(e.description || e.does)) : null,
      el("div", { class: "lore" }, paras(e.lore)),
      el("span", { class: "stamp", "aria-hidden": "true", text: "Classified · 1946" }),
      nav,
      el("span", { class: "edge-tab", "aria-hidden": "true", text: section.tab || "" }));
    return [left, right];
  }

  // A building's NEEDS and BUILDS lines, as the booklet prints them under the cells; each name opens its own page.
  function needsBuilds(e, f) {
    const rows = [["Needs", e.needs], ["Builds", e.builds]].filter(([, list]) => Array.isArray(list) && list.length);
    if (!rows.length) return null;
    return el("dl", { class: `nb ${fclass(f)}` }, rows.map(([label, list]) => el("div", null,
      el("dt", { text: label }),
      el("dd", null, list.map((item, i) => {
        const name = typeof item === "string" ? item : item.name;
        const id = typeof item === "string" ? null : item.id;
        const href = id && idx.entries[id] ? linkFor("entry", id) : null;
        return [i ? " · " : "", href ? el("a", { class: "xref", href, text: name }) : name];
      })))));
  }

  function pager(tab, target, dir) {
    const button = el("button", { type: "button", class: "btn btn-line", "data-dir": dir },
      dir === "prev" ? `◀ ${target.name}` : `${target.name} ▶`);
    button.setAttribute("aria-label", `${dir === "prev" ? "Previous" : "Next"} page: ${target.name}`);
    button.addEventListener("click", () => showEntry(tab, target.id, { hash: true, focus: dir }));
    return button;
  }

  // ---------- Commanders ----------

  function buildCommanders(panel) {
    const commanders = data.commanders || [];
    const order = [...SIDES, ...new Set(commanders.map((c) => c.faction).filter((f) => !SIDES.includes(f)))];
    const view = views.commanders = { commander: null, cards: {} };
    const groups = el("div", { class: "cmd-groups" });
    for (const f of order) {
      const mine = commanders.filter((c) => c.faction === f);
      if (!mine.length) continue;
      const emblem = idx.factions[f] && idx.factions[f].emblem ? pic(idx.factions[f].emblem, "", 60, 60) : null;
      const cards = el("div", { class: "cmd-cards" }, mine.map((c) => {
        const card = el("button", { type: "button", class: `cmd-card ${fclass(f)}`, "aria-pressed": "false" },
          emblem ? pic(idx.factions[f].emblem, "", 92, 92) : el("span", { class: "emblem none", "aria-hidden": "true", text: CODE[side(f)] }),
          el("span", { class: "rank", text: c.rank }),
          el("span", { class: "nm", text: c.name }),
          el("span", { class: "ttl" }, c.title ? `“${c.title}”` : "", c.voiced ? el("span", { class: "badge", text: "Voiced" }) : null));
        card.addEventListener("click", () => {
          showCommander(c.id, { hash: true });
          scrollToEl(view.spread, false);
        });
        view.cards[c.id] = card;
        return card;
      }));
      groups.append(el("section", { class: `cmd-group ${fclass(f)}`, "aria-label": factionName(f) },
        el("h4", null, emblem, factionName(f)), cards));
    }
    view.spread = el("article", { class: "spread cmd-spread", "aria-label": "Commander file" });
    view.status = el("p", { class: "sr-only", role: "status" });
    panel.className = "book-panel f-shared";
    panel.append(el("div", { class: "chapter-head" },
      el("span", { class: "emblem none", "aria-hidden": "true", text: "★" }),
      el("div", null, el("h3", { text: "Commanders" }),
        el("p", { text: "The generals who will fight you. Know their names, their rivals and what they do when the line breaks. The voiced ones talk to you over the radio." }))),
      groups, view.spread, view.status);
    if (commanders.length) showCommander(commanders[0].id, { quiet: true });
  }

  function showCommander(id, opts = {}) {
    const view = views.commanders;
    const c = idx.commanders[id];
    if (!view || !c) return;
    stopRadio();
    view.commander = id;
    for (const [key, card] of Object.entries(view.cards)) card.setAttribute("aria-pressed", String(key === id));
    const all = data.commanders || [];
    const at = all.indexOf(c);
    view.spread.replaceChildren(...commanderSpread(c, all[at - 1], all[at + 1]));
    view.spread.className = `spread cmd-spread ${fclass(c.faction)}`;
    view.spread.append(arcs(hashSeed(c.id), "tb"));
    pageNumbers(view.spread, 2 * ((data.entries || []).length + (data.guides || []).length + at) + 8);
    if (!opts.quiet) {
      turn(view.spread);
      view.status.textContent = `${c.rank || ""} ${c.name}, ${c.title || ""}`;
    }
    if (opts.hash) setHash(`#manual/commanders/${encodeURIComponent(id)}`);
    if (opts.focus) {
      const again = view.spread.querySelector(`[data-dir="${opts.focus}"]`);
      if (again) again.focus({ preventScroll: true });
    }
  }

  function commanderSpread(c, prev, next) {
    const f = side(c.faction);
    const rival = c.rival && idx.commanders[c.rival];
    const rivalName = c.rivalName || (rival && rival.name) || "";
    const onAir = Boolean(c.voiced && c.radio && c.radio.src);
    const code = `CF-${pad((data.commanders || []).indexOf(c) + 1)}`;
    const emblem = idx.factions[f] && idx.factions[f].emblem;

    const cellList = el("dl", { class: `cells ${fclass(f)}` },
      el("div", { class: "cell" }, el("dt", { text: "Rival" }),
        el("dd", null, rival ? el("a", { class: "xref", href: hrefTo("commanders", rival.id), text: rivalName }) : (rivalName || "—"))),
      el("div", { class: "cell" }, el("dt", { text: "Radio" }), el("dd", { text: onAir ? "On the air" : "Silent" })),
      el("div", { class: "cell" }, el("dt", { text: "Side" }), el("dd", { text: factionName(f) })),
      el("div", { class: "cell wide" }, el("dt", { text: "When losing" }), el("dd", { text: c.losing || "—" })),
      battlefieldsCell(c, f));

    let radioBox = null;
    if (onAir) {
      const line = el("p", { class: "radio-line", hidden: true, "aria-live": "polite" }, c.radio.line ? `“${c.radio.line}”` : "");
      const button = el("button", { type: "button", class: "btn btn-small", "aria-pressed": "false" },
        el("span", { "aria-hidden": "true", text: "▶" }), el("span", { text: "Play radio" }));
      button.addEventListener("click", () => toggleRadio(button, c.radio.src, line));
      radioBox = el("div", { class: "radio" }, button, line);
    }

    const left = el("div", { class: "page page-l" },
      el("div", { class: "entry-head" },
        el("h3", { text: c.name }),
        el("span", { class: "code", text: code }),
        el("p", { class: "role", text: [c.rank, factionName(f)].filter(Boolean).join(" · ") })),
      el("hr", { class: "rule" }),
      el("div", { class: `bp portrait ${fclass(f)}` }, emblem ? pic(emblem, "", 300, 300) : null,
        el("span", { class: "plate-cap", text: "No photograph on file" })),
      cellList,
      radioBox,
      el("span", { class: "edge-tab", "aria-hidden": "true", text: "Commanders" }));

    const right = el("div", { class: "page page-r" },
      el("p", { class: "kicker", text: c.title ? `“${c.title}”` : "Commander file" }),
      el("h3", { class: "file-title", text: "The file" }),
      el("hr", { class: "rule" }),
      el("div", { class: "lore" }, paras(c.story)),
      el("span", { class: "stamp", "aria-hidden": "true", text: "Classified · 1946" }),
      el("div", { class: "spread-nav" },
        prev ? cmdPager(prev, "prev") : null,
        next ? cmdPager(next, "next") : null,
        el("a", { class: "permalink", href: `#manual/commanders/${encodeURIComponent(c.id)}`, text: "Link to this file" })),
      el("span", { class: "edge-tab", "aria-hidden": "true", text: factionName(f) }));
    return [left, right];
  }

  // The maps whose story names this commander (data/maps.json), as links to the Battlefields page.
  function battlefieldsCell(c, f) {
    const seen = maps.filter((m) => Array.isArray(m.commanders) && m.commanders.includes(c.id));
    if (!seen.length) return null;
    const links = [];
    seen.forEach((m, i) => {
      if (i) links.push(", ");
      links.push(el("a", { class: "xref", href: `battlefields.html#${encodeURIComponent(m.id)}`, text: m.name }));
    });
    return el("div", { class: "cell wide" }, el("dt", { text: "Battlefields" }), el("dd", null, links));
  }

  function cmdPager(target, dir) {
    const button = el("button", { type: "button", class: "btn btn-line", "data-dir": dir },
      dir === "prev" ? `◀ ${target.name}` : `${target.name} ▶`);
    button.setAttribute("aria-label", `${dir === "prev" ? "Previous" : "Next"} commander: ${target.name}`);
    button.addEventListener("click", () => showCommander(target.id, { hash: true, focus: dir }));
    return button;
  }

  // One radio for the whole manual: a click plays that general's clip, a second click (or another clip) stops it.
  function toggleRadio(button, src, line) {
    if (radioButton === button && radio && !radio.paused) {
      stopRadio();
      return;
    }
    stopRadio();
    if (!radio) {
      radio = el("audio", { preload: "none" });
      radio.addEventListener("ended", () => setRadioButton(radioButton, false));
      radio.addEventListener("error", () => {
        if (radioButton) radioButton.querySelector("span:last-child").textContent = "Radio silent";
      });
      document.body.append(radio);
    }
    radio.src = src;
    radioButton = button;
    line.hidden = false;
    setRadioButton(button, true);
    const playing = radio.play();
    if (playing && playing.catch) playing.catch(() => setRadioButton(button, false));
  }

  function stopRadio() {
    if (radio && !radio.paused) radio.pause();
    if (radio) radio.currentTime = 0;
    setRadioButton(radioButton, false);
  }

  function setRadioButton(button, on) {
    if (!button) return;
    button.setAttribute("aria-pressed", String(on));
    button.firstChild.textContent = on ? "■" : "▶";
    button.lastChild.textContent = on ? "Stop radio" : "Play radio";
  }

  // ---------- Basic training ----------

  function buildTraining(panel) {
    panel.className = "book-panel f-shared";
    const steps = el("ol", { class: "steps-grid" }, FIRST_BATTLE.map((step, i) => {
      const entry = step.pics.map((id) => idx.entries[id]).find(Boolean);
      return el("li", { class: "step" },
        el("span", { class: "num", "aria-hidden": "true", text: String(i + 1) }),
        blueprint("shared", entry && entry.img, ""),
        el("div", null,
          el("h5", null, el("span", { class: "sr-only", text: `Step ${i + 1}: ` }), step.title),
          el("p", { text: step.text }),
          step.guide && idx.guides[step.guide] ? el("a", { class: "xref", href: `#manual/training/${step.guide}`, text: `Read: ${idx.guides[step.guide].title}` }) : null));
    }));
    const guides = data.guides || [];
    const index = el("nav", { class: "guide-index", "aria-label": "How it works pages" }, el("h4", { text: "How it works" }),
      guides.map((g, i) => el("a", { href: `#manual/training/${encodeURIComponent(g.id)}` }, el("b", { text: `HW-${pad(i + 1)}` }), g.title)));
    const pages = el("div", { class: "guides" }, guides.map((g, i) => guidePage(g, i)));
    panel.append(
      el("div", { class: "chapter-head", id: "first-battle" },
        el("span", { class: "emblem none", "aria-hidden": "true", text: "1" }),
        el("div", null, el("h3", { text: "Your first battle" }),
          el("p", { text: "Eight steps from an empty field to a launch. The pages under them explain each system the way the booklet in the game does." }))),
      steps, guides.length ? index : null, pages);
  }

  function guidePage(g, i) {
    const page = el("article", { class: "guide paper", id: `guide-${g.id}`, "aria-labelledby": `gt-${g.id}` },
      el("div", { class: "entry-head" },
        el("h3", { id: `gt-${g.id}`, text: g.title }),
        el("span", { class: "code", text: g.code || `HW-${pad(i + 1)}` }),
        el("p", { class: "role", text: g.role || "" })),
      el("hr", { class: "rule" }));
    for (const block of g.blocks || []) page.append(...renderBlock(block));
    page.append(el("span", { class: "page-no", "aria-hidden": "true", text: pad(i + 3) }));
    page.append(arcs(hashSeed(g.id), "tblr"));
    return page;
  }

  function flashGuide(id) {
    const page = document.getElementById(`guide-${id}`);
    if (!page || reduceMotion) return;
    page.classList.remove("lit");
    void page.offsetWidth;
    page.classList.add("lit");
  }

  function renderBlock(b) {
    const out = [];
    if (b.label) out.push(el("h4", { class: "g-label" }, inline(b.label)));
    if (b.flow) out.push(flow(b.flow));
    if (b.cells) out.push(cells(b.cells, "shared"));
    if (b.diagram) out.push(diagram(b.diagram, b.data || {}));
    if (b.upgrades) out.push(upgradeList(b.upgrades));
    if (b.steps) out.push(el("ol", { class: "g-steps" }, b.steps.map((s) => el("li", null, inline(s)))));
    if (b.text) out.push(el("p", { class: `g-text${b.diagram ? " after" : ""}` }, inline(b.text)));
    if (b.note) out.push(el("p", { class: "g-note" }, inline(b.note)));
    return out;
  }

  // Our own oil barrel and Uranium-235 canister pictures (data.icons: the ones the game's docks panel shows).
  const icon = (kind) => (data.icons || {})[kind === "oil" ? "oil" : "uranium"] || "";
  const legendMark = (kind) => (icon(kind) ? pic(icon(kind), "", 22, 22) : el("i", { class: kind }));

  // The oil barrel or Uranium-235 canister picture (data.icons), with its word for screen readers.
  function resource(kind, amount) {
    const icons = data.icons || {};
    const word = kind === "oil" ? "oil" : "U-235";
    const src = icons[kind === "oil" ? "oil" : "uranium"];
    return el("span", { class: `res ${kind === "oil" ? "oil" : "uranium"}` },
      src ? pic(src, "", 18, 18) : null, amount != null ? `${amount} ${word}` : word);
  }

  function flowItem(item) {
    const badge = item.badge === "oil" || item.badge === "uranium"
      ? el("span", { class: `flow-badge ${item.badge}`, title: item.badge === "oil" ? "Oil" : "Uranium-235" }, resource(item.badge)) : null;
    return el("div", { class: "flow-item" }, badge, blueprint("shared", item.img, ""), el("span", { class: "flow-cap" }, inline(item.caption || "")));
  }

  function flow(items) {
    return el("div", { class: "flow" }, items.map((item) => {
      if (item.arrow != null) return el("div", { class: "flow-arrow" }, el("span", { text: item.arrow }));
      if (item.branch) return el("div", { class: "flow-branch" }, item.branch.map(flowItem));
      return flowItem(item);
    }));
  }

  function sideSquares(sides) {
    const list = (sides || []).filter((s) => SIDES.includes(s));
    if (!list.length) return null;
    const names = list.map(factionName).join(", ");
    return el("span", { class: "sellers", title: names }, list.map((s) => el("i", { class: fclass(s), "aria-hidden": "true" })),
      el("span", { class: "sr-only", text: ` (${names})` }));
  }

  function upgradeList(paidIn) {
    const list = (data.upgrades || []).filter((u) => u.paidIn === paidIn);
    if (!list.length) return el("p", { class: "g-note", text: "No upgrades on file." });
    return el("ul", { class: "upgrades" }, list.map((u) => {
      const levels = u.levels || [];
      const soldAt = Array.isArray(u.soldAt) && u.soldAt.length ? u.soldAt : null;
      return el("li", { class: "upg" },
        u.img ? el("div", { class: "upg-pic" }, pic(u.img, "", 200, 112)) : el("div", { class: "upg-pic" }),
        el("div", { class: "upg-body" },
          el("h5", null, u.name, soldAt ? null : sideSquares(u.sellers)),
          u.description ? el("p", null, inline(u.description)) : null,
          soldAt || u.needs ? el("p", { class: "upg-meta" },
            soldAt ? el("span", null, "Sold at ", soldAt.map((s, i) => [i ? " · " : "", el("b", { text: s.name }), " ", sideSquares(s.sides)])) : null,
            u.needs ? el("span", null, "Needs ", el("b", { text: u.needs })) : null) : null,
          levels.length ? el("ol", { class: "levels", "aria-label": "Levels" }, levels.map((lv, i) => el("li", null,
            levels.length > 1 ? el("b", { text: ROMAN[i] || String(i + 1) }) : null,
            lv.price != null ? resource(paidIn, lv.price) : null,
            [lv.time, lv.effect].filter(Boolean).map((t) => ` · ${t}`).join("")))) : null));
    }));
  }

  // ---------- The booklet's diagrams, drawn simply (with the game's own numbers when the data has them) ----------

  function svg(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, String(value));
    if (text != null) node.textContent = text;
    return node;
  }

  function diagram(name, d) {
    if (name === "docks") {
      const total = Math.max(1, Math.min(12, Number(d.docks) || 6));
      const oil = Number.isFinite(d.oil) ? d.oil : 2, uranium = Number.isFinite(d.uranium) ? d.uranium : 2;
      const kinds = Array.from({ length: total }, (_, i) => (i < oil ? "oil" : i < oil + uranium ? "uranium" : ""));
      return el("figure", { class: "dia" },
        d.text ? el("p", { class: "dia-head", text: d.text }) : null,
        el("div", { class: "docks", role: "img", "aria-label": `${total} Loading Docks: ${oil} with oil barrels, ${uranium} with Uranium-235 canisters, ${total - oil - uranium} free` },
          kinds.map((k) => el("span", { class: `dock${k ? " " + k : ""}` }, k ? pic(icon(k), "", 96, 96) : null))),
        el("figcaption", { class: "legend" },
          el("span", null, legendMark("oil"), "Oil barrel"),
          el("span", null, legendMark("uranium"), "Uranium-235 canister"),
          el("span", null, el("i"), "Free dock")));
    }
    if (name === "chain") return el("figure", { class: "dia" }, chainSvg(d));
    if (name === "slot") {
      const sample = d.img ? d : (data.upgrades || []).find((u) => u.paidIn === "oil" && u.img) || {};
      const levels = Number(d.levels) || 0, bought = Number(d.bought) || 0;
      return el("figure", { class: "dia slotdia" },
        el("div", { class: "slot-wrap" },
          el("div", { class: "slot" }, sample.img ? pic(sample.img, "", 200, 112) : null,
            d.price != null ? el("span", { class: "price" }, resource(d.paidIn === "uranium" ? "uranium" : "oil", d.price)) : null,
            el("span", { class: "chev", "aria-hidden": "true" })),
          d.name ? el("b", { class: "slot-name", text: d.name }) : null,
          d.line ? el("span", { class: "dia-cap", text: d.line }) : null,
          levels ? el("span", { class: "pips", "aria-label": `Level ${bought} of ${levels} bought` },
            Array.from({ length: levels }, (_, i) => el("i", { class: i < bought ? "on" : "" }))) : null),
        el("div", { class: "slot-wrap" },
          el("span", { class: "chip" }, el("span", { class: "chev", "aria-hidden": "true" }), d.chip || "Upgraded"),
          el("span", { class: "dia-cap", text: "The chip on every vehicle of yours" })));
    }
    if (name === "silo") {
      const total = Math.max(1, Math.min(20, Number(d.canisters) || 10));
      const fed = Number.isFinite(d.fed) ? d.fed : 4;
      const bar = el("div", { class: "silobar", style: `grid-template-columns: repeat(${total}, minmax(0, 1fr))`, role: "img",
        "aria-label": `Countdown: ${fed} of ${total} canisters fed, the clock waiting for the next one` },
        Array.from({ length: total }, (_, i) => {
          const kind = i + 1 <= fed ? "fed" : i < fed ? "half" : i === Math.ceil(fed) ? "wait" : "";
          return el("i", { class: kind }, kind ? pic(icon("uranium"), "", 96, 77) : null);
        }));
      return el("figure", { class: "dia" }, d.text ? el("p", { class: "dia-head", text: d.text }) : null, bar,
        el("figcaption", { class: "silo-marks" }, el("span", { text: "Fed time" }), el("span", { text: "Waits for a canister" }), el("b", { text: "Launch" })));
    }
    if (name === "powers") return powerList();
    return el("span");
  }

  // Loaded docks in a row, each blast setting off the next and each one bigger; numbers from the data when it has them.
  function chainSvg(d) {
    const rings = Array.isArray(d.rings) && d.rings.length ? d.rings.slice(0, 4)
      : [{ radius: 12, text: "First" }, { radius: 16, text: "Next" }, { radius: 20, text: "Bigger" }];
    const n = rings.length, w = 190 * n, max = Math.max(...rings.map((r) => Number(r.radius) || 10));
    const scale = 52 / max;
    const root = svg("svg", { viewBox: `0 0 ${w} 196`, role: "img",
      "aria-label": `Chain blast: ${rings.map((r) => r.text || "").filter(Boolean).join(", then ")}${d.link ? `; ${d.link} apart` : ""}` });
    rings.forEach((r, i) => {
      const cx = 95 + i * 190, cy = 86, rr = (Number(r.radius) || 10) * scale;
      root.append(svg("circle", { cx, cy, r: rr, fill: "rgba(210,128,58,.10)", stroke: "#d2803a", "stroke-width": 1.6 }));
      root.append(svg("circle", { cx, cy, r: rr * 1.38, fill: "none", stroke: "#d2803a", "stroke-width": 1, opacity: 0.45 }));
      const barrel = icon("oil");
      root.append(barrel
        ? svg("image", { href: barrel, x: cx - 17, y: cy - 17, width: 34, height: 34 })
        : svg("rect", { x: cx - 10, y: cy - 10, width: 20, height: 20, fill: "#d2803a", stroke: "#000" }));
      root.append(svg("text", { x: cx, y: 188, fill: "#d8d2c0", "font-size": 14, "text-anchor": "middle", "font-family": "Chakra Petch, Bahnschrift, sans-serif" }, r.text || ""));
      if (i < n - 1) {
        const x1 = cx + 16, x2 = cx + 174;
        root.append(svg("path", { d: `M${x1} ${cy}H${x2 - 10}`, stroke: "#c9a227", "stroke-width": 2, "stroke-dasharray": "5 4", fill: "none" }));
        root.append(svg("path", { d: `M${x2 - 10} ${cy - 6}l10 6-10 6z`, fill: "#c9a227" }));
        if (d.link) root.append(svg("text", { x: (x1 + x2) / 2, y: cy - 12, fill: "#f0d36a", "font-size": 12.5, "text-anchor": "middle", "font-family": "Chakra Petch, Bahnschrift, sans-serif" }, d.link));
      }
    });
    return root;
  }

  function powerList() {
    const powers = data.powers || [];
    if (!powers.length) return el("p", { class: "g-note", text: "No powers on file." });
    const order = [...SIDES, ...new Set(powers.map((p) => p.faction).filter((f) => !SIDES.includes(f)))];
    return el("div", { class: "powers" }, order.map((f) => {
      const mine = powers.filter((p) => p.faction === f);
      if (!mine.length) return null;
      return el("section", { class: fclass(f) }, el("h5", { text: factionName(f) }), mine.map((p) => {
        const cost = Number(p.canisters) > 0 ? resource("uranium", p.canisters) : null;
        return el("div", { class: `power ${fclass(f)}` },
          el("div", { class: "upg-pic" }, pic(p.img || p.buildingImg, "", 200, 112)),
          el("div", null,
            el("b", { text: p.name }),
            el("small", null, [p.building, p.detail].filter(Boolean).join(" · "), cost ? " · " : "", cost),
            p.text ? el("p", null, inline(p.text)) : null));
      }));
    }));
  }

  return { mount, arcs };
})();
