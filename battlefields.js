// Battlefields (battlefields.html): every map of the game from data/maps.json (Tools/Website/make_maps.py), with its
// story, and the commanders who fight there from data/game.json. Filter chips over a grid of map cards; a pick opens
// the map's file as a manual spread above the grid. Deep link: #<map id>. Strings go in as text (el() in site.js).

(() => {
  const root = document.getElementById("battlefields");
  if (!root) return;
  const SIDES = ["reich", "coalition", "soviet"];
  const CLIMATES = [["", "All climates"], ["temperate", "Temperate"], ["winter", "Winter"], ["desert", "Desert"], ["tropical", "Tropical"]];
  const PLAYERS = [["", "Any size"], ["2", "1 v 1"], ["4", "4 players"], ["6", "6 to 8"]];
  const SEA = "Naval";

  let maps = [], commanders = {}, factions = {}, view = null;
  const filter = { climate: "", players: "", sea: false };
  const cards = new Map();

  load();

  async function load() {
    try {
      const [mapsRes, gameRes] = await Promise.all([fetch("data/maps.json"), fetch("data/game.json")]);
      if (!mapsRes.ok) throw new Error("maps.json");
      maps = (await mapsRes.json()).maps || [];
      if (gameRes.ok) {
        const game = await gameRes.json();
        for (const c of game.commanders || []) commanders[c.id] = c;
        for (const f of game.factions || []) factions[f.id] = f;
      }
    } catch {
      root.replaceChildren(el("div", { class: "book-msg error", role: "alert" },
        el("p", { text: "The maps are locked in the war room right now." }),
        el("p", { class: "muted", text: "They could not be loaded. Check your connection and reload the page." })));
      return;
    }
    build();
    const fromHash = decodeURIComponent(location.hash.slice(1));
    show(maps.some((m) => m.id === fromHash) ? fromHash : maps[0] && maps[0].id, { quiet: true });
    if (maps.some((m) => m.id === fromHash)) requestAnimationFrame(() => view.spread.scrollIntoView({ block: "start" }));
    window.addEventListener("hashchange", () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (maps.some((m) => m.id === id) && id !== view.current) {
        show(id);
        view.spread.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  function build() {
    const count = document.getElementById("map-count");
    if (count) count.textContent = String(maps.length);
    const chips = el("div", { class: "map-filters" },
      chipRow("Climate", CLIMATES, "climate"),
      chipRow("Players", PLAYERS, "players"),
      el("div", { class: "chips", role: "group", "aria-label": "Sea" }, seaChip()));
    const grid = el("ul", { class: "map-grid" }, maps.map(card));
    const none = el("p", { class: "book-msg muted", hidden: true, text: "No battlefield fits all of that. Clear a filter." });
    view = { spread: el("article", { class: "spread map-spread", "aria-label": "Battlefield file" }), status: el("p", { class: "sr-only", role: "status" }), none, current: null };
    root.replaceChildren(view.spread, view.status, chips, grid, none);
  }

  function chipRow(label, options, key) {
    const buttons = [];
    for (const [value, text] of options) {
      if (value && !maps.some((m) => matches(m, { ...filter, [key]: value, sea: false }))) continue;
      const b = el("button", { type: "button", "aria-pressed": String(!value) }, text);
      b.addEventListener("click", () => {
        filter[key] = value;
        buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        apply();
      });
      buttons.push(b);
    }
    return el("div", { class: "chips", role: "group", "aria-label": label }, buttons);
  }

  function seaChip() {
    const b = el("button", { type: "button", "aria-pressed": "false" }, "Naval battles");
    b.addEventListener("click", () => {
      filter.sea = !filter.sea;
      b.setAttribute("aria-pressed", String(filter.sea));
      apply();
    });
    return b;
  }

  function matches(m, f) {
    if (f.climate && m.climate !== f.climate) return false;
    if (f.players === "6" && !(m.players >= 6)) return false;
    if (f.players && f.players !== "6" && String(m.players) !== f.players) return false;
    if (f.sea && !(m.features || []).includes(SEA)) return false;
    return true;
  }

  function apply() {
    let shown = 0;
    for (const m of maps) {
      const on = matches(m, filter);
      cards.get(m.id).hidden = !on;
      if (on) shown++;
    }
    view.none.hidden = shown > 0;
  }

  function card(m) {
    const img = el("img", { src: m.thumb || m.img, alt: "", width: 400, height: 400, loading: "lazy", decoding: "async" });
    img.addEventListener("error", () => img.classList.add("missing"), { once: true });
    const button = el("button", { type: "button", class: `map-card c-${m.climate || "temperate"}`, "aria-pressed": "false" },
      el("span", { class: "map-pic" }, img, el("span", { class: "map-players", text: `${m.players} players` })),
      el("span", { class: "map-name", text: m.name }),
      el("span", { class: "map-tag", text: m.tagline || m.description || "" }),
      el("span", { class: "map-meta", text: [cap(m.climate), sizeWord(m)].filter(Boolean).join(" · ") }));
    button.addEventListener("click", () => {
      show(m.id, { hash: true });
      view.spread.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    });
    const li = el("li", null, button);
    cards.set(m.id, li);
    li.button = button;
    return li;
  }

  function show(id, opts = {}) {
    const m = maps.find((x) => x.id === id);
    if (!m) return;
    view.current = id;
    for (const [key, li] of cards) li.button.setAttribute("aria-pressed", String(key === id));
    const at = maps.indexOf(m);
    view.spread.replaceChildren(...spread(m, maps[at - 1], maps[at + 1]));
    view.spread.className = `spread map-spread c-${m.climate || "temperate"}`;
    if (typeof FieldManual !== "undefined") view.spread.append(FieldManual.arcs(seed(m.id), "tb"));
    if (!opts.quiet) {
      view.spread.classList.remove("turn");
      void view.spread.offsetWidth;
      view.spread.classList.add("turn");
      view.status.textContent = `${m.name}: ${m.tagline || ""}`;
    }
    if (opts.hash) history.replaceState(history.state, "", `#${encodeURIComponent(id)}`);
  }

  function spread(m, prev, next) {
    const picture = el("img", { src: m.img, alt: `${m.name}, seen from above`, width: 800, height: 800, decoding: "async" });
    picture.addEventListener("error", () => picture.classList.add("missing"), { once: true });
    let seasons = null;
    if (m.imgWinter) {
      const summer = el("button", { type: "button", "aria-pressed": "true" }, "Summer");
      const winter = el("button", { type: "button", "aria-pressed": "false" }, "Winter");
      const pick = (isWinter) => {
        picture.src = isWinter ? m.imgWinter : m.img;
        picture.alt = `${m.name} in ${isWinter ? "winter" : "summer"}, seen from above`;
        summer.setAttribute("aria-pressed", String(!isWinter));
        winter.setAttribute("aria-pressed", String(isWinter));
      };
      summer.addEventListener("click", () => pick(false));
      winter.addEventListener("click", () => pick(true));
      seasons = el("div", { class: "chips seasons", role: "group", "aria-label": "Season" }, summer, winter);
    }
    const cells = el("dl", { class: "cells" },
      cell("Players", String(m.players)),
      cell("Size", sizeWord(m)),
      cell("Climate", cap(m.climate)),
      el("div", { class: "cell wide" }, el("dt", { text: "On the ground" }), el("dd", { text: (m.features || []).join(" · ") || "—" })));

    const left = el("div", { class: "page page-l" },
      el("div", { class: "entry-head" },
        el("h3", { text: m.name }),
        el("span", { class: "code", text: `BF-${String(maps.indexOf(m) + 1).padStart(2, "0")}` }),
        el("p", { class: "role", text: m.description || "" })),
      el("hr", { class: "rule" }),
      el("div", { class: "map-plate" }, picture),
      seasons,
      cells,
      el("span", { class: "edge-tab", "aria-hidden": "true", text: "Battlefields" }));

    const who = (m.commanders || []).map((id) => commanders[id]).filter(Boolean);
    const right = el("div", { class: "page page-r" },
      el("p", { class: "kicker", text: m.tagline || "Battlefield file" }),
      el("h3", { class: "file-title", text: "The ground" }),
      el("hr", { class: "rule" }),
      el("div", { class: "lore" }, String(m.story || "").split(/\n\s*\n/).filter((p) => p.trim()).map((p) => el("p", { text: p.trim() }))),
      who.length ? el("div", { class: "map-who" }, el("h4", { text: "Commanders on this ground" }),
        el("ul", null, who.map((c) => {
          const f = SIDES.includes(c.faction) ? c.faction : "shared";
          const emblem = factions[f] && factions[f].emblem;
          return el("li", { class: `f-${f}` },
            el("a", { href: `commanders.html#manual/commanders/${encodeURIComponent(c.id)}` },
              emblem ? el("img", { src: emblem, alt: "", width: 40, height: 40, loading: "lazy" }) : null,
              el("span", null, el("small", { text: c.rank || "" }), el("b", { text: c.name }), el("em", { text: c.title ? `“${c.title}”` : "" }))));
        }))) : null,
      el("span", { class: "stamp", "aria-hidden": "true", text: "Classified · 1946" }),
      el("div", { class: "spread-nav" },
        prev ? pager(prev, "prev") : null,
        next ? pager(next, "next") : null),
      el("span", { class: "edge-tab", "aria-hidden": "true", text: cap(m.climate) }));
    return [left, right];
  }

  function pager(target, dir) {
    const b = el("button", { type: "button", class: "btn btn-line", "data-dir": dir }, dir === "prev" ? `◀ ${target.name}` : `${target.name} ▶`);
    b.setAttribute("aria-label", `${dir === "prev" ? "Previous" : "Next"} battlefield: ${target.name}`);
    b.addEventListener("click", () => {
      show(target.id, { hash: true });
      const again = view.spread.querySelector(`[data-dir="${dir}"]`);
      if (again) again.focus({ preventScroll: true });
    });
    return b;
  }

  const cell = (dt, dd) => el("div", { class: "cell" }, el("dt", { text: dt }), el("dd", { text: dd || "—" }));
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
  // "Large · 624 m" from the data, shown as "Large, 624 m"
  const sizeWord = (m) => String(m.size || (m.meters ? `${m.meters} m` : "")).replace(/\s*·\s*/, ", ");
  function seed(text) {
    let h = 7;
    for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % 997;
  }
})();
