// The pages' shared parts, each run only where its element is: the trailer, the facts strip, the war's pictures,
// the Field Manual (manual.js, on manual.html and commanders.html), career, gallery and videos. Everything but the
// trailer and the videos comes from data/game.json, fetched once; commanders.html also reads data/maps.json.

(() => {
  const TRAILER = "LOJrFLgxiHw";
  const TRAILER_SRC = `https://www.youtube-nocookie.com/embed/${TRAILER}?autoplay=1&mute=1&loop=1&playlist=${TRAILER}&rel=0&modestbranding=1&playsinline=1&enablejsapi=1`;
  const YT_ORIGIN = "https://www.youtube-nocookie.com";
  const FRAME_ALLOW = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FACTS = [
    ["maps", "battlefields"], ["factions", "factions"], ["units", "units"], ["buildings", "buildings"],
    ["commanders", "commanders"], ["medals", "medals"], ["voiceLines", "voice lines"], ["voiceActors", "voice actors"],
  ];
  const CHIPS = [["", "All"], ["land", "Land"], ["sea", "Sea"], ["air", "Air"], ["nukes", "Nukes"], ["night", "Night"], ["winter", "Winter"]];
  const TAG_ALSO = { nukes: ["nuke", "nuclear"], winter: ["snow"], air: ["aircraft"] };

  let trailerCommand = () => {};

  setUpTrailer();
  setUpVideos();
  setUpReveal();
  const casefile = document.querySelector(".casefile[data-arcs]");
  if (casefile && typeof FieldManual !== "undefined") casefile.append(FieldManual.arcs(Number(casefile.dataset.arcs) || 1, "tblr"));
  loadGame();

  // ---------- The trailer: plays at once, muted, looping; with reduced motion only when asked ----------

  function setUpTrailer() {
    const screen = document.getElementById("trailer");
    const play = document.getElementById("trailer-play");
    const sound = document.getElementById("trailer-sound");
    if (!screen || !play || !sound) return;
    const label = sound.querySelector("span");
    let frame = null, muted = true;
    const setLabel = () => { label.textContent = muted ? "Sound on" : "Sound off"; };
    const load = (withSound) => {
      if (frame) return;
      frame = el("iframe", {
        src: withSound ? TRAILER_SRC.replace("mute=1", "mute=0") : TRAILER_SRC,
        title: "Atomkrieg 1946 official trailer", allow: FRAME_ALLOW, allowfullscreen: true,
        referrerpolicy: "strict-origin-when-cross-origin",
      });
      screen.insertBefore(frame, play);
      play.hidden = true;
      play.style.display = "none";
    };
    const command = (func) => {
      if (frame && frame.contentWindow) frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args: [] }), YT_ORIGIN);
    };
    trailerCommand = command;

    play.addEventListener("click", (event) => {
      event.preventDefault();
      muted = false;
      load(true);
      setLabel();
    });
    sound.addEventListener("click", () => {
      if (!frame) {
        muted = false;
        load(true);
      } else if (muted) {
        command("unMute");
        command("playVideo");
        muted = false;
      } else {
        command("mute");
        muted = true;
      }
      setLabel();
    });

    if (reduceMotion) return;
    // Plays at once, but after the page itself has loaded, so the player never holds up the first picture.
    play.hidden = true;
    play.style.display = "none";
    if (document.readyState === "complete") load(false);
    else window.addEventListener("load", () => load(false), { once: true });
  }

  // ---------- Videos: a thumbnail and a play button until clicked ----------

  function setUpVideos() {
    for (const link of document.querySelectorAll("[data-yt]")) {
      link.addEventListener("click", (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const id = link.dataset.yt;
        const heading = link.closest(".video") && link.closest(".video").querySelector("h3");
        const frame = el("iframe", {
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
          title: heading ? heading.textContent : "Video", allow: FRAME_ALLOW, allowfullscreen: true,
          referrerpolicy: "strict-origin-when-cross-origin",
        });
        trailerCommand("pauseVideo");
        link.replaceWith(frame);
        frame.focus();
      });
    }
  }

  // ---------- Sections slide in once as they come into view ----------

  function setUpReveal() {
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    const items = document.querySelectorAll(".reveal");
    const watcher = new IntersectionObserver((seen) => {
      for (const s of seen) {
        if (!s.isIntersecting) continue;
        s.target.classList.add("in");
        watcher.unobserve(s.target);
      }
    }, { rootMargin: "0px 0px -6% 0px" });
    document.documentElement.classList.add("js-reveal");
    items.forEach((item) => watcher.observe(item));
  }

  // ---------- data/game.json ----------

  async function loadGame() {
    const root = document.getElementById("manual-root");
    const needs = root || document.querySelector("#facts, [data-pick], #medals, #gallery-grid");
    if (!needs) return;
    let data = null, maps = [];
    try {
      const response = await fetch("data/game.json");
      if (!response.ok) throw new Error(`game.json ${response.status}`);
      data = await response.json();
    } catch {
      data = null;
    }
    if (root && /\bcommanders\b/.test(root.dataset.tabs || "")) {
      try {
        const response = await fetch("data/maps.json");
        if (response.ok) maps = (await response.json()).maps || [];
      } catch {
        maps = [];
      }
    }
    if (!data) {
      manualFailed(root);
      pickPictures([]);
      galleryMessage("The photographs could not be developed right now. Reload the page to try again.");
      const medals = document.getElementById("medals");
      if (medals) medals.hidden = true;
      return;
    }
    const steps = [
      () => root && FieldManual.mount(root, data, { maps }),
      () => showFacts(data),
      () => pickPictures(Array.isArray(data.gallery) ? data.gallery : []),
      () => showMedals(Array.isArray(data.medals) ? data.medals : [], data.facts || {}),
      () => showGallery(Array.isArray(data.gallery) ? data.gallery : []),
    ];
    steps.forEach((step, i) => {
      try {
        step();
      } catch {
        if (i === 0) manualFailed(root);
      }
    });
  }

  function manualFailed(root) {
    if (!root) return;
    root.replaceChildren(el("div", { class: "book-msg error", role: "alert" },
      el("p", { text: "The Field Manual is locked in the safe right now." }),
      el("p", { class: "muted", text: "It could not be loaded. Check your connection and reload the page." }),
      el("p", null, el("button", { type: "button", class: "btn btn-small", text: "Try again", onclick: () => location.reload() }))));
  }

  function showFacts(data) {
    const list = document.getElementById("facts");
    const facts = data.facts || {};
    const items = FACTS.filter(([key]) => Number(facts[key]) > 0)
      .map(([key, label]) => el("li", null, el("b", { text: Number(facts[key]).toLocaleString("en-US") }), el("span", { text: label })));
    if (list && items.length) list.replaceChildren(...items);
  }

  // The war's pictures: each slot takes the gallery picture whose id, tags and words best match its keywords.
  function pickPictures(gallery) {
    const used = new Set();
    for (const slot of document.querySelectorAll("[data-pick]")) {
      const words = slot.dataset.pick.split(/\s+/).filter(Boolean);
      let best = null, bestScore = 0;
      gallery.forEach((item, i) => {
        if (used.has(i) || !item || !item.src) return;
        const hay = `${item.id || ""} ${(item.tags || []).join(" ")} ${item.alt || ""}`.toLowerCase();
        const score = words.reduce((sum, w, n) => sum + (hay.includes(w) ? words.length - n : 0), 0);
        if (score > bestScore) { best = i; bestScore = score; }
      });
      if (best == null) best = gallery.findIndex((item, i) => !used.has(i) && item && item.src);
      let img;
      if (best >= 0 && best != null) {
        used.add(best);
        const item = gallery[best];
        const big = slot.id === "war-pic";
        img = el("img", {
          src: big ? item.src : item.thumb || item.src, alt: item.alt || "",
          width: item.w || 1920, height: item.h || 1080, loading: "lazy", decoding: "async",
        });
        if (item.thumb && item.src) {
          img.srcset = `${item.thumb} 640w, ${item.src} ${item.w || 1920}w`;
          img.sizes = big ? "(max-width: 1000px) 100vw, 45vw" : "(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 33vw";
        }
      } else if (slot.dataset.fallback) {
        img = el("img", { src: slot.dataset.fallback, alt: "", width: 1280, height: 720, loading: "lazy", decoding: "async" });
      }
      if (!img) continue;
      img.addEventListener("error", () => img.classList.add("missing"), { once: true });
      slot.prepend(img);
    }
  }

  // ---------- Career ----------

  function showMedals(list, facts) {
    const grid = document.getElementById("medals");
    if (!grid) return;
    const medals = list.filter((m) => m && m.kind !== "challenge");
    const challenges = Number(facts.challenges) || list.filter((m) => m && m.kind === "challenge").length;
    if (!medals.length) {
      grid.hidden = true;
    } else {
      grid.replaceChildren(...medals.map((m) => {
        const img = el("img", { src: m.img, alt: "", width: 192, height: 192, loading: "lazy", decoding: "async" });
        img.addEventListener("error", () => img.classList.add("missing"), { once: true });
        return el("li", { class: "medal", title: [m.name, m.feat].filter(Boolean).join(": ") }, m.img ? img : null,
          el("div", null, el("b", { text: m.name }), m.feat ? el("small", { text: m.feat }) : null));
      }));
    }
    const line = document.getElementById("career-line");
    if (!line) return;
    const part = (n, text) => el("span", null, el("b", { text: String(n) }), ` ${text}`);
    line.replaceChildren(...[
      medals.length ? part(medals.length, "medals to win") : null,
      challenges ? part(challenges, "challenges in tiers that open as you level up, each worth its XP once") : null,
      part(99, "levels"),
      part(19, "ranks, from Second Lieutenant to Legend of 1946"),
    ].filter(Boolean));
  }

  // ---------- Gallery and its lightbox ----------

  function galleryMessage(text) {
    const grid = document.getElementById("gallery-grid");
    if (grid) grid.replaceChildren(el("li", { class: "book-msg muted", text }));
  }

  function tagMatch(item, key) {
    if (!key) return true;
    const tags = (item.tags || []).map((t) => String(t).toLowerCase());
    return tags.includes(key) || (TAG_ALSO[key] || []).some((t) => tags.includes(t));
  }

  function showGallery(items) {
    const grid = document.getElementById("gallery-grid");
    const chips = document.getElementById("gallery-chips");
    if (!grid) return;
    items = items.filter((item) => item && item.src);
    const limit = Number(grid.dataset.limit) || 0;   // the front page shows a strip, media.html all of them
    if (limit) items = items.slice(0, limit);
    if (!items.length) {
      galleryMessage("No photographs on file yet.");
      return;
    }
    let shown = items;
    const cards = items.map((item) => {
      const w = 640, h = Math.round((640 * (item.h || 1080)) / (item.w || 1920));
      const img = el("img", { src: item.thumb || item.src, alt: item.alt || "", width: w, height: h, loading: "lazy", decoding: "async" });
      img.addEventListener("error", () => img.classList.add("missing"), { once: true });
      const button = el("button", { type: "button", "aria-label": `Open picture: ${item.alt || item.id || "screenshot"}` }, img);
      button.addEventListener("click", () => lightbox(shown, shown.indexOf(item)));
      return el("li", null, button);
    });
    grid.replaceChildren(...cards);

    const buttons = [];
    for (const [key, label] of CHIPS) {
      const count = items.filter((item) => tagMatch(item, key)).length;
      if (key && !count) continue;
      const chip = el("button", { type: "button", "aria-pressed": String(!key) }, label);
      chip.addEventListener("click", () => {
        shown = items.filter((item) => tagMatch(item, key));
        items.forEach((item, i) => { cards[i].hidden = !tagMatch(item, key); });
        buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === chip)));
      });
      buttons.push(chip);
    }
    if (!chips) return;
    if (buttons.length > 1) chips.replaceChildren(...buttons);
    else chips.hidden = true;
  }

  let box = null, boxList = [], boxAt = 0;

  function lightbox(list, at) {
    if (!list.length || at < 0) return;
    box = box || setUpLightbox();
    boxList = list;
    boxAt = at;
    if (!box || typeof box.showModal !== "function") {
      window.open(list[at].src, "_blank", "noopener");
      return;
    }
    showBoxPicture();
    if (!box.open) box.showModal();
  }

  function setUpLightbox() {
    const dialog = document.getElementById("lightbox");
    if (!dialog) return null;
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
      const step = event.target.closest("[data-step]");
      if (step) stepBox(Number(step.dataset.step));
      if (event.target.closest("[data-close]")) dialog.close();
    });
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") { event.preventDefault(); stepBox(-1); }
      if (event.key === "ArrowRight") { event.preventDefault(); stepBox(1); }
    });
    dialog.addEventListener("close", () => {
      document.getElementById("lightbox-img").removeAttribute("src");
    });
    return dialog;
  }

  function stepBox(step) {
    if (!boxList.length) return;
    boxAt = (boxAt + step + boxList.length) % boxList.length;
    showBoxPicture();
  }

  function showBoxPicture() {
    const item = boxList[boxAt];
    const img = document.getElementById("lightbox-img");
    img.width = item.w || 1920;
    img.height = item.h || 1080;
    img.src = item.src;
    img.alt = item.alt || "";
    document.getElementById("lightbox-cap").textContent = item.alt || "";
    document.getElementById("lightbox-count").textContent = `${boxAt + 1} / ${boxList.length}`;
    // The next picture is fetched ahead, so stepping on feels instant.
    const next = boxList[(boxAt + 1) % boxList.length];
    if (next && next !== item) new Image().src = next.src;
  }
})();
