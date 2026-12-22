"use strict";

globalThis.StridePanorama = (() => {
  const get = id => document.getElementById(id);
  const stage = get("panorama-stage");
  const backdrop = get("panorama-backdrop");
  const drawer = get("panorama-drawer");
  const grip = get("panorama-grip");
  const player = get("panorama-player");
  const toggle = get("panorama-player-toggle");
  const rail = get("panorama-rail");
  const quick = get("panorama-quick");
  const full = get("panorama-full");
  const choices = [...rail.querySelectorAll("[data-panorama-height]")];
  const heights = ["bar", "third", "full"];
  let summary = true;
  const primary = new Set(["home", "journal", "workshop", "missions", "mural"]);
  let height = "third", view = null, watch = false, drag = null, skipClick = false;
  let initialized = false, playerPreference = false;

  const chapterNames = { home: "Inventory", journal: "Collection", workshop: "Workshop", missions: "Missions", mural: "Murals", "edit-character": "Edit character", "guild-expedition": "Expeditions", diary: "Mine Diary", shop: "Shop", market: "Market", tournament: "Tournaments", leaderboard: "Leaderboard" };
  const subpages = {
    home: [["collection", "Inventory"]],
    workshop: [["workshop", "Pigment recipes"], ["gear", "Pickaxes"]],
    missions: [["missions", "Missions"], ["contracts", "Guild contracts"]]
  };
  // Each destination of the top bar has its pages listed in a column beside the content.
  const sidePages = {
    mine: [["home", "Inventory"], ["journal", "Collection"], ["missions", "Missions"], ["contracts", "Guild contracts"], ["diary", "My activity"]],
    workshop: [["workshop", "Pigment recipes"], ["gear", "Pickaxes"]],
    "guild-expedition": [["guild-expedition", "Expedition"]],
    mural: [["mural", "Personal mural"], ["guild-mural", "Community mural"]],
    shop: [["shop", "Shop"]], market: [["market", "Market"]], tournament: [["tournament", "Tournaments"]], leaderboard: [["leaderboard", "Leaderboard"]]
  };
  const sideGroup = name => ["home", "journal", "missions", "diary", "edit-character"].includes(name) ? "mine" : name;
  function updateSide() {
    const links = get("panorama-side-links");
    const group = sideGroup(view);
    const pages = sidePages[group] || [];
    if (links.dataset.group !== group) {
      links.dataset.group = group;
      links.replaceChildren(...pages.map(([id, label]) => {
        const link = document.createElement("a");
        link.href = "#" + id;
        link.textContent = StrideLocale.t(label);
        if (stage.dataset["note" + id[0].toUpperCase() + id.slice(1)]) link.dataset.note = stage.dataset["note" + id[0].toUpperCase() + id.slice(1)];
        return link;
      }));
    }
    const anchor = location.hash.slice(1);
    // The wardrobe is not one of the mine's pages, so none of them is current while it is open.
    const active = view === "edit-character" ? null : pages.some(([id]) => id === anchor) ? anchor : pages.some(([id]) => id === view) ? view : pages[0]?.[0];
    for (const link of links.children) {
      if (link.hash === "#" + active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    get("panorama-side").hidden = height === "bar";
  }
  const wide = matchMedia("(min-width: 1200px)");
  wide.addEventListener("change", () => updateVisibility());
  function updateChapter() {
    const chapter = get("panorama-chapter");
    const links = get("panorama-chapter-links");
    chapter.hidden = full.hidden;
    chapter.querySelector("strong").textContent = StrideLocale.t(chapterNames[view] ?? "Inventory");
    const pages = subpages[view] || [];
    const active = pages.find(([id]) => location.hash === "#" + id)?.[0] ?? pages[0]?.[0];
    if (links.dataset.page !== view) {
      links.dataset.page = view;
      links.replaceChildren(...pages.map(([id, label]) => {
        const link = document.createElement("a");
        link.href = "#" + id;
        link.textContent = StrideLocale.t(label);
        // play.js leaves a short note for a tab here, such as the next pickaxe's price.
        if (stage.dataset["note" + id[0].toUpperCase() + id.slice(1)]) link.dataset.note = stage.dataset["note" + id[0].toUpperCase() + id.slice(1)];
        return link;
      }));
    }
    for (const link of links.children) {
      if (link.hash === "#" + active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
      if (view === "home") link.hidden = link.hash === "#" + active;
    }
    for (const [id] of pages) get(id).hidden = id !== active;
  }
  get("panorama-chapter-links").addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const url = new URL(location.href);
    url.searchParams.set("drawer", "full");
    url.hash = link.hash;
    if (url.href !== location.href) history.pushState(history.state, "", url);
    showGameView();
  });
  const menu = get("panorama-menu");
  document.addEventListener("click", event => {
    if (menu.open && (!menu.contains(event.target) || event.target.closest("a, button"))) menu.open = false;
  });
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape") { menu.open = false; menu.querySelector("summary").focus(); }
  });
  function reveal(container, target, align = "nearest") {
    if (!target || !container.contains(target)) return;
    const viewport = container.getBoundingClientRect();
    const item = target.getBoundingClientRect();
    // Measured from the padding edge, so a revealed heading keeps the pane's own margin above it.
    const start = item.top - viewport.top - parseFloat(getComputedStyle(container).paddingTop);
    const end = item.bottom - viewport.bottom;
    if (align === "start" || start < 0) container.scrollTop += start;
    else if (end > 0) container.scrollTop += Math.min(start, end);
  }
  function fitStage() {
    const top = Math.ceil(stage.getBoundingClientRect().top + window.scrollY);
    stage.style.setProperty("--panorama-top", top + "px");
  }
  const headerSize = new ResizeObserver(fitStage);
  headerSize.observe(document.querySelector(".game-masthead"));
  headerSize.observe(get("home-bar"));
  window.addEventListener("resize", fitStage);
  function refresh() {
    if (view && primary.has(view)) globalThis.StridePanoramaQuick?.render(view);
  }
  function setPlayer(open) {
    player.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }
  function updateVisibility() {
    drawer.dataset.height = height;
    // The pop-ups sit on the drawer's top edge, wherever that is.
    // Open, the drawer fills the stage, so they sit above its bottom rail instead.
    const floor = () => {
      const rail = document.getElementById("panorama-rail");
      stage.style.setProperty("--toast-floor", (height === "full" ? drawer.offsetTop + rail.offsetTop : drawer.offsetTop) + "px");
    };
    requestAnimationFrame(floor);
    setTimeout(floor, 400);          // again once the height change has settled
    // A page with no one-third summary shows its whole content in the one-third drawer instead of forcing it open.
    quick.hidden = height !== "third" || !summary;
    // The inventory owns a React portal in the rail. Release it before replacing the rail's children.
    const bar = get("panorama-summary");
    if (!summary) {
      window.StrideHomeDrawer?.unmount();
      delete quick.dataset.section;
      delete bar.dataset.rarity;
      bar.removeAttribute("title");
      bar.textContent = StrideLocale.t(chapterNames[view] ?? "") + (height === "bar" ? " · " + StrideLocale.t("Open the panel to see this page") : "");
    } else if (!quick.dataset.section) {
      bar.replaceChildren();
    }
    full.hidden = height === "bar" || (height === "third" && summary);
    updateChapter();
    updateSide();
    get("panorama-summary").hidden = height !== "bar";
    // While watching on a wide screen the open drawer sits beside the stream instead of over it.
    backdrop.inert = height === "full" && !(wide.matches && stage.dataset.homeMode === "watch");
    grip.setAttribute("aria-expanded", String(height !== "bar"));
    choices.forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.panoramaHeight === height));
    });
    setPlayer(playerPreference);
    refresh();
  }
  function setHeight(next, remember = true) {
    if (!heights.includes(next)) return;
    height = next;
    drawer.style.removeProperty("height");
    if (remember) {
      const url = new URL(location.href);
      url.searchParams.set("drawer", next);
      if (next !== "full" && view === "home" && url.hash === "#find") url.hash = watch ? "watch" : "home";
      history.replaceState(history.state, "", url);
      syncLanguageLink();
      try { localStorage.setItem("stridekeep.drawer", next); } catch {}   // storage refused: the height lasts this visit only
    }
    updateVisibility();
    if (remember && height === "full") {
      if (view === "home") requestAnimationFrame(() => {
        const selected = get("inventory-minerals").querySelector('.specimens [aria-pressed="true"]');
        if (height === "full" && selected?.offsetWidth) selected.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
      if (view === "workshop") renderRecipes();
      if (view === "missions") {
        renderMissions();
      }
    }
  }
  function route(nextView, anchor) {
    const url = new URL(location.href);
    const wasWatching = watch;
    watch = anchor === "watch" || url.searchParams.get("mode") === "watch";
    if (anchor === "watch" && url.searchParams.get("mode") !== "watch") {
      url.searchParams.set("mode", "watch");
      history.replaceState(history.state, "", url);
    }
    const changed = nextView !== view;
    view = nextView;
    stage.dataset.homeMode = watch ? "watch" : "play";
    fitStage();
    get("mine").hidden = watch;
    for (const node of backdrop.querySelectorAll("[data-watch-only]")) node.hidden = !watch;
    for (const link of document.querySelectorAll("a[data-home-mode]")) {
      if (link.dataset.homeMode === stage.dataset.homeMode) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
      const destination = new URL(location.href);
      if (link.dataset.homeMode === "watch") destination.searchParams.set("mode", "watch");
      else destination.searchParams.delete("mode");
      if (anchor === "watch" || anchor === "home" || !anchor) destination.hash = link.dataset.homeMode === "watch" ? "watch" : "home";
      link.href = destination.href;
    }
    const requested = url.searchParams.get("drawer");
    const deep = anchor && !primary.has(anchor) && !["watch", "character", "profile", "mine", "personal-mural", "guild-mural"].includes(anchor);
    if (changed) full.scrollTop = quick.scrollTop = 0;
    summary = primary.has(view) && !deep;
    // The drawer keeps the height the player chose; only the first load picks one.
    if (anchor === "mine") setHeight("bar", false);
    else if (heights.includes(requested)) setHeight(requested, false);
    else if (!initialized) {
      // A returning player gets the height they last chose, unless the page would then show nothing.
      let kept = null;
      try { kept = localStorage.getItem("stridekeep.drawer"); } catch {}
      setHeight(!deep && heights.includes(kept) && (summary || kept !== "bar") ? kept : view === "home" && !deep ? "third" : "full", false);
    }
    // A page with nothing to show in the closed bar opens the drawer, so choosing it always shows something.
    else if (changed && !summary && height === "bar") setHeight("third", false);
    else updateVisibility();
    if (["character", "profile"].includes(anchor)) {
      playerPreference = true;
      setPlayer(true);
    }
    if (!initialized || wasWatching !== watch) window.dispatchEvent(new CustomEvent("stridekeep:watch-mode", { detail: { watch } }));
    initialized = true;
  }
  for (const link of document.querySelectorAll("a[data-home-mode]")) {
    link.addEventListener("click", event => {
      if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      const url = new URL(location.href);
      if (link.dataset.homeMode === "watch") url.searchParams.set("mode","watch");
      else url.searchParams.delete("mode");
      if (view === "home") url.hash = link.dataset.homeMode === "watch" ? "watch" : "home";
      if (url.href !== location.href) history.pushState(history.state, "", url);
      showGameView();
    });
  }
  toggle.addEventListener("click", () => {
    const opening = player.hidden;
    playerPreference = opening;
    setPlayer(opening);
  });
  function closePlayer() {
    playerPreference = false;
    setPlayer(false);
  }
  // The card would cover the wardrobe it leads to.
  get("edit-character-link").addEventListener("click", closePlayer);
  document.addEventListener("pointerdown", event => {
    if (!player.hidden && !event.target.closest("#panorama-player, #panorama-player-toggle, dialog")) closePlayer();
  });
  // Escape closes the card only, not the page under it.
  window.addEventListener("keydown", event => {
    if (event.key !== "Escape" || player.hidden || document.querySelector("dialog[open]")) return;
    event.stopPropagation();
    closePlayer();
    toggle.focus();
  }, true);
  for (const link of document.querySelectorAll("[data-game-view]")) {
    link.addEventListener("click", event => {
      if (height !== "bar" || view === link.hash.slice(1) || !primary.has(link.hash.slice(1))) return;
      if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      const url = new URL(location.href);
      url.hash = link.hash;
      // The drawer stays as the player left it; a closed bar stays closed.
      url.searchParams.set("drawer", height);
      history.pushState(history.state, "", url);
      showGameView();
    });
  }
  choices.forEach(button => {
    button.title = StrideLocale.t(button.title);
    button.addEventListener("click", () => setHeight(button.dataset.panoramaHeight));
  });
  grip.addEventListener("click", event => {
    if (!skipClick || !event.detail) setHeight(heights[(heights.indexOf(height) + 1) % 3]);
  });
  grip.addEventListener("keydown", event => {
    const index = heights.indexOf(height);
    const next = { ArrowUp: Math.min(2,index+1), ArrowDown: Math.max(0,index-1), Home: 0, End: 2 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setHeight(heights[next]);
  });
  function nearest(pixels) {
    const stops = [rail.offsetHeight, stage.clientHeight / 3, stage.clientHeight];
    const index = stops.reduce((best, stop, i) => Math.abs(stop - pixels) < Math.abs(stops[best] - pixels) ? i : best, 0);
    return heights[index];
  }
  grip.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    skipClick = false;
    drag = { id: event.pointerId, y: event.clientY, pixels: drawer.getBoundingClientRect().height, start: height, moved: false };
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const distance = drag.y - event.clientY;
    if (!drag.moved && Math.abs(distance) < 3) return;
    drag.moved = true;
    // The drawer has three heights and jumps between them; it never follows the pointer.
    const next = nearest(Math.min(stage.clientHeight, Math.max(rail.offsetHeight, drag.pixels + distance)));
    if (next !== height) setHeight(next, false);
  });
  grip.addEventListener("pointerup", event => {
    if (!drag || drag.id !== event.pointerId) return;
    skipClick = drag.moved;
    if (drag.moved) setHeight(height);
    drag = null;
  });
  grip.addEventListener("lostpointercapture", () => {
    if (drag) setHeight(drag.start, false);
    drag = null;
  });
  return { route, refresh, reveal, setHeight, get height() { return height; } };
})();
