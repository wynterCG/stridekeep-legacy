"use strict";

const data = globalThis.StrideData;
const rules = globalThis.StrideRules;
const { language, t } = globalThis.StrideLocale;
const storageKey = "stridekeep.expedition-playtest.v1";
const byId = (id) => document.getElementById(id);
const write = (id, value) => { byId(id).textContent = t(value); };
const decimal = (value, digits) => value.toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percent = (purity) => `${decimal(purity / 100, 2)}%`;
const grams = (weight) => `${decimal(weight / 10, 1)} g`;
const amount = (map, id) => map[id] ?? 0;
const muralContext = byId("mural-canvas").getContext("2d");
let muralSize, muralTargets;
let recentMuralStroke = null, muralStrokeTimeout;
const guidePreferenceKey = "stridekeep.mural-guide.v1";
try { byId("mural-guide-toggle").checked = localStorage.getItem(guidePreferenceKey) !== "off"; } catch {}
let muralScope = location.hash === "#guild-mural" ? "community" : "personal";
const dialog = byId("action-dialog");
const gameGrid = document.querySelector(".game-grid");
const viewLinks = document.querySelectorAll("[data-game-view]");
const gameViews = {
  home: ["find", "collection"],
  "edit-character": ["edit-character"],
  journal: ["journal"],
  workshop: ["workshop", "gear"],
  missions: ["missions", "contracts"],
  mural: ["mural"],
  "guild-expedition": ["guild-expedition"],
  diary: ["diary"],
  shop: ["shop"],
  market: ["market"],
  tournament: ["tournament"],
  leaderboard: ["leaderboard"],
};
const homeAnchors = new Set(["watch", "character", "profile", "mine", "collection", "find"]);
const inventoryTabs = [...document.querySelectorAll("[data-inventory-tab]")];
const inventoryAnchors = new Map(inventoryTabs.map(tab => [tab.getAttribute("aria-controls"), tab.dataset.inventoryTab]));
const catalogue = Object.entries(data.minerals);
const tierMembers = new Map(rules.rarities.map(tier => [
  tier, catalogue.filter(([, entry]) => entry.rarity === tier).map(([id]) => id)
]));

// Only the action which fills the last gap in a tier earns a moment on the rail.
// Revisiting the album, loading an old save or finding a duplicate must stay quiet.
let completionTimer;
function celebrateTier(item, previous, polished) {
  if (!item) return;
  const known = record => polished ? record?.polished : Boolean(record);
  if (known(previous[item.mineral])) return;
  const tier = data.minerals[item.mineral].rarity;
  const members = tierMembers.get(tier);
  if (!members?.every(id => known(state.records[id]))) return;
  const strip = byId("collection-complete");
  strip.textContent = t(tier) + " · " + t(polished ? "Polished" : "Raw") + " " + members.length + "/" + members.length;
  clearTimeout(completionTimer);
  completionTimer = setTimeout(() => strip.replaceChildren(), 3600);
}
const sourceMinerals = new Map(catalogue.filter(([, mineral]) => mineral.pigment).map(([id, mineral]) => [mineral.pigment, id]));
const listPages = { palette: 0 };
const searchKey = value => String(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const percentages = new Intl.NumberFormat(language, { maximumFractionDigits: 10 });
const chanceLabel = chance => `${percentages.format(chance)}%`;
const roughChance = new Intl.NumberFormat(language, { maximumSignificantDigits: 2 });      // a list of odds reads better without five decimals
const rarityOrder = ["Common", "Uncommon", "Rare", "Very Rare", "Exceptional", "Legendary", "Mythic", "Artifact"];
let storageOn = true;
let lockingOn = true;
let state = readSave(rules.create(data), true);
let selected = state.latest;
let emptyStrike = false;
let latestMilestone = null; // Only a live find has a trustworthy before/after record.
let inspectedPigment = null;
let lastCrush = null;
let journalSelection = null;
let journalFinish = "Raw";
let reviewedMission = null;
let selectedPigment = Object.keys(data.mural.needs)[0];
let selectedPixel = null;
let pendingAction;
let draftBackground;
let previewDye = null;

// Restarts the element's CSS animation, so a repeated event still shows.
function replay(node) {
  node.removeAttribute("data-pop");
  void node.offsetWidth;
  node.setAttribute("data-pop", "");
  // Left in place, the gained amount would stay in the purse's accessible name.
  clearTimeout(node.popTimer);
  node.popTimer = setTimeout(() => node.removeAttribute("data-pop"), 1800);
}

// One visible channel: the toast. The status line is kept off screen; it speaks to screen readers only
// when no toast carries the message (a painted pixel, which the mural itself already shows).
function announce(message, { toast = true, error = false, speak = false } = {}) {
  byId("feedback").setAttribute("aria-live", speak ? "polite" : "off");
  write("feedback", message);
  if (toast) notify({ title: message, error });
}

function syncLanguageLink() {
  const url = new URL(location.href);
  url.searchParams.set("lang", language === "pt-PT" ? "en" : "pt-PT");
  byId("language-switch").href = url.href;
}

function setInventoryTab(id, updateLocation = false) {
  const previous = inventoryTabs.find(tab => tab.getAttribute("aria-selected") === "true")?.dataset.inventoryTab;
  if (lastCrush && id !== (lastCrush.material ? "materials" : "pigments")) lastCrush = null;
  if (id !== "pigments") inspectedPigment = null;
  for (const tab of inventoryTabs) {
    const active = tab.dataset.inventoryTab === id;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute("aria-controls")).hidden = !active;
  }
  if (id !== previous) {
    renderFind();
    renderCollection();
  }
  if (updateLocation && gameGrid.dataset.homeMode !== "watch") {
    history.replaceState(history.state, "", `#inventory-${id}`);
    syncLanguageLink();
  }
}

const inventoryColumn = matchMedia("(min-width: 1001px)");
function markActivePage() {
  const view = gameGrid.dataset.view;
  const inInventory = ["journal", "diary"].includes(view) || location.hash === "#contracts";
  const section = inventoryColumn.matches && inInventory ? "home" :
    location.hash === "#contracts" ? "contracts" : view;
  for (const link of viewLinks) {
    if (link.hash === "#" + section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
inventoryColumn.addEventListener("change", markActivePage);

// A mark on the sections where something waits for the player.
function markNews() {
  const news = {
    missions: gameGrid.dataset.noteMissions && t("A reward to claim"),
    "guild-expedition": rules.tripStatus(state, data, Date.now()).phase === "back" && t("The crew is back"),
    tournament: StrideContest.waiting() && t("The contest is open"),
  };
  for (const [section, text] of Object.entries(news)) {
    const link = document.querySelector(`.play-nav a[href="#${section}"]`);
    if (Boolean(text) === "news" in link.dataset) continue;
    link.toggleAttribute("data-news", Boolean(text));
    if (text) link.setAttribute("aria-description", text); else link.removeAttribute("aria-description");
  }
}

function showGameView() {
  const anchor = location.hash.slice(1);
  const previous = gameGrid.dataset.view;
  const inventoryTab = inventoryAnchors.get(anchor);
  const view = homeAnchors.has(anchor) || inventoryTab ? "home" : ["personal-mural", "guild-mural"].includes(anchor) ? "mural" : Object.hasOwn(gameViews, anchor) ? anchor
    : Object.keys(gameViews).find((id) => gameViews[id].includes(anchor)) ?? "home";
  const panels = gameViews[view];
  gameGrid.dataset.view = view;
  if (view === "mural") {
    const scope = anchor === "guild-mural" ? "community" : "personal";
    if (muralScope !== scope) {
      muralScope = scope;
      selectedPixel = null;
      byId("pixel-pulse").hidden = true;
    }
    renderMural();
  }
  for (const panel of byId("panorama-full").children) panel.hidden = !panels.includes(panel.id);
  StridePanorama.route(view, anchor);
  // Leaving the editor without saving keeps the look being tried; Save and Cancel end it.
  if (previous === "edit-character" && view !== previous) {
    outfitDraft = discardDraft ? null : { look: readOutfit(), background: draftBackground };
    discardDraft = false;
  }
  if (view === "edit-character" && previous !== view) openWardrobe();
  if (view === "home") {
    if (inventoryTab || anchor === "collection") setInventoryTab(inventoryTab ?? "minerals");
    if (anchor === "find") {
      setInventoryTab("minerals");
      byId("find-more").open = true;
    }
  }
  if (view === "home" || view === "missions") renderMissions();
  if (view === "missions") renderContracts();
  if (view === "journal") {
    if (previous !== view && !journalSelection && !byId("journal-query").value && !byId("journal-discovered").checked) {
      const latestId = state.items.find(item => item.id === state.latest)?.mineral;
      const index = catalogue.findIndex(([id]) => latestId ? id === latestId : state.records[id]);
      if (index >= 0) {
        journalSelection = catalogue[index][0];
      }
    }
    renderJournal();
    if (previous !== view && StridePanorama.height === "full") StridePanorama.reveal(byId("journal-list"), byId("journal-list").querySelector("[aria-pressed=true]"));
  }
  if (view === "shop") renderShop();
  if (view === "guild-expedition") StrideExpedition.render();
  if (view === "diary") StrideDiary.render();
  if (view === "tournament") StrideContest.render();
  if (view === "workshop") {
    renderRecipes();
    renderPalette();
    renderGear();
  }
  markActivePage();
  syncLanguageLink();
  StridePanorama.refresh();
  requestAnimationFrame(() => {
    if (location.hash.slice(1) !== anchor) return;
    const target = inventoryTab ? "collection" : anchor === "character" ? "profile" : anchor;
    if (target !== view && panels.includes(target)) StridePanorama.reveal(byId("panorama-full"), byId(target), "start");
    window.scrollTo(0, 0);
    if (view === "edit-character" && previous !== view) byId("edit-character-title").focus({ preventScroll: true });
    if (view === "home" && previous === "edit-character") byId("profile-name").focus({ preventScroll: true });
    if (anchor === "find") byId("find-context").focus({ preventScroll: true });
    if (anchor === "journal" && StridePanorama.height === "full") byId("panorama-chapter").querySelector("strong").focus({ preventScroll: true });
  });
}

function readSave(fallback, initialise = false) {
  if (storageOn) {
    try {
      const raw = localStorage.getItem(storageKey);
      const restored = rules.restore(raw, data, fallback);
      // A save that cannot be read is copied aside before any action can overwrite it.
      if (initialise && raw !== null && restored === fallback) {
        try { localStorage.setItem(storageKey + ".unreadable", raw); } catch {}
        setTimeout(() => announce("Your earlier progress could not be read. A copy was kept in this browser.", { error: true }), 0);
      }
      if (initialise && (raw === null || restored !== fallback) && raw !== JSON.stringify(restored)) {
        try { localStorage.setItem(storageKey, JSON.stringify(restored)); } catch { storageOn = false; }
      }
      return restored;
    } catch {
      storageOn = false;
    }
  }
  return fallback;
}

function save(immediate = false, fromServer = false) {
  if (storageOn) {
    try {
      const before = fromServer && localStorage.getItem(storageKey);
      localStorage.setItem(storageKey, JSON.stringify(state));
      if (fromServer) globalThis.StrideCloud?.received(before);
      else globalThis.StrideCloud?.changed(immediate);
    } catch {
      // Said once where the player looks: the footer line alone sits below the fold.
      if (storageOn) notify({ title: t("Progress is not being saved"), lines: [t("This browser refused storage. Export your save before closing the tab.")] });
      storageOn = false;
    }
  }
  write("save-status", storageOn ? "Progress is stored in this browser." : "Progress lasts while this tab is open.");
}

// Pop-ups: one card per action, shown in the game itself. They are the player's feedback whatever
// started the action (a button here, or later a chat command through the server), so a silent or
// rate-limited chat bot never leaves anyone guessing. `notify` takes plain data for that reason.
// `stream: true` also shows the card on the streamer's overlay. It never goes to chat.
function notify({ title, tag = "", rarity = "", art = "", lines = [], purity, error = false, stream = false, find = null, strike = false }) {
  // On stream a player goes by their Twitch name when signed in; the character's name otherwise.
  if (stream) StrideFeed.event({ player: globalThis.StrideCloud?.name() ?? state.character?.name ?? t("New miner"), title: t(title), tag, rarity, art, lines, ...(find && { find }) });
  const card = element("div", "action-toast");
  if (strike) card.dataset.strike = "";
  if (error) card.dataset.kind = "error";
  if (rarity) card.dataset.rarity = rarity;
  if (art) {
    const image = element("img");
    image.src = art; image.alt = ""; image.width = image.height = 40;
    if (purity !== undefined) purityArt(image, purity);
    card.append(image);
  }
  const copy = element("div", "action-toast-copy");
  const head = element("div", "action-toast-head");
  head.append(element("strong", "", title));
  if (tag) head.append(element("span", "action-toast-tag", tag));
  copy.append(head, ...lines.map(line => element("span", "", line)));
  card.append(copy);
  const stack = byId("action-toasts");
  stack.append(card);
  while (stack.childElementCount > 3) stack.firstElementChild.remove();
  setTimeout(() => card.remove(), 7000);
}
globalThis.StrideNotify = notify;

function notifyFind(item, strike) {
  const mineral = data.minerals[item.mineral];
  // The stream sees the finds worth stopping for, as a card: a Rare or better mineral, or any specimen of 99% purity and up
  // (one strike in a hundred). Common ones stay in the player's own game.
  const pure = item.purity >= 10000 ? "perfect" : item.purity >= 9900 ? "high" : "";
  notify({ title: t(mineral.name), tag: t(mineral.rarity), rarity: mineral.rarity, art: sprite(item), purity: item.purity, strike,
    stream: Boolean(pure) || rarityOrder.indexOf(mineral.rarity) >= rarityOrder.indexOf("Rare"),
    find: { purity: percent(item.purity), weight: grams(item.weight), pure, item: { mineral: item.mineral, purity: item.purity, weight: item.weight, polished: Boolean(item.polished) } },
    lines: [t("Purity") + " " + percent(item.purity) + " · " + grams(item.weight)] });
}

let discoveryTimeout;
function showWatchDiscovery(item) {
  if (gameGrid.dataset.homeMode !== "watch" || !item) return;
  const mineral = data.minerals[item.mineral];
  if (rarityOrder.indexOf(mineral.rarity) < rarityOrder.indexOf("Rare")) return;
  const plate = byId("watch-discovery-template").content.firstElementChild.cloneNode(true);
  plate.dataset.rarity = mineral.rarity;
  purityArt(plate.querySelector("img"), item.purity).src = sprite(item);
  plate.querySelector(".discovery-tier").textContent = t(mineral.rarity);
  plate.querySelector(".discovery-name").textContent = t(mineral.name);
  const miner = state.character?.name ?? t("New miner");
  const pt = language === "pt-PT";
  plate.querySelector(".discovery-miner").textContent = pt ? `Descoberto por ${miner}` : `Found by ${miner}`;
  const quote = rules.salePrice(item, data).toLocaleString(language);
  const stats = [[t("Purity"), percent(item.purity)], [t("Weight"), grams(item.weight)],
    [pt ? "Venda em bruto" : "Raw sale", t`${quote} coins`]];
  plate.querySelectorAll(".discovery-stats > div").forEach((field, index) => {
    field.querySelector("dt").textContent = stats[index][0];
    field.querySelector("dd").textContent = stats[index][1];
  });
  plate.style.setProperty("--discovery-purity", (item.purity / 100) + "%");
  const output = byId("watch-discovery");
  output.replaceChildren(plate);
  clearTimeout(discoveryTimeout);
  discoveryTimeout = setTimeout(() => output.replaceChildren(), 12000);
}

// Also serialize broadcasts and player actions where Web Locks are unavailable.
// In particular, a pixel broadcast can arrive before the RPC confirms its owner.
let localActions = Promise.resolve();
function withSaveLock(operation) {
  if (storageOn && lockingOn && navigator.locks) {
    let started = false;
    return navigator.locks.request(storageKey, () => {
      started = true;
      return operation();
    }).catch(error => {
      if (started) throw error;
      lockingOn = false;
      return withSaveLock(operation);
    });
  }
  const pending = localActions.then(operation);
  localActions = pending.catch(() => {});
  return pending;
}

async function sharedStroke(here, action, landing, draft) {
  const pixels = action.type === "wash-brush"
    ? rules.brushStroke(rules.muralBoard(state, data), action.pigment, landing)
    : [landing];
  const slow = setTimeout(announce, 400, "Painting…", { speak: true });
  const replies = await StrideCloud.paint(here.name, here.event, pixels, action.pigment).finally(() => clearTimeout(slow));
  if (!replies) throw Error(t("Sync your account before painting this mural."));
  const accepted = pixels.filter((_, index) => replies[index] === true);
  if (accepted.length === pixels.length) return { result: draft, landing };
  const message = replies.includes(null)
    ? "Some pixels could not be confirmed. You kept their pigment."
    : "Another player painted first. You kept the pigment for those pixels.";
  if (!accepted.length) throw Error(t(message));
  // A wide brush can succeed on either side of a contested cell.
  const unlocked = [];
  let next = state;
  for (const pixel of accepted) {
    const step = rules.apply(next, data, { ...action, type: "paint", pixel });
    next = step.state;
    unlocked.push(...step.unlocked);
  }
  announce(message, { error: true });
  return { result: { state: next, unlocked }, landing: accepted[0] };
}

function run(action) {
  const place = StrideCommunity.directory(state), here = place.groups[place.active];
  const painting = action.type === "paint" || action.type === "wash-brush";
  const communityPaint = painting && action.scope !== "personal";
  if (action.type === "community-sync") action.group = place.active;
  // A channel's mural is shared: a pixel only counts for everyone when the server knows who painted it.
  if (communityPaint && here.shared && !globalThis.StrideCloud?.name()) {
    notify({ title: t("Sign in with Twitch to paint here"), lines: [t("This mural is shared by the whole community. Use the Sign in button at the top.")], error: true });
    return false;
  }
  if (action.type === "paint") action.muralId = rules.muralBoard(state, data, action.scope)?.mural.id;
  const applyAction = async () => {
    let success = false, before, result;
    try {
      state = readSave(state);
      if (action.type === "reset") {
        lastCrush = null;
        latestMilestone = null;
        byId("collection-complete").replaceChildren();
        state = { ...rules.create(data), nextId: state.nextId };
        selected = null;
        inspectedPigment = null;
        selectedPigment = Object.keys(data.mural.needs)[0];
        recentMuralStroke = null;
        selectedPixel = null;
        if (gameGrid.dataset.view === "edit-character") openWardrobe();
        announce("A new playtest has started.");
      } else {
        const consumed = action.type === "crush" ? state.items.find((item) => item.id === action.id) : undefined;
        const currentPlace = StrideCommunity.directory(state);
        const group = currentPlace.groups[currentPlace.active];
        if (communityPaint && (place.active !== currentPlace.active || here.event !== group.event ||
            here.name !== group.name || here.shared !== group.shared)) {
          throw Error(t("Select the pixel again."));
        }
        const priorStock = painting ? amount(state.pigments, action.pigment) : 0;
        let landing = painting ? action.pixel ?? rules.nextMuralPixel(state, data, action.pigment, action.scope) : null;
        const levelBefore = rules.rank(state).level;
        const previousRecords = state.records;
        before = state;
        result = rules.apply(state, data, action);
        if (communityPaint && group.shared) {
          ({ result, landing } = await sharedStroke(group, action, landing, result));
        }
        state = result.state;
        if (action.type === "polish") celebrateTier(state.items.find(item => item.id === action.id), previousRecords, true);
        // A new level gets its own moment; the pieces it opens follow as their own cards.
        if (rules.rank(state).level > levelBefore) notify({ title: t`Level ${rules.rank(state).level}`, tag: t("Level up"), stream: true });
        if (lastCrush && !amount(lastCrush.material ? state.materials : state.pigments, lastCrush.id)) lastCrush = null;
        if (consumed) {
          lastCrush = { ...rules.crushOutput(consumed, data), mineral: consumed.mineral };
          inspectedPigment = lastCrush.material ? null : lastCrush.id;
          setInventoryTab(lastCrush.material ? "materials" : "pigments");
        }
        if (action.type === "claim") reviewedMission = action.mission;
        if (action.type === "barter") inspectedPigment = rules.crewOffers[action.pigment];
        if (action.type === "wash-brush") selectedPixel = null;
        if (landing !== null) {
          selectedPixel = null;
          selectedPigment = action.pigment;
          muralScope = action.scope ?? "community";
          if (muralScope === "community") StrideCommunityUI.enter();    // a stroke from a mission or the quick panel lands on the painting, not the list
          if (action.pixel === undefined && gameGrid.dataset.homeMode !== "watch") location.hash = muralScope === "personal" ? "mural" : "guild-mural";
          muralSize = rules.muralBoard(state, data, muralScope).mural.gridSize;
          recordMuralStroke(landing, action.pigment, priorStock);
          const board = rules.muralBoard(state, data, muralScope);
          if (muralScope === "community" && !rules.muralProgress(state, data, muralScope).left)
            StrideFeed.event({ player: state.character?.name ?? t("New miner"), title: t(board.mural.name), tag: t("Mural complete"), rarity: "", art: "", lines: [] });
        }
        if (action.type === "mine") emptyStrike = Boolean(result.empty);      // stays on screen until the next strike
        if (result.empty) {
          notify({ title: t("Nothing this time"), lines: [t("The strike found no mineral. A better pickaxe misses less often.")], strike: true });
        } else if (["mine", "collect", "expedition-claim"].includes(action.type)) {
          selected = state.latest;
          const found = current();
          celebrateTier(found, previousRecords, false);
          const prior = found && previousRecords[found.mineral];
          latestMilestone = found && (!prior || found.purity > prior.purity)
            ? { id: found.id, kind: prior ? "record" : "discovery" } : null;
          inspectedPigment = null;
          setInventoryTab("minerals");
          byId("find-more").open = false;
          if (action.type === "mine") showWatchDiscovery(current());
          if (current()) notifyFind(current(), action.type === "mine");
        }
        const acquired = consumed ? data.minerals[consumed.mineral].pigment : action.type === "mix" ? action.recipe : null;
        if (action.type === "mix" && inspectedPigment && !amount(state.pigments, inspectedPigment)) inspectedPigment = acquired;
        if (acquired && Object.hasOwn(rules.muralBoard(state, data, muralScope)?.mural.needs ?? {}, acquired)) {
          selectedPigment = acquired;
          selectedPixel = null;
        }
        if (action.type === "new-personal-mural" || (action.type.startsWith("community-") && action.type !== "community-sync")) selectedPixel = null;
        if (result.mould) {
          const { piece, tier, coins } = result.mould;
          notify({ title: t(pieceNames[piece] ?? piece), tag: t(coins ? "Spare mould" : "Mould found"), rarity: tier, art: galleryIcon(piece) ?? "",
            lines: [coins ? t`Sold for ${coins} coins.` : t("A new piece to paint is in your wardrobe.")] });
        }
        for (const { piece } of result.unlocked ?? []) notify({ title: t(pieceNames[piece] ?? piece), tag: t("Unlocked"), art: galleryIcon(piece) ?? "", lines: [t("New piece in your wardrobe.")] });
        // A find, an empty strike and a painted pixel are already shown where the player looks: no second card for them.
        const shown = result.empty || ["mine", "collect", "buy-tip", "fit-tip"].includes(action.type) || action.type.startsWith("expedition-");      // the shop panel and the expedition screen already show the result
        if (result.message) announce(result.message, { toast: !shown && !painting, speak: painting });
      }
      save(communityPaint && here.shared, action.type === "community-sync");
      success = true;
      StrideDiary.record(action, before, state, result);
    } catch (error) {
      announce(error.message, { error: true });
    }
    render();
    if (success && action.type === "mine") {
      const mineral = !emptyStrike && data.minerals[current()?.mineral];
      globalThis.StrideFeedback?.strike(data.tools[state.equipped].art, mineral?.rarity ?? null);
    }
    if (success && action.type === "crush" && gameGrid.dataset.view === "home") {
      const target = StridePanorama.height === "third" ? byId("panorama-quick") : byId("crush-result");
      target.scrollTop = 0;
      target.querySelector(".crush-receipt-name")?.focus({ preventScroll:true });
    }
    return success;
  };
  return withSaveLock(applyAction).catch(error => {
    announce(error.message, { error: true });
    return false;
  });
}

function element(tag, className = "", text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = t(text);
  return node;
}

function button(label, disabled = false) {
  const node = element("button", "", label);
  node.type = "button";
  node.disabled = disabled;
  return node;
}

function option(value, label) {
  const node = element("option", "", label);
  node.value = value;
  return node;
}

// Purity shows on the specimen itself. Every image of a specimen goes through here; the look is one
// rule in ui-system.css (.purity-art), so it is the same in the bag, the find sheet and the pop-ups.
function purityArt(node, purity) {
  node.classList.add("purity-art");
  node.style.setProperty("--purity", purity / 10000);
  return node;
}

const purityTier = purity => purity < 3334 ? "low" : purity < 6667 ? "mid" : "high";      // the colour of every purity bar
function sprite(item) {
  return `mineral-art/${item.polished ? "polished/" : ""}${item.mineral}.png`;
}

function specimenFinish(item) {
  if (item.finish === "high-gloss") return "High gloss";
  return item.polished ? "Polished" : "Raw";
}

function current() {
  return state.items.find((item) => item.id === selected);
}

function coinAmount(value) {
  return value === 1 ? t("1 coin") : t`${value} coins`;
}

function specimenOffers(item) {
  const fee = rules.polishFee(item, data);
  const output = rules.crushOutput(item, data);
  const powderStock = amount(state.materials, "diamond-powder");
  return {
    fee, output, price: rules.salePrice(item, data), powderStock,
    canPolish: !item.polished && state.coins >= fee,
    canCrush: !item.polished && Boolean(output) && !item.protected,
    canSell: !item.protected && !item.polished,          // a polished piece is for other players, never sold for coins
    canFinish: item.polished && item.finish !== "high-gloss" && powderStock > 0,
  };
}

function listPage(key, matches, size) {
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const page = listPages[key] = Math.min(listPages[key], pages - 1);
  const controls = byId(key + "-pages");
  // Keep the same buttons when changing pages so keyboard focus stays on the pager.
  if (!controls.firstChild) {
    for (const [direction, label] of [[-1, "Previous"], [1, "Next"]]) {
      const control = button(label);
      control.addEventListener("click", () => {
        listPages[key] += direction;
        renderPalette();
      });
      controls.append(control);
      if (direction < 0) {
        const status = element("span");
        status.setAttribute("aria-live", "polite");
        controls.append(status);
      }
    }
  }
  const [previous, count, next] = controls.children;
  previous.disabled = page <= 0;
  next.disabled = page >= pages - 1;
  previous.hidden = next.hidden = pages === 1;
  const start = page * size;
  count.textContent = matches.length ? t`${start + 1}–${Math.min(start + size, matches.length)} of ${matches.length}` : t("No results");
  return matches.slice(start, start + size);
}

function renderMine() {
  byId("mine").style.setProperty("--mine-art", `url("${new URL(data.mine.art, document.baseURI).href}")`);
  byId("panorama-drawer").style.setProperty("--equipped-pick", `url("${new URL(data.tools[state.equipped].art, document.baseURI).href}")`);
  tickMining();
}

// A wait reads in seconds while short and as minutes:seconds once it is long.
const clock = ms => { const s = Math.ceil(ms / 1000); return s < 60 ? s + "s" : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

let bagSort = (() => { try { return localStorage.getItem("stridekeep.bag-sort") ?? "recent"; } catch { return "recent"; } })();

// The order the player chose for the bags, used by the inventory and by the one-third summary. A find keeps its place in the save.
function sortedBag(items) {
  const rarityOf = item => rarityOrder.indexOf(data.minerals[item.mineral].rarity);
  const orders = { recent: () => 0, rarity: (a, b) => rarityOf(b) - rarityOf(a) || b.purity - a.purity, purity: (a, b) => b.purity - a.purity,
    value: (a, b) => rules.salePrice(b, data) - rules.salePrice(a, data) };
  return items.slice().sort(orders[bagSort] ?? orders.recent);
}

const pageTitle = t(document.title);
function tickMining() {
  const control = byId("mine-button");
  const cooldown = Math.max(0, state.mineReadyAt - Date.now());
  byId("mining-status").hidden = !state.mining && !cooldown;
  byId("mining-meter").hidden = !state.mining;
  if (!state.mining) {
    // A full general bag stops mining; the button says so instead of failing when pressed.
    const full = state.items.filter(item => !item.protected).length >= rules.bags.general;
    control.disabled = cooldown > 0 || full;
    control.textContent = t(full ? "Bag full" : "Mine");
    control.toggleAttribute("data-short", full);
    // The rail has no room for a sentence on a phone, so the button carries the seconds.
    if (cooldown) control.dataset.cooldown = clock(cooldown);
    else delete control.dataset.cooldown;
    const label = cooldown ? t`Ready to mine again in ${clock(cooldown)}` : "";
    if (byId("mining-label").textContent !== label) write("mining-label", label);
    // The game often sits in a background tab beside the stream: the tab's title says when a strike is ready.
    const title = (cooldown || full ? "" : t("Ready to mine") + " · ") + pageTitle;
    if (document.title !== title) document.title = title;
    return;
  }
  const remaining = Math.max(0, state.mining.endsAt - Date.now());
  const label = remaining ? t`${Math.ceil(remaining / 1000)}s remaining` : t("Find ready");
  if (byId("mining-label").textContent !== label) write("mining-label", label);
  byId("mining-meter").value = Math.max(0, 1 - remaining / (rules.mineSeconds(data, state.equipped) * 1000));
  delete control.dataset.cooldown;
  control.disabled = remaining > 0;
  control.textContent = t(remaining > 0 ? "Mining…" : "Collect find");
}

function neededPigments() {
  const needed = new Set();
  for (const scope of ["personal", "community"]) {
    const board = rules.muralBoard(state, data, scope);
    if (!board) continue;
    for (const [colour, targets] of Object.entries(board.mural.needs)) {
      const outstanding = targets.length - amount(board.painted, colour) - amount(state.pigments, colour);
      if (outstanding <= 0) continue;
      needed.add(colour);
      for (const [pigment, units] of Object.entries(data.recipes[colour]?.ingredients ?? {})) {
        if (units * outstanding > amount(state.pigments, pigment)) needed.add(pigment);
      }
    }
  }
  return needed;
}

function renderMineralHints(container, mineral) {
  const pigment = mineral.pigment;
  const needed = pigment && neededPigments().has(pigment);
  container.hidden = !needed;
  container.textContent = needed ? t`Colour needed · ${data.pigments[pigment].name}` : "";
}

function activeCrushResult(tab) {
  if (!lastCrush || tab !== (lastCrush.material ? "materials" : "pigments")) return null;
  const stock = lastCrush.material ? state.materials : state.pigments;
  if (!amount(stock, lastCrush.id)) lastCrush = null;
  return lastCrush && (lastCrush.material || inspectedPigment === lastCrush.id) ? lastCrush : null;
}

function openDrawerPage(anchor, full = false) {
  const url = new URL(location.href);
  url.hash = anchor;
  url.searchParams.set("drawer", full ? "full" : StridePanorama.height);
  if (url.href !== location.href) history.pushState(history.state, "", url);
  showGameView();
  const target = StridePanorama.height === "full" ? byId("panorama-chapter").querySelector("strong") :
    byId("panorama-quick").querySelector("select,button:enabled");
  target?.focus({ preventScroll:true });
}

function crushDestination(output) {
  if (output.material) {
    const piece = state.items.find(item => item.polished && item.finish !== "high-gloss");
    if (piece) return [t`Inspect ${data.minerals[piece.mineral].name} for finishing`, () => {
      selected = piece.id;
      openDrawerPage("find", true);
    }];
    return [t`View ${data.minerals[output.mineral].name} record`, () => {
      journalSelection = output.mineral;
      journalFinish = "Raw";
      byId("journal-query").value = "";
      openDrawerPage("journal", true);
    }];
  }
  const scopes = [muralScope, muralScope === "personal" ? "community" : "personal"];
  for (const scope of scopes) {
    const board = rules.muralBoard(state, data, scope);
    if (board && rules.nextMuralPixel(state, data, output.id, scope) !== null) {
      return [t`Open ${board.mural.name}`, () => {
        muralScope = scope;
        selectedPigment = output.id;
        selectedPixel = null;
        openDrawerPage(scope === "personal" ? "mural" : "guild-mural");
      }];
    }
  }
  const matches = Object.entries(data.recipes).filter(([, recipe]) => Object.hasOwn(recipe.ingredients, output.id));
  const recipe = matches.find(([, candidate]) => rules.hasStock(state, candidate.ingredients)) ?? matches[0];
  if (recipe) return [t`View recipe · ${recipe[1].name}`, () => {
    byId("recipe-query").value = "";
    byId("recipe-ready").checked = false;
    StridePanoramaQuick.selectRecipe(recipe[0]);
    openDrawerPage("workshop");
  }];
  return [t("Try clothing dye"), () => {
    previewDye = output.id;
    openDrawerPage("edit-character", true);
  }];
}

function crushReceiptModel(output) {
  const held = amount(output.material ? state.materials : state.pigments, output.id);
  const [label, open] = crushDestination(output);
  return {
    art: output.material ? { kind: "material" } : { kind: "pigment", color: data.pigments[output.id].color },
    source: t`From ${data.minerals[output.mineral].name}`,
    name: "+" + output.amount + " × " + t(output.name),
    stock: t`${held} in stock`,
    destination: { label, open },
    inventory: {
      label: t(output.material ? "View materials" : "Pigment uses"),
      open() {
        lastCrush = null;
        openDrawerPage(output.material ? "inventory-materials" : "inventory-pigments", true);
        renderFind();
        focusInspector();
      },
    },
  };
}

function renderFind() {
  if (!current()) selected = state.items.find((item) => item.id === state.latest)?.id ?? state.items[0]?.id;
  const item = current();
  const tab = inventoryTabs.find(control => control.getAttribute("aria-selected") === "true")?.dataset.inventoryTab;
  const receipt = activeCrushResult(tab);
  const receiptHost = byId("crush-result");
  receiptHost.hidden = !receipt;
  window.StrideHomeDrawer?.renderReceipt(receiptHost, receipt ? crushReceiptModel(receipt) : null);
  if (receipt) {
    for (const id of ["empty-find","find-details","material-details","pigment-details","show-latest-find"]) byId(id).hidden = true;
    write("find-context", "Crushing result");
    return;
  }
  if (!amount(state.pigments, inspectedPigment)) {
    inspectedPigment = tab === "pigments" ? Object.keys(data.pigments).find(id => amount(state.pigments, id) > 0) : null;
  }
  byId("material-details").hidden = tab !== "materials";
  byId("pigment-details").hidden = !inspectedPigment;
  if (tab === "materials" || tab === "pigments") {
    byId("find-details").hidden = byId("show-latest-find").hidden = true;
    byId("empty-find").hidden = tab === "materials" || Boolean(inspectedPigment);
    write("find-context", tab === "materials" ? "Materials" : "Inventory pigment");
    if (tab === "materials") write("material-detail-stock", t`${amount(state.materials, "diamond-powder")} in stock`);
    else if (inspectedPigment) renderPigmentDetails(inspectedPigment);
    else write("empty-find", "Crush a raw mineral to add a pigment.");
    return;
  }
  byId("find-details").hidden = !item;
  byId("empty-find").hidden = Boolean(item);
  byId("find-rarity").hidden = !item;
  byId("show-latest-find").hidden = !item || item.id === state.latest || !state.items.some(candidate => candidate.id === state.latest);
  if (!item) {
    write("find-context", "Equipped pickaxe");
    const tool = data.tools[state.equipped];
    const art = element("img");
    art.src = tool.art;
    art.alt = "";
    const intro = element("span", "drawer-first-find");
    intro.append(element("strong", "", tool.name), element("span", "",
      state.stats.mined > 0 ? "Mine again to inspect another mineral." : "Mine to see your first raw mineral, its purity and weight."));
    byId("empty-find").replaceChildren(art, intro);
    return;
  }
  const mineral = data.minerals[item.mineral];
  const record = state.records[item.mineral] ?? item;
  const finish = specimenFinish(item);
  const image = byId("find-sprite");
  image.setAttribute("src", sprite(item));
  image.alt = `${t(mineral.name)} · ${t(finish)}`;
  purityArt(image, item.purity);
  image.parentElement.dataset.finish = item.finish ?? "";
  write("find-context", item.origin ?? (item.id === state.latest ? emptyStrike ? "Previous find" : "Latest find" : "From your collection"));
  write("find-name", mineral.name);
  write("find-state", finish);
  write("find-rarity", mineral.rarity);
  byId("find-rarity").dataset.rarity = mineral.rarity;
  byId("find-purity").value = item.purity / 100;
  byId("find-purity").textContent = percent(item.purity);
  write("purity-label", percent(item.purity));
  byId("find-purity").closest(".find-purity-group").dataset.tier = purityTier(item.purity);
  write("find-weight", grams(item.weight));
  write("find-best", percent(record.purity));
  write("find-heaviest", grams(record.weight));
  renderMineralHints(byId("find-hints"), mineral);
  const offer = specimenOffers(item);
  const needed = !byId("find-hints").hidden;
  byId("find-hints").hidden = true;
  const fee = offer.fee;
  byId("polish-button").disabled = !offer.canPolish;
  byId("polish-button").toggleAttribute("data-short", !item.polished && !offer.canPolish);     // short of coins: red, not merely plain
  byId("polish-button").hidden = item.polished;
  byId("polish-funding").hidden = item.polished || state.coins >= fee;
  if (!byId("polish-funding").hidden) write("polish-funding", t`Balance ${coinAmount(state.coins)}` + " · " + t("Sell a spare specimen or claim a mission reward to pay for polishing."));
  byId("polish-offer").hidden = item.polished;
  if (!item.polished) write("polish-offer", t("A polished specimen is for your collection and for the player market, which is not open yet: it can no longer be crushed or sold for coins."));
  const polishLabel = fee === 1 ? "Polish · 1 coin" : t`Polish · ${fee} coins`;
  write("polish-button", item.polished ? "Polished" : polishLabel);
  byId("collector-note").hidden = !mineral.collectibleOnly;
  byId("crush-button").hidden = item.polished || Boolean(mineral.collectibleOnly);
  byId("crush-button").disabled = !offer.canCrush;
  byId("sell-button").disabled = !offer.canSell;
  byId("sell-button").hidden = item.polished;
  // The pouch move as a real button; when the target is full, the button says so.
  const pouched = state.items.filter(piece => piece.protected).length, loose = state.items.length - pouched;
  const noRoom = item.protected ? loose >= rules.bags.general : pouched >= rules.bags.special;
  byId("move-button").disabled = noRoom;
  byId("move-button").toggleAttribute("data-short", noRoom);
  byId("move-button").textContent = t(item.protected ? "General bag" : "Special pouch") + " · " + (noRoom
    ? t("Full") + " " + (item.protected ? `${loose}/${rules.bags.general}` : `${pouched}/${rules.bags.special}`) : t(item.protected ? "Move back" : "Keep") + " ★");
  byId("market-note").hidden = !item.polished;
  write("crush-button", mineral.material ? "Crush for powder" : "Crush");
  byId("find-output").hidden = item.polished || !offer.output;
  if (!byId("find-output").hidden) {
    const { name, id, amount: units, material } = offer.output;
    const held = amount(material ? state.materials : state.pigments, id);
    const art = byId("find-output-art");
    art.className = material ? "stock-material-icon" : "recipe-powder";
    if (!material) swatch(art, data.pigments[id]);
    write("find-output-label", needed ? (language === "pt-PT" ? "Cor necessária para um mural" : "Colour needed for a mural") :
      material ? "Crush for powder" : "Crush for pigment");
    write("find-output-name", units + " × " + t(name));
    write("crush-quote", t`${held} in stock`);
  }
  byId("crush-button").toggleAttribute("data-needed", Boolean(needed) && !byId("find-output").hidden);
  write("sell-button", t`Sell · ${offer.price} coins`);
  byId("finish-controls").hidden = !item.polished || item.finish === "high-gloss";
  byId("finish-button").disabled = !offer.canFinish;
  write("finish-stock", t`Diamond Powder · ${offer.powderStock} available`);
}

function renderCollection() {
  const rarityOf = item => rarityOrder.indexOf(data.minerals[item.mineral].rarity);
  const items = sortedBag(state.items).map((item) => {
    const mineral = data.minerals[item.mineral];
    const stateLabel = specimenFinish(item);
    const control = button("");
    control.dataset.rarity = mineral.rarity;
    control.dataset.specimen = item.id;
    control.tabIndex = item.id === selected ? 0 : -1;
    control.dataset.state = stateLabel;
    control.setAttribute("aria-pressed", String(item.id === selected));
    control.setAttribute("aria-label", t(mineral.name) + ", " + t(mineral.rarity) + ", " + t(stateLabel) + ", " + percent(item.purity) + " " + t("purity") + ", " + grams(item.weight));
    const icon = element("span", "specimen-icon");
    icon.style.backgroundImage = `url("${sprite(item)}")`;
    purityArt(icon, item.purity);
    control.title = control.getAttribute("aria-label");
    icon.setAttribute("aria-hidden", "true");
    const purity = element("span", "slot-purity");          // the purity bar under every specimen
    purity.style.setProperty("--purity", item.purity / 10000);
    purity.dataset.tier = purityTier(item.purity);
    purity.setAttribute("aria-hidden", "true");
    // The star moves a piece between the bags in one tap; the same action is a button in the specimen sheet.
    const star = element("span", "slot-star", item.protected ? "★" : "☆");
    star.dataset.star = item.id;
    star.title = t(item.protected ? "Move to the general bag" : "Store in the special pouch") + " (S)";
    control.append(icon, purity, star);
    control.dataset.bag = item.protected ? "special" : "general";
    return control;
  });
  const general = items.filter(control => control.dataset.bag === "general"), special = items.filter(control => control.dataset.bag === "special");
  fillSlots("specimens", general, rules.bags.general);
  fillSlots("special-specimens", special, rules.bags.special);
  byId("empty-collection").hidden = items.length > 0;
  write("collection-count", `${general.length} / ${rules.bags.general}`);
  write("special-count", `${special.length} / ${rules.bags.special}`);
  byId("collection-count").toggleAttribute("data-full", general.length >= rules.bags.general);
  byId("special-count").toggleAttribute("data-full", special.length >= rules.bags.special);
  const forSale = state.items.filter(item => !item.protected && !item.polished);
  const kept = forSale.filter(item => rarityOf(item) >= rarityOrder.indexOf("Rare")).length;
  byId("sell-common-button").disabled = forSale.length - kept < 1;
  byId("sell-all-button").hidden = kept < 1;                    // only when the bag holds something a careless sale could lose
  byId("bag-full").hidden = general.length < rules.bags.general;
  // With only polished pieces left, selling and crushing are not possible: say what is.
  write("bag-full", forSale.length ? "Bag full: sell or crush a specimen to mine again." : "Bag full of polished pieces: move one to the special pouch to mine again.");
  const pigments = Object.entries(data.pigments).filter(([id]) => amount(state.pigments, id) > 0).map(([id, pigment], index) => {
    const stock = amount(state.pigments, id);
    const control = button("");
    control.dataset.stockPigment = id;
    control.setAttribute("aria-pressed", String(inspectedPigment === id));
    control.tabIndex = (inspectedPigment ? inspectedPigment === id : index === 0) ? 0 : -1;
    control.title = t`${pigment.name} · ${stock} in stock`;
    control.setAttribute("aria-label", control.title);
    control.append(swatch(element("span", "swatch recipe-powder"), pigment), element("span", "pigment-quantity", `×${stock}`));
    return control;
  });
  fillSlots("pigment-stock", pigments);
  byId("empty-pigment-stock").hidden = pigments.length > 0;

  const materials = Object.entries(data.materials).filter(([id]) => amount(state.materials, id) > 0).map(([id, material]) => {
    const chip = element("li", "stock-pigment stock-material");
    chip.dataset.stockMaterial = id;
    chip.append(element("span", "stock-material-icon"), element("span", "stock-name", material.name),
      element("strong", "stock-quantity", `×${amount(state.materials, id)}`));
    return chip;
  });
  byId("material-stock").replaceChildren(...materials);
  byId("empty-material-stock").hidden = materials.length > 0;
}

function fillSlots(id, cells, size = 12) {
  const slots = cells.slice();
  while (slots.length < size) {
    const empty = element("span", "empty-slot");
    empty.setAttribute("aria-hidden", "true");
    slots.push(empty);
  }
  byId(id).replaceChildren(...slots);
}

function renderPigmentDetails(id) {
  const pigment = data.pigments[id];
  write("stock-pigment-name", pigment.name);
  write("stock-pigment-count", t`${amount(state.pigments, id)} in stock`);
  swatch(byId("stock-pigment-swatch"), pigment);
  const actions = byId("pigment-actions");
  actions.replaceChildren();
  const uses = element("div", "pigment-uses");
  for (const scope of ["personal", "community"]) {
    if (rules.nextMuralPixel(state, data, id, scope) === null) continue;
    const place = button(scope === "personal" ? "Paint personal mural" : "Paint community mural");
    place.dataset.place = id;
    place.dataset.scope = scope;
    uses.append(place);
  }
  const dye = button("Try clothing dye");
  dye.dataset.dye = id;
  uses.append(dye);
  actions.append(uses);
  if (Object.hasOwn(rules.crewOffers, id)) {
    const received = data.pigments[rules.crewOffers[id]];
    const offer = element("div", "pigment-uses");
    const exchange = button(t`Trade 2 for 1 × ${received.name}`, amount(state.pigments, id) < 2);
    exchange.addEventListener("click", () => ask({ type: "barter", pigment: id }, "Crew exchange",
      t`Give the simulated crew 2 × ${pigment.name} for 1 × ${received.name}?`, "Trade"));
    offer.append(swatch(element("i", "art swatch"), received), exchange);
    actions.append(offer);
  }
  for (const [recipeId, recipe] of Object.entries(data.recipes)) {
    if (Object.hasOwn(recipe.ingredients, id)) actions.append(recipeRow(recipeId, recipe));
  }
  for (const [contractId, contract] of Object.entries(data.contracts)) {
    if (contract.pigment === id && !state.contracts.includes(contractId)) actions.append(contractRow(contractId, contract));
  }
}

function swatch(node, pigment) {
  node.style.setProperty("--pigment", pigment.color);
  node.setAttribute("aria-hidden", "true");
  return node;
}

function recordMuralStroke(pixel, pigment, before) {
  const board = rules.muralBoard(state, data, muralScope);
  const after = amount(state.pigments, pigment);
  if (board.filledPixels[pixel] !== pigment || before <= after) return;
  recentMuralStroke = { pixel, pigment, before, after, scope:muralScope, id:board.mural.id,
    group:muralScope === "community" ? StrideCommunity.directory(state).active : null };
  clearTimeout(muralStrokeTimeout);
  muralStrokeTimeout = setTimeout(() => {
    recentMuralStroke = null;
    for (const node of document.querySelectorAll(".mural-stroke-mark")) node.hidden = true;
    for (const label of document.querySelectorAll("[data-mural-stock-delta]")) {
      const stock = amount(state.pigments, label.dataset.muralStockDelta);
      label.textContent = t`${stock} in stock`;
      delete label.dataset.muralStockDelta;
    }
  }, 3200);
}
function activeMuralStroke(mural) {
  const stroke = recentMuralStroke;
  return stroke?.scope === muralScope && stroke.id === mural.id &&
    (stroke.group === null || stroke.group === StrideCommunity.directory(state).active) ? stroke : null;
}
function markMuralCell(node, mural) {
  const stroke = activeMuralStroke(mural);
  node.classList.add("mural-stroke-mark");
  node.hidden = !stroke;
  if (!stroke) return;
  const percent = 100 / mural.gridSize;
  node.dataset.pixel = String(stroke.pixel);
  node.style.left = (stroke.pixel % mural.gridSize) * percent + "%";
  node.style.top = Math.floor(stroke.pixel / mural.gridSize) * percent + "%";
  node.style.width = percent * (stroke.before - stroke.after) + "%";
  node.style.height = percent + "%";
}
function muralStockLabel(mural, pigment) {
  const label = element("small", "mural-stock-readout");
  const stock = amount(state.pigments, pigment);
  const stroke = activeMuralStroke(mural);
  if (stroke?.pigment === pigment && stock === stroke.after) {
    label.dataset.muralStockDelta = pigment;
    label.textContent = t`${stroke.before} → ${stock} in stock`;
  } else label.textContent = t`${stock} in stock`;
  label.toggleAttribute("data-empty", stock === 0);
  return label;
}
function setMuralGuide(on) {
  byId("mural-guide-toggle").checked = on;
  try { localStorage.setItem(guidePreferenceKey, on ? "on" : "off"); } catch {}
  renderMural();
  StridePanorama.refresh();
}

function selectPixel(pixel) {
  if (!muralTargets[pixel]) return;
  selectedPixel = pixel;
  selectedPigment = muralTargets[pixel];
  renderMural();
  StridePanorama.refresh();
}

function pointerPixel(event) {
  const bounds = event.currentTarget.getBoundingClientRect();
  const x = Math.floor((event.clientX - bounds.left) * muralSize / bounds.width);
  const y = Math.floor((event.clientY - bounds.top) * muralSize / bounds.height);
  return x >= 0 && x < muralSize && y >= 0 && y < muralSize ? y * muralSize + x : null;
}

function bindMuralCanvas(canvas) {
  canvas.addEventListener("pointermove", event => {
    canvas.style.cursor = muralTargets[pointerPixel(event)] ? "crosshair" : "";
  });
  canvas.addEventListener("pointerleave", () => { canvas.style.cursor = ""; });
  canvas.addEventListener("click", event => selectPixel(pointerPixel(event)));
  canvas.addEventListener("keydown", muralCanvasKey);
}
function muralCanvasKey(event) {
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (Object.hasOwn(steps, event.key)) {
    event.preventDefault();
    const [dx, dy] = steps[event.key];
    if (selectedPixel === null) {
      selectPixel(rules.nextMuralPixel(state, data, selectedPigment, muralScope) ?? muralTargets.findIndex(Boolean));
      return;
    }
    let x = selectedPixel % muralSize + dx;
    let y = Math.floor(selectedPixel / muralSize) + dy;
    while (x >= 0 && x < muralSize && y >= 0 && y < muralSize) {
      const pixel = y * muralSize + x;
      if (muralTargets[pixel]) {
        selectPixel(pixel);
        break;
      }
      x += dx;
      y += dy;
    }
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    if (selectedPixel !== null) byId("paint-button").click();
  }
}
bindMuralCanvas(muralContext.canvas);
byId("mural-guide-toggle").addEventListener("change", event => setMuralGuide(event.target.checked));
byId("mural-zoom").addEventListener("change", event => {
  byId("mural").classList.toggle("zoomed", event.target.checked);
});

// What the streamer's overlay shows of this game: the community mural as it stands. Sent only when it changes.
function publishStream() {
  const board = rules.muralBoard(state, data, "community");
  if (!board) return;
  const { mural, filledPixels } = board, progress = rules.muralProgress(state, data, "community");
  const ids = Object.keys(mural.needs), target = new Array(mural.gridSize ** 2).fill(-1);
  ids.forEach((id, colour) => { for (const [x, y] of mural.needs[id]) target[y * mural.gridSize + x] = colour; });
  const left = id => mural.needs[id].length - mural.needs[id].filter(([x, y]) => Object.hasOwn(filledPixels, y * mural.gridSize + x)).length;
  StrideFeed.snapshot({
    player: state.character?.name ?? t("New miner"),
    mural: {
      name: t(mural.name), percent: progress.percent, size: mural.gridSize,
      status: progress.left ? t`${progress.left} ${progress.left === 1 ? "pixel" : "pixels"} to paint` : t("Mural complete"),
      colours: ids.map(id => data.pigments[id].color), target, filled: Object.keys(filledPixels).map(Number),
      missing: ids.map(id => ({ name: t(data.pigments[id].name), color: data.pigments[id].color, left: left(id) }))
        .filter(colour => colour.left).sort((a, b) => b.left - a.left).slice(0, 4),
    },
  });
}

function renderMural() {
  StrideCommunityUI.render(state, data, muralScope, run, renderMural);
  const board = rules.muralBoard(state, data, muralScope);
  byId("activity-guild-tools").hidden = muralScope !== "community" || StrideCommunityUI.inside();   // the settings sit under the list, not under the painting
  for (const link of document.querySelectorAll(".mural-tabs [data-scope]")) {
    if (link.dataset.scope === muralScope) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  // The community tab lists the open murals first (drawn by StrideCommunityUI); the board shows once the player opens one.
  const listed = muralScope === "community" && !StrideCommunityUI.inside();
  document.querySelector("#mural .mural-body").hidden = !board || listed;
  if (listed) { write("mural-progress", ""); return; }
  if (!board) { write("mural-progress", ""); return; }
  const { mural, painted, filledPixels } = board;
  markMuralCell(byId("pixel-pulse"), mural);
  byId("mural").style.setProperty("--mural-grid", mural.gridSize);
  if (gameGrid.dataset.view === "mural") {
    byId("overlook-mural-reference").replaceChildren(StridePanoramaQuick.muralThumb(mural, null, true));
  }
  muralSize = mural.gridSize;
  muralTargets = [];
  for (const [id, cells] of Object.entries(mural.needs)) {
    for (const [x, y] of cells) muralTargets[y * muralSize + x] = id;
  }
  if (!muralTargets[selectedPixel]) selectedPixel = null;
  if (!Object.hasOwn(mural.needs, selectedPigment)) selectedPigment = Object.keys(mural.needs)[0];
  const progress = rules.muralProgress(state, data, muralScope);
  const rows = Object.entries(mural.needs).map(([id, pixels]) => {
    const pigment = data.pigments[id];
    const remaining = pixels.length - amount(painted, id);
    const row = element("li");
    const control = button("");
    control.dataset.pigment = id;
    control.setAttribute("aria-pressed", String(id === selectedPigment));
    const label = element("span", "activity-palette-label");
    label.append(element("strong", "", pigment.name), element("small", "", remaining ? t`${amount(state.pigments, id)} owned · ${remaining} left` : "Done"));
    if (!remaining) control.dataset.done = "";
    control.append(pigmentPowder(id), label);
    row.append(control);
    return row;
  });
  byId("pigments").replaceChildren(...rows);
  const percentage = decimal(progress.filled * 100 / progress.needed, progress.left && progress.filled ? 1 : 0);
  write("mural-title", mural.name);
  write("mural-progress", `${percentage}%`);
  write("mural-status", progress.left ? t`${progress.left} ${progress.left === 1 ? "pixel" : "pixels"} to paint` : "Mural complete");
  const target = muralTargets[selectedPixel];
  const filled = Object.hasOwn(filledPixels, selectedPixel);
  const availableCell = selectedPixel ?? rules.nextMuralPixel(state, data, selectedPigment, muralScope);
  byId("paint-button").disabled = availableCell === null || filled || !amount(state.pigments, selectedPigment);
  const activeColour = element("span");
  activeColour.append(element("strong", "", data.pigments[selectedPigment].name),
    muralStockLabel(mural, selectedPigment));
  byId("activity-current-colour").replaceChildren(pigmentPowder(selectedPigment), activeColour);
  write("paint-button", "Apply pigment");
  // With none of the colour in stock, the next step sits beside the greyed button.
  const missing = !amount(state.pigments, selectedPigment) && mural.needs[selectedPigment].length > amount(board.painted, selectedPigment);
  byId("find-pigment").hidden = !missing;
  write("find-pigment", data.recipes[selectedPigment] ? "How to mix" : "Find pigment");
  const stroke = rules.brushStroke(board, target, selectedPixel);
  const wash = byId("wash-brush");
  wash.hidden = stroke.length < 2;
  wash.disabled = stroke.length > amount(state.pigments, target);
  if (!wash.hidden) write("wash-brush", t`Wide brush · ${stroke.length} units`);
  write("pixel-selection", selectedPixel === null ? "" : filled ? "This pixel is already painted." :
    t`Column ${selectedPixel % muralSize + 1}, row ${Math.floor(selectedPixel / muralSize) + 1} · ${data.pigments[target].name} · In stock: ${amount(state.pigments, target)}`);
  const complete = progress.left === 0;
  byId("paint-button").hidden = complete;
  byId("equip-mural").hidden = !complete;
  const backgroundId = mural.id;
  write("equip-mural", state.background === backgroundId ? "View on character" : "Use as background");
  byId("next-personal-mural").hidden = !complete || muralScope !== "personal";
  byId("pixel-help").hidden = complete;
  byId("mural-canvas").setAttribute("aria-label", t`${mural.name}, ${percentage}% complete`);
  drawPlayableMural(muralContext, mural, data.pigments, filledPixels, complete ? null : selectedPixel, byId("mural-guide-toggle").checked);
}

function renderBackgroundPicker() {
  byId("mural-background-option").value = data.mural.id;
  byId("mural-background-option").disabled = !rules.backgroundMural(state, data, data.mural.id);
  write("mural-background-option", byId("mural-background-option").disabled ? t`${data.mural.name} — complete the mural` : data.mural.name);
  const backgrounds = byId("character-background");
  while (backgrounds.options.length > 2) backgrounds.remove(2);
  for (const entry of StrideCommunity.allBoards(state, data)) {
    if (entry.mural.id !== data.mural.id && StrideCommunity.complete(entry)) backgrounds.append(option(entry.mural.id, entry.mural.name));
  }
  const currentPersonal = state.personal.mural;
  const activeOption = option(currentPersonal.id, currentPersonal.name);
  activeOption.disabled = rules.muralProgress(state, data, "personal").left > 0;
  if (activeOption.disabled) activeOption.textContent = t`${currentPersonal.name} — complete the mural`;
  backgrounds.append(activeOption);
  for (const previous of Object.values(state.personalHistory)) {
    backgrounds.append(option(previous.mural.id, previous.mural.name));
  }
  backgrounds.value = draftBackground;
  updateBackgroundLink();
}

function updateBackgroundLink() {
  byId("background-mural-link").hash = draftBackground === state.personal.mural.id ? "mural" : "guild-mural";
}

function renderRecipes() {
  const query = searchKey(byId("recipe-query").value);
  const ready = byId("recipe-ready").checked;
  const matches = Object.entries(data.recipes).filter(([, recipe]) => {
    if (ready && !rules.hasStock(state, recipe.ingredients)) return false;
    const names = [recipe.name, ...Object.keys(recipe.ingredients).map(id => data.pigments[id].name)];
    return names.some(name => searchKey(t(name)).includes(query));
  });
  const mixable = ([, recipe]) => rules.hasStock(state, recipe.ingredients);
  matches.sort((a, b) => mixable(b) - mixable(a));         // what can be mixed now comes first
  const preferred = StridePanoramaQuick.recipe();
  const focus = matches.find(([id]) => id === preferred) ?? matches[0];
  if (focus && focus[0] !== preferred) StridePanoramaQuick.selectRecipe(focus[0]);
  const choices = matches.map(([id, recipe]) => {
    const control = button(recipe.name);
    control.dataset.inspectRecipe = id;
    control.tabIndex = id === focus?.[0] ? 0 : -1;
    control.setAttribute("aria-pressed", String(id === focus?.[0]));
    control.prepend(swatch(element("i", "swatch"), data.pigments[id]));
    if (mixable([id, recipe])) control.append(element("small", "recipe-ready-badge", "Recipe ready"));
    return control;
  });
  byId("recipe-list").replaceChildren(...choices);
  byId("panorama-recipe-focus").hidden = !focus;
  byId("panorama-recipe-focus").replaceChildren(...(focus ? [workbenchRecipe(...focus)] : []));
  byId("recipe-empty").hidden = matches.length > 0;
  const stock = Object.entries(state.pigments).filter(([id, owned]) => owned > 0 && data.pigments[id]);
  const rack = stock.map(([id, owned]) => {
    const slot = element("span", "activity-stock-pot");
    slot.append(pigmentPowder(id), element("b", "", String(owned)), element("span", "", data.pigments[id].name));
    return slot;
  });
  if (!rack.length) rack.push(element("p", "activity-no-stock", "Crush a raw mineral to add a pigment."));
  byId("activity-stock-rack").replaceChildren(...rack);
}

function renderPalette() {
  if (!byId("palette-book").open) return;
  const query = searchKey(byId("palette-query").value);
  const source = byId("palette-source").value;
  const matches = Object.entries(data.pigments).filter(([id, pigment]) =>
    (!source || source === (data.recipes[id] ? "recipe" : "base")) && searchKey(t(pigment.name)).includes(query));
  const blends = source === "recipe";
  byId("palette-pages").hidden = blends;
  byId("palette-list").classList.toggle("scroll-blends", blends);
  byId("palette-empty").hidden = !blends || matches.length > 0;
  const rows = (blends ? matches : listPage("palette", matches, 16)).map(([id, pigment]) => {
    const row = element("li");
    row.dataset.powder = id;
    const detail = element("div");
    detail.append(element("strong", "", pigment.name));
    const mineral = sourceMinerals.get(id);
    if (data.recipes[id]) {
      const parts = Object.entries(data.recipes[id].ingredients).map(([ingredient, n]) => `${n} × ${t(data.pigments[ingredient].name)}`);
      detail.append(element("small", "", parts.join(" + ")));
    } else {
      detail.append(element("small", "", state.records[mineral] ? t`Crush ${data.minerals[mineral].name}` : "Mineral source undiscovered"));
    }
    row.append(swatch(element("i", "swatch"), pigment), detail);
    return row;
  });
  byId("palette-list").replaceChildren(...rows);
}

function pigmentPowder(id) {
  const art = swatch(element("i", "activity-powder"), data.pigments[id]);
  art.dataset.powder = id;          // the tooltip reads which pigment this is
  art.setAttribute("aria-hidden", "true");
  return art;
}

function workbenchRecipe(id, recipe) {
  const card = element("article", "activity-formula");
  const title = element("header", "activity-bench-scene");
  title.append(element("h3", "", rules.hasStock(state, recipe.ingredients) ? "Recipe ready" : "Missing pigments"));
  const formula = element("div", "activity-equation");
  const symbol = glyph => {
    const mark = element("span", "activity-operation", glyph);
    mark.setAttribute("aria-hidden", "true");
    return mark;
  };
  for (const [pigment, parts] of Object.entries(recipe.ingredients)) {
    if (formula.childElementCount) formula.append(symbol("+"));
    const owned = amount(state.pigments, pigment);
    const ingredient = element("div", "activity-component");
    ingredient.append(pigmentPowder(pigment), element("strong", "", parts + " × " + t(data.pigments[pigment].name)),
      element("small", owned < parts ? "missing" : "", t`${owned} in stock`));
    if (owned < parts) {
      const source = button("See source");
      source.setAttribute("aria-label", t("See source") + " · " + t(data.pigments[pigment].name));
      source.onclick = () => StridePanoramaQuick.ingredientSource(pigment);
      ingredient.append(source);
    }
    formula.append(ingredient);
  }
  const output = element("div", "activity-component activity-result");
  output.append(pigmentPowder(id), element("strong", "", recipe.name), element("small", "", t`${amount(state.pigments, id)} in stock`));
  formula.append(symbol("→"), output);
  const mix = button("Mix", !rules.hasStock(state, recipe.ingredients));
  mix.dataset.recipe = id;
  const actions = element("div", "activity-mix-actions");
  actions.append(mix);
  card.append(title, formula, actions);
  return card;
}

function recipeRow(id, recipe) {
  const row = element("div", "work-row");
  const detail = element("div");
  detail.append(element("strong", "", recipe.name));
  for (const [pigment, parts] of Object.entries(recipe.ingredients)) {
    const owned = amount(state.pigments, pigment);
    const ingredient = element("small", owned < parts ? "recipe-ingredient missing" : "recipe-ingredient",
      t`${parts} × ${data.pigments[pigment].name} · ${owned} owned`);
    ingredient.prepend(swatch(element("i", "recipe-powder"), data.pigments[pigment]));
    detail.append(ingredient);
  }
  const mix = button("Mix", !rules.hasStock(state, recipe.ingredients));
  mix.dataset.recipe = id;
  row.append(swatch(element("i", "art swatch"), data.pigments[id]), detail, mix);
  return row;
}

function renderGear() {
  const rows = Object.entries(data.tools).map(([id, tool]) => {
    const row = element("div", "work-row");
    const detail = element("div");
    const owned = state.owned.includes(id);
    const equipped = state.equipped === id;
    const blocked = tool.requires && !state.owned.includes(tool.requires);
    const label = owned ? (equipped ? "Equipped" : "Equip") : t`Buy · ${tool.cost} coins`;
    const control = button(label, equipped || (!owned && (blocked || state.coins < tool.cost)));
    control.dataset.tool = id;
    if (!owned && control.disabled) control.dataset.short = "";      // something is missing: the button says so in red
    detail.append(element("strong", "", tool.name), element("small", "", tool.detail));
    if (blocked) detail.append(element("small", "missing", t`Requires ${t(data.tools[tool.requires].name)}`));
    else if (!owned && state.coins < tool.cost) detail.append(element("small", "missing", t`${tool.cost - state.coins} more coins needed`));
    const art = element("i", "art");
    art.style.backgroundImage = `url("${tool.art}")`;
    art.setAttribute("aria-hidden", "true");
    row.append(art, detail, control);
    return row;
  });
  byId("tool-list").replaceChildren(...rows);
  // The Pickaxes tab carries the next upgrade, so the shop is visible from the recipes page.
  const upgrade = Object.entries(data.tools).find(([id, tool]) => !state.owned.includes(id) && (!tool.requires || state.owned.includes(tool.requires)));
  const gearStage = byId("panorama-stage");
  const gearNote = !upgrade ? "" : state.coins >= upgrade[1].cost ? t("Can buy") : t`Next: ${upgrade[1].cost} coins`;
  if (gearNote) gearStage.dataset.noteGear = gearNote; else delete gearStage.dataset.noteGear;
  gearStage.toggleAttribute("data-gear-ready", Boolean(upgrade) && state.coins >= upgrade[1].cost);
  for (const gearTab of document.querySelectorAll(':is(#panorama-chapter-links, #panorama-side-links) a[href="#gear"]')) {
    if (gearNote) gearTab.dataset.note = gearNote; else delete gearTab.dataset.note;
  }
}

// The tip on the pickaxe in hand and how many are left, for the places that name the pickaxe.
function tipSuffix() {
  const tip = rules.activeTip(state, data);
  return tip ? " · " + t(data.tips[tip].name) + " ×" + state.tips[tip] : "";
}

function chancesByRarity(toolId, tipId) {
  const totals = {};
  for (const [id, chance] of Object.entries(rules.miningOdds(data, toolId, tipId))) {
    const rarity = data.minerals[id].rarity;
    totals[rarity] = (totals[rarity] ?? 0) + chance;
  }
  return totals;
}

// A pickaxe's figures, a row each: name, value and, for a pickaxe that is not in hand, the change against the one that is.
// A tab parts the columns. "▲" is better, "▼" is worse, "·" is neither. In the pickaxe's tooltip and, for players
// without a pointer, in the shop beside the pickaxe.
function toolRows(id) {
  const compared = id !== state.equipped, mine = chancesByRarity(state.equipped, rules.activeTip(state, data)), theirs = chancesByRarity(id);
  const percent = value => roughChance.format(value) + "%";
  const row = (label, value, change, mark, written) => label + "\t" + value + (!compared ? "" : "\t" + (change ? mark + " " + (change > 0 ? "+" : "−") + written : ""));
  const empty = rules.emptyChance(data, id) * 100, emptyChange = empty - rules.emptyChance(data, state.equipped) * 100;
  const rest = rules.mineSeconds(data, id), restChange = rest - rules.mineSeconds(data, state.equipped);
  const rows = [
    row(t("Empty strike"), percent(empty), Math.abs(emptyChange) >= 0.05 && emptyChange, emptyChange < 0 ? "▲" : "▼", percent(Math.abs(emptyChange))),
    row(t("Rest"), clock(rest * 1000), restChange, restChange < 0 ? "▲" : "▼", clock(Math.abs(restChange) * 1000)),
  ];
  for (const tier of rarityOrder) {
    if (!theirs[tier] && !mine[tier]) continue;
    const change = (theirs[tier] ?? 0) - (mine[tier] ?? 0);
    // Fewer Common or Uncommon finds is the price of rarer ones, not a loss: those two stay neutral.
    rows.push(row(t(tier), percent(theirs[tier] ?? 0), Math.abs(change) >= 0.005 && change, ["Common", "Uncommon"].includes(tier) ? "·" : change > 0 ? "▲" : "▼", percent(Math.abs(change))));
  }
  const held = t(data.tools[state.equipped].name);
  return compared ? [t`Compared with ${held}, in your hand:`, ...rows] : rows;
}

// One meaning a colour, wherever figures are written: a rarity's name in that rarity's colour, coins in coin gold,
// better or owned in green, worse or missing in red, and other figures brighter than the words around them.
// Colour only repeats what the mark or the words already say.
let inkWords = null;
function inkLine(line) {
  if (!inkWords) {
    const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const tiers = rarityOrder.map(tier => [t(tier), tier]).sort((a, b) => b[0].length - a[0].length);
    const [before, after] = t("{0} more coins needed", "\u0000").split("\u0000");
    inkWords = {
      tiers: new Map(tiers.map(([name, tier]) => [name.toLowerCase(), tier])),
      token: new RegExp("(?<![\\p{L}\\d])(" + tiers.map(([name]) => escape(name)).join("|") + ")(?![\\p{L}])|(\\d[\\d\\s.,]*\\s(?:moedas?|coins?))(?![\\p{L}])|([+−-]?\\d[\\d.,:]*\\s?%?)", "giu"),
      good: [t("In your hand."), t("Yours."), t("Equipped")],
      missing: line => line.startsWith(t("Requires {0}", "")) || (before || after) && line.startsWith(before) && line.endsWith(after) && /\d/.test(line),
    };
  }
  const span = (kind, text, tier) => { const part = element("span", "ink-" + kind, text); if (tier) part.dataset.rarity = tier; return part; };
  if (line.startsWith("▲") || inkWords.good.includes(line)) return [span("better", line)];
  if (line.startsWith("▼") || inkWords.missing(line)) return [span("worse", line)];
  const parts = []; let last = 0;
  for (const match of line.matchAll(inkWords.token)) {
    if (match.index > last) parts.push(line.slice(last, match.index));
    parts.push(match[1] ? span("rarity", match[0], inkWords.tiers.get(match[0].toLowerCase())) : span(match[2] ? "coin" : "figure", match[0]));
    last = match.index + match[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}
// Lines to nodes, a block each. Rows with tabs become one table: name, value, change.
function inkBlock(lines, nameFirst = false) {
  const blocks = []; let table = null;
  lines.forEach((line, index) => {
    if (!line.includes("\t")) { table = null; const block = element("div"); block.append(...(nameFirst && !index ? [line] : inkLine(line))); return blocks.push(block); }
    if (!table) blocks.push(table = element("div", "ink-table"));
    const [label, value, change = ""] = line.split("\t"), name = element("span");
    name.append(...inkLine(label));
    table.append(name, element("span", "ink-figure", value), element("span", change.startsWith("▲") ? "ink-better" : change.startsWith("▼") ? "ink-worse" : "", change));
  });
  return blocks;
}

function missionArtwork(mission) {
  const metric = mission.metric;
  const specimen = ["mined", "discovered"].includes(metric) ? state.items.find(item => item.id === state.latest) ?? state.items.at(-1)
    : metric === "pigment-stocked" ? state.items.find(item => !item.polished && !item.protected && data.minerals[item.mineral].pigment)
    : ["polished", "polish-variety"].includes(metric) ? state.items.find(item => item.polished) ?? state.items.find(item => !item.protected)
    : metric === "sold" ? state.items.find(item => !item.protected) : null;
  const img = element("img", "activity-mission-icon");
  img.alt = "";
  if (specimen) {
    img.src = sprite(specimen);
  } else {
    const tools = { "pigment-stocked": "sample-hammer", "first-stroke": "fine-brush", painted: "wash-brush",
      mixed: "pigment-mortar", "recipe-variety": "pigment-mortar", polished: "polishing-wheel",
      "polish-variety": "burnishing-pad", sold: "specimen-case", discovered: "specimen-case" };
    img.classList.add("activity-tool-icon");
    img.src = tools[metric] ? "world-concepts/tools/" + tools[metric] + ".webp" : data.tools[state.equipped].art;
  }
  return img;
}

function missionGauge(mission, progress) {
  const meter = element("progress", "activity-gauge");
  meter.max = mission.goal;
  meter.value = Math.min(mission.goal, progress);
  meter.setAttribute("aria-label", t(mission.name));
  return meter;
}

function missionChoice(entry, focusedId) {
  const { id, mission, progress, claimed } = entry;
  const control = button("");
  control.dataset.trackMission = id;
  control.setAttribute("aria-pressed", String(id === focusedId));
  const caption = element("span", "activity-mission-caption");
  caption.append(element("strong", "", mission.name), missionGauge(mission, progress));
  control.append(missionArtwork(mission), caption, element("b", "activity-progress-count",
    claimed ? "Claimed" : progress >= mission.goal ? "Ready to claim" : progress + " / " + mission.goal));
  return control;
}

// Where a mission is done: the page to open and its name. A mining mission has none; Mine is always in the rail.
function missionDestination(id, mission) {
  const pages = { "first-pigment": ["inventory-minerals", "Inventory"], sell: ["inventory-minerals", "Inventory"], polish: ["inventory-minerals", "Inventory"],
    "first-pixel": ["mural", "Murals"], paint: ["guild-mural", "Murals"], complete: ["guild-mural", "Murals"], mix: ["workshop", "Workshop"] };
  return pages[id] ?? (mission.metric === "recipe-variety" ? ["workshop", "Workshop"]
    : mission.metric === "discovered" ? ["journal", "Mineral catalogue"] : ["inventory-minerals", "Inventory"]);
}

function missionObjective(entry) {
  const { id, mission, progress, claimed } = entry;
  const card = element("article", "activity-objective");
  const art = element("div", "activity-mission-scene");
  art.append(missionArtwork(mission));
  const body = element("div", "activity-objective-body");
  const line = element("div", "activity-objective-meter");
  line.append(missionGauge(mission, progress), element("strong", "", Math.min(progress, mission.goal) + " / " + mission.goal));
  const reward = element("div", "activity-reward");
  const value = element("span");
  value.append(element("small", "", "Reward"), element("b", "", t`${mission.coins} coins`));
  const coin = element("i", "activity-coins");
  coin.setAttribute("aria-hidden", "true");
  reward.append(coin, value);
  const claim = button(claimed ? "Claimed" : "Claim reward", claimed || progress < mission.goal);
  claim.dataset.mission = id;
  reward.append(claim);
  body.append(element("h3", "", mission.name), element("p", "", mission.text), line);
  if (!claimed && progress < mission.goal && mission.metric !== "mined") {
    const [anchor, label] = missionDestination(id, mission);
    const there = element("a", "activity-goto", t(label) + " ›");
    there.href = "#" + anchor;
    body.append(there);
  }
  if (mission.goal > 1 && mission.goal <= 6) {
    const steps = element("div", "activity-mission-steps");
    steps.setAttribute("aria-hidden", "true");
    for (let i = 0; i < mission.goal; i++) {
      const step = element("i", i < progress ? "done" : "");
      steps.append(step);
    }
    body.append(steps);
  }
  body.append(reward);
  card.append(art, body);
  return card;
}

function renderMissions() {
  const home = gameGrid.dataset.view === "home";
  const level = rules.stage(state);
  const available = Object.entries(data.missions).filter(([id]) => rules.missionAvailable(state, data, id));
  const missions = available.map(([id, mission]) => ({
    id, mission, progress: rules.missionProgress(state, data, id), claimed: state.claimed.includes(id),
  }));
  const pending = missions.filter(entry => !entry.claimed);
  const ready = pending.find(entry => entry.progress >= entry.mission.goal);
  const regular = level >= 2 ? pending.find(entry => !entry.mission.lesson) : null;
  const canCrush = state.items.some(item => !item.polished && !item.protected && data.minerals[item.mineral].pigment);
  const canPolish = state.items.some(item => !item.polished && state.coins >= rules.polishFee(item, data));
  const nextLesson = pending.find(({ id }) => {
    if (id === "first-pigment") return canCrush;
    if (id === "polish") return canPolish;
    if (id === "sell") return state.items.some(item => !item.protected);
    if (id === "mix") return Object.values(data.recipes).some(recipe => rules.hasStock(state, recipe.ingredients));
    return true;
  });
  const featured = ready ?? regular ?? nextLesson ?? pending[0];
  const spotlight = home && level === 1 && Boolean(featured?.mission.lesson);
  byId("missions").classList.toggle("tutorial-spotlight", spotlight);
  write("mission-title", home ? (spotlight ? "Guided mission" : "Current mission") : "Missions");
  const visible = home ? (featured ? [featured] : []) : missions;
  const tracked = StridePanoramaQuick.mission();
  const objective = pending.find(entry => entry.id === tracked) ?? featured;
  byId("overlook-objective").hidden = !objective;
  if (objective) {
    write("overlook-objective-label", objective.progress >= objective.mission.goal ? "Claim reward" : "Current mission");
    write("overlook-objective-name", objective.mission.name);
    byId("overlook-objective-count").textContent = `${Math.min(objective.progress, objective.mission.goal)}/${objective.mission.goal}`;
  }
  // Watch mode hides the scene's objective, so the rail and the Missions link carry it too.
  const rewardReady = Boolean(objective) && objective.progress >= objective.mission.goal;
  const railObjective = byId("rail-objective");
  railObjective.hidden = !objective;
  railObjective.toggleAttribute("data-ready", rewardReady);
  if (objective) {
    railObjective.dataset.objective = byId("overlook-objective").dataset.objective = objective.id;      // the tooltip reads which mission this is
    railObjective.querySelector("small").textContent = t(rewardReady ? "Claim reward" : "Current mission");
    railObjective.querySelector("strong").textContent = t(objective.mission.name);
  }
  const missionNote = rewardReady ? t("Reward ready") : "";
  if (missionNote) byId("panorama-stage").dataset.noteMissions = missionNote; else delete byId("panorama-stage").dataset.noteMissions;
  for (const link of document.querySelectorAll(':is(#panorama-chapter-links, #panorama-side-links) a[href="#missions"]')) {
    if (missionNote) link.dataset.note = missionNote; else delete link.dataset.note;
  }
  if (!home && gameGrid.dataset.view !== "missions") return;
  const focus = visible.find(entry => entry.id === reviewedMission && entry.claimed)
    ?? visible.find(entry => entry.id === tracked) ?? visible[0];
  const rows = visible.map(({ id, mission, progress, claimed }) => {
    if (!home) return missionChoice({id, mission, progress, claimed}, focus?.id);
    const row = element("div", "work-row mission-row");
    const detail = element("span");
    detail.append(element("strong", "", mission.name), element("small", "", mission.text));
    const readout = element("small", "", t`${progress}/${mission.goal} · ${mission.coins} coins`);
    if (home) {
      const meter = element("progress", "mission-meter");
      meter.max = mission.goal;
      meter.value = progress;
      meter.setAttribute("aria-label", t(mission.name));
      const line = element("div", "mission-progress");
      line.append(meter, readout);
      detail.append(line);
    } else detail.append(readout);
    const claim = button(claimed ? "Claimed" : "Claim", claimed || progress < mission.goal);
    claim.dataset.mission = id;
    row.append(detail, claim);
    if (spotlight && progress < mission.goal) {
      const destinations = {
        first: ["#mine", "Go to the mine"], "first-pigment": canCrush ? ["#find", "Inspect a specimen"] : ["#mine", "Go to the mine"],
        sell: ["#find", "Inspect a specimen"], polish: ["#find", "Inspect a specimen"],
        "first-pixel": ["#mural", "Open murals"], mix: ["#workshop", "Open the workshop"],
      };
      const [href, label] = destinations[id];
      const link = element("a", "tutorial-destination", label);
      link.href = href;
      row.append(link);
    }
    return row;
  });
  const list = byId("mission-list");
  if (home) {
    list.replaceChildren(...rows);
  } else {
    const active = element("div", "activity-mission-list");
    for (const ready of [true, false]) {
      const group = rows.filter((row, index) => !visible[index].claimed &&
        (visible[index].progress >= visible[index].mission.goal) === ready);
      // The style sheet gives claimable missions the gold frame.
      if (ready) for (const row of group) row.dataset.ready = "";
      const heading = element("h3", "activity-list-title", t(ready ? "Ready to claim" : "In progress") + " (" + group.length + ")");
      if (ready) heading.dataset.ready = "";
      if (group.length) active.append(heading, ...group);
    }
    if (!active.childElementCount) active.append(element("p", "activity-no-stock", "No active missions."));
    const complete = element("details", "activity-completed");
    complete.open = Boolean(reviewedMission || list.querySelector(".activity-completed")?.open || !pending.length);
    const finished = rows.filter((row, index) => visible[index].claimed);
    for (const group of [[...active.querySelectorAll("button")], finished]) {
      const chosen = group.find(row => row.getAttribute("aria-pressed") === "true") ?? group[0];
      for (const row of group) row.tabIndex = row === chosen ? 0 : -1;
    }
    complete.append(element("summary", "", t("Completed missions") + " (" + finished.length + ")"), ...finished);
    list.replaceChildren(active, ...(finished.length ? [complete] : []));
  }
  const focusPanel = byId("panorama-mission-focus");
  focusPanel.hidden = home || !focus;
  if (!focusPanel.hidden) focusPanel.replaceChildren(missionObjective(focus));
  byId("view-all-missions").hidden = !home;
  byId("rank-progress").hidden = home;
  byId("level-strip").hidden = home;
  byId("empty-home-missions").hidden = !home || rows.length > 0;
  const next = Object.values(data.missions).filter(m => m.level > rules.stage(state)).sort((a, b) => a.level - b.level)[0];
  const preview = state.stats.mined === 0 ? "After your first find: First pigment"
    : level === 1 && !state.lessonUnlocks.includes("pigment") ? "After your first pigment: First brushstroke"
    : next ? nextAt(next) : "";
  byId("mission-preview").hidden = home || !preview;
  if (preview) write("mission-preview", preview);
}

// One wording for "what opens next", for missions and contracts alike.
const nextAt = entry => t`Next at ${rules.stageStart(entry.level)} experience: ${t(entry.name)}`;

function renderContracts() {
  const level = rules.stage(state);
  const contracts = Object.entries(data.contracts).filter(([id, c]) => state.contracts.includes(id) || level >= c.level);
  byId("contracts").hidden = gameGrid.dataset.view !== "missions" || location.hash !== "#contracts";
  const rows = contracts.map(([id, contract]) => contractRow(id, contract));
  if (!rows.length) {
    const next = Object.values(data.contracts).sort((a, b) => a.level - b.level)[0];
    if (next) rows.push(element("p", "contract-unlock", nextAt(next)));
  }
  byId("contract-list").replaceChildren(...rows);
  byId("contract-progress").hidden = !contracts.length;
  write("contract-progress", t`${state.contracts.length}/${contracts.length} complete`);
}

function contractRow(id, contract) {
  const row = element("div", "work-row contract-row");
  const detail = element("div", "contract-detail");
  const fulfilled = state.contracts.includes(id);
  const consumes = contract.pigment || contract.consume;
  // A delivery that is used up offers the weakest eligible piece first, so the best one is not given away by default.
  const specimens = contract.pigment ? [] : rules.contractSpecimens(state, contract).sort((a, b) => consumes ? a.purity - b.purity : b.purity - a.purity);
  const ready = contract.pigment ? amount(state.pigments, contract.pigment) >= contract.quantity : specimens.length > 0;
  const requirement = contract.pigment ?
    t`${contract.quantity} × ${data.pigments[contract.pigment].name} · ${amount(state.pigments, contract.pigment)} in stock` :
    [`${t(data.minerals[contract.mineral].name)} (${t(contract.finish === "polished" ? "Polished" : "Raw")})`,
      contract.minPurity && t`${percent(contract.minPurity)}+ purity`,
      contract.minWeight && t`${grams(contract.minWeight)}+ weight`].filter(Boolean).join(" · ");
  // A finished contract is a statement, not a greyed-out button.
  const action = fulfilled ? element("span", "contract-done", t("Complete") + " ✓") : button(consumes ? "Deliver" : "Show", !ready);
  action.dataset.contract = id;
  detail.append(element("strong", "", contract.name), element("small", "", requirement),
    element("small", "contract-effect", `${t(consumes ? "Uses up the delivery" : "Keep the specimen")} · +${t`${contract.coins} coins`}`));
  row.append(detail, action);
  // Keep the selected inventory ID when another action refreshes this panel.
  const prior = byId(`contract-${id}`)?.value;
  const select = element("select");
  if (specimens.length && !fulfilled) {
    select.id = `contract-${id}`;
    select.setAttribute("aria-label", t`Specimen for ${t(contract.name)}`);
    select.replaceChildren(...specimens.map((item) => option(item.id, `#${item.id} · ${percent(item.purity)} · ${grams(item.weight)}`)));
    if (specimens.some((item) => String(item.id) === prior)) select.value = prior;
    detail.append(select);
  }
  if (!fulfilled) action.addEventListener("click", () => {
    const claim = { type: "claim-contract", contract: id, id: Number(select.value) };
    const piece = contract.pigment ? requirement : t(data.minerals[contract.mineral].name) + " " + select.selectedOptions[0]?.textContent;
    if (consumes) ask(claim, t`Deliver for ${t(contract.name)}?`,
      t`${piece}. The delivery leaves your inventory and pays ${contract.coins} coins.`, "Deliver supplies");
    else run(claim);
  });
  return row;
}

// The collection's other albums. Each group is a heading and its entries; an entry the player has not met shows
// as "?", one they have met but do not own is dimmed and still opens, so it can say how to get it.
let album = "minerals";
const albumPick = {};
// The parts every album entry is built from: a card of figures, and titled lists of rows (picture, two lines, a figure).
const row = (icon, title, note, aside) => {
  const line = element("li"), words = element("span", "album-row-text");
  words.append(element("strong", "", title), ...(note ? [element("small", "", note)] : []));
  line.append(icon, words, ...(aside ? [element("span", "album-row-aside", aside)] : []));
  return line;
};
const dot = other => swatch(element("i", "album-dot"), other);
const glyph = sign => element("span", "album-row-art", sign);
const section = (title, rows, empty) => {
  const block = element("section", "album-block"), list = element("ul", "album-rows");
  list.append(...(rows.length ? rows : [element("li", "album-row-none", t(empty))]));
  block.append(element("h4", "", t(title)), list);
  return block;
};
const albumFigures = pairs => {
  const figures = element("dl", "album-figures");
  for (const [label, value] of pairs) {
    const pair = element("div");
    pair.append(element("dt", "", t(label)), element("dd", "", value));
    figures.append(pair);
  }
  return figures;
};
const albumBlocks = (...blocks) => { const box = element("div", "album-blocks"); box.append(...blocks); return box; };
const albums = {
  pigments: () => [...rarityOrder, "Mixed"].map(tier => ({
    title: tier, rarity: tier === "Mixed" ? null : tier,
    entries: Object.entries(data.pigments).filter(([id]) => (rules.pigmentRarity(data, id) ?? "Mixed") === tier).map(([id, pigment]) => {
      const found = rules.colourFound(state, data, id);          // base colours are free to paint with, but must be found like the rest
      const recipe = data.recipes[id], sources = catalogue.filter(([, mineral]) => mineral.pigment === id);
      const pixels = needs => needs?.[id]?.length ?? 0;
      return {
        id, name: pigment.name, found, owned: found, rarity: rules.pigmentRarity(data, id), tag: tier,
        art: () => swatch(element("span", "album-swatch"), pigment),
        // What the colour is, how to get more of it and where the player's own work still asks for it.
        body: () => {
          const stock = amount(state.pigments, id), free = rules.freePaint(data, id), odds = rules.miningOdds(data, state.equipped, rules.activeTip(state, data));
          const card = element("div", "album-card");
          card.append(swatch(element("span", "album-swatch"), pigment), albumFigures([["In stock", "×" + stock], ["Colour", pigment.color.toUpperCase()],
            ["Clothing", free ? t("Free") : t`1 unit = ${rules.pixelsPerUnit} pixels`], ["Murals", t("1 unit = 1 pixel")]]));
          const from = recipe ? Object.entries(recipe.ingredients).map(([part, parts]) =>
              row(dot(data.pigments[part]), `${parts} × ${t(data.pigments[part].name)}`, t`You have ${amount(state.pigments, part)}`, amount(state.pigments, part) >= parts ? "✓" : ""))
            : sources.map(([mineral, entry]) => {
              const known = Boolean(state.records[mineral]), picture = element(known ? "img" : "span", "album-row-art", known ? undefined : "?");
              if (known) { picture.src = sprite({ mineral }); picture.alt = ""; }
              return row(picture, known ? t(entry.name) : t("Undiscovered mineral"),
                t(entry.rarity) + " · " + t`about ${decimal(rules.expectedPigmentYield(entry), 1)} units a piece`, odds[mineral] ? chanceLabel(odds[mineral]) : "0%");
            });
          const wanted = ["community", "personal"].flatMap(scope => {
            const board = rules.muralBoard(state, data, scope), cells = board?.mural.needs[id] ?? [];
            const left = cells.filter(([x, y]) => !Object.hasOwn(board.filledPixels, y * board.mural.gridSize + x)).length;
            if (!left) return [];
            const picture = element("img", "album-row-art"); picture.src = (finishedMural(board.mural).url ??= finishedMural(board.mural).toDataURL()); picture.alt = "";
            return [[left, row(picture, t(board.mural.name), t(scope === "personal" ? "Personal mural" : "Guild mural"), t`${left} pixels left`)]];
          });
          const need = wanted.reduce((sum, [left]) => sum + left, 0);
          const mixes = Object.entries(data.recipes).filter(([, other]) => Object.hasOwn(other.ingredients, id)).map(([result, other]) =>
            rules.colourFound(state, data, result) || state.recipeBook.includes(result)
              ? row(dot(data.pigments[result]), t(data.pigments[result].name), t("Mixed colour"), `${other.ingredients[id]} ×`)
              : row(element("span", "album-row-art", "?"), t("Undiscovered mix"), t("Mixed colour"), `${other.ingredients[id]} ×`));
          const cover = element("p", "album-cover", need ? t`Your murals still ask for ${need}; you have ${stock}.` : t("None of your murals asks for it now."));
          cover.toggleAttribute("data-short", need > stock);
          const blocks = albumBlocks(section(recipe ? "Mixed in the workshop from" : "Crushed from", from, ""),
            section("Where it is needed", [...wanted.map(([, line]) => line), ...mixes], "Nothing asks for it now."));
          return need ? [card, blocks, cover] : [card, blocks];          // with nothing asked, the section already says so
        },
      };
    }),
  })),
  pieces: () => Object.keys(slotLabels).filter(slot => rules.styles[slot]?.length).map(slot => ({
    title: slotLabels[slot],
    entries: rules.styles[slot].map(piece => {
      const lock = rules.pieceLock(state, data, slot, piece), rule = rules.unlocks[slot]?.[piece], icon = galleryIcon(piece);
      const grade = state.designs?.[paintKey(slot, { [slot]: piece }) ?? ""]?.grade;
      const status = lock ? "Locked" : state.character?.[slot] === piece ? "Wearing" : "Owned";
      const entryArt = () => {
        if (icon) { const image = element("img", "album-icon"); image.src = icon; image.alt = ""; return image; }
        const flat = element("span", skinSwatches[piece] ? "album-swatch" : "album-none", skinSwatches[piece] ? "" : "∅");
        if (skinSwatches[piece]) flat.style.setProperty("--pigment", skinSwatches[piece]);
        return flat;
      };
      return {
        id: slot + ":" + piece, name: pieceNames[piece] ?? piece, found: !lock || Boolean(rule?.coins), owned: !lock, rarity: grade, tag: status,
        art: entryArt,
        // What it is, what it asks for and whether it takes paint.
        body: () => {
          const card = element("div", "album-card"), stage = element("div", "album-picture"), paints = Boolean(paintKey(slot, { [slot]: piece }));
          stage.toggleAttribute("data-missing", Boolean(lock));
          stage.append(entryArt());
          card.dataset.plain = "";
          card.append(stage, albumFigures([["State", t(status)], ["Worn on", t(slotLabels[slot])], ...(grade ? [["Painted grade", t(grade)]] : [])]));
          const how = !rule ? row(glyph("★"), t("Yours from the start"), "", "✓")
            : row(glyph(rule.coins ? "◆" : rule.mould ? "▣" : rule.level ? "▲" : "✦"), lockText(rule),
              rule.coins ? t("Sold in the shop.") + (lock ? " " + t`You have ${state.coins}` + "." : "") : rule.mould ? t("Moulds turn up while mining.") : "", lock ? "" : "✓");
          const paint = !paints ? [] : [
            row(glyph("✎"), t(lock ? "Takes paint once it is yours" : "You can paint it in the character editor."), t("The 64 base colours are free."), ""),
            row(glyph("▦"), t("Any other colour"), t`1 unit = ${rules.pixelsPerUnit} pixels`, ""),
            ...(grade ? [row(glyph("✦"), t("Painted grade"), t("The rarest colour on a tenth of the cloth sets it."), t(grade))] : []),
          ];
          return [card, albumBlocks(section("How to get it", [how], ""), section("Painting", paint, "This piece does not take paint."))];
        },
      };
    }),
  })),
  murals: () => {
    const boards = StrideCommunity.allBoards(state, data).filter(Boolean);
    const sheet = (mural, board, kind) => {
      const needed = Object.values(mural.needs).reduce((sum, cells) => sum + cells.length, 0), filled = Object.keys(board?.filledPixels ?? {}).length;
      return {
        tag: filled >= needed ? "Finished" : filled ? Math.floor(100 * filled / needed) + "%" : "Not started", owned: filled >= needed,
        art: () => { const image = element("img", "album-icon"); image.src = (finishedMural(mural).url ??= finishedMural(mural).toDataURL()); image.alt = ""; return image; },
        // How far it is, and colour by colour what it still asks for against what the player holds.
        body: () => {
          const card = element("div", "album-card"), picture = element("img", "album-picture"), bar = element("progress", "album-progress");
          picture.src = (finishedMural(mural).url ??= finishedMural(mural).toDataURL()); picture.alt = "";
          bar.max = needed; bar.value = filled;
          card.append(picture, bar, albumFigures([["Painted", `${filled} / ${needed}`], ["Kind", t(kind)], ["Size", `${mural.gridSize} × ${mural.gridSize}`], ["Colours", String(Object.keys(mural.needs).length)]]));
          let ready = 0;
          const rows = Object.entries(mural.needs).map(([id, cells]) => {
            const left = cells.filter(([x, y]) => !Object.hasOwn(board?.filledPixels ?? {}, y * mural.gridSize + x)).length, stock = amount(state.pigments, id);
            ready += Math.min(left, stock);
            return [left, row(dot(data.pigments[id]), t(data.pigments[id].name), left ? t`You have ${stock}` + (stock >= left ? " ✓" : "") : t("Done"), left ? t`${left} pixels left` : "✓")];
          }).sort((a, b) => b[0] - a[0]).map(([, line]) => line);
          const cover = element("p", "album-cover", filled >= needed ? t("A finished mural can be the background of your miner.")
            : t`You can paint ${ready} of the ${needed - filled} pixels left with what you have.`);
          cover.toggleAttribute("data-short", filled < needed && !ready);
          const blocks = albumBlocks(section("Colours it asks for", rows, ""));
          blocks.dataset.columns = 2;
          return [card, blocks, cover];
        },
      };
    };
    const best = name => boards.filter(board => board.mural.name === name).sort((a, b) => Object.keys(b.filledPixels).length - Object.keys(a.filledPixels).length)[0];
    const done = Object.values(state.personalHistory ?? {}), mine = [...done, state.personal].filter(Boolean);
    return [
      { title: "Guild murals", entries: [["fox", data.mural], ...Object.entries(data.murals)].map(([id, mural]) =>
        ({ id: "guild:" + id, name: mural.name, found: StrideCommunity.opened(state, data, id), ...sheet(mural, best(mural.name), "Guild mural") })) },
      { title: "Personal murals", entries: data.personalPatterns.map(pattern => {
        const board = mine.findLast(entry => entry.mural.id.match(/^personal-\d+-(.+)$/)?.[1] === pattern.id);
        return { id: "personal:" + pattern.id, name: pattern.name, found: Boolean(board), owned: false,
          ...(board ? sheet(board.mural, board, "Personal mural") : {}), ...(board && done.includes(board) ? { owned: true, tag: "Finished" } : {}) };
      }) },
    ];
  },
};
const albumCounts = { pigments: "colours", pieces: "pieces", murals: "murals" };

function renderAlbum() {
  const groups = albums[album]().filter(group => group.entries.length), all = groups.flatMap(group => group.entries);
  if (!all.some(entry => entry.found && entry.id === albumPick[album])) albumPick[album] = (all.find(entry => entry.owned) ?? all.find(entry => entry.found))?.id ?? null;
  let number = 0;
  byId("journal-list").replaceChildren(...groups.flatMap(group => {
    const heading = element("li", "journal-tier");
    heading.dataset.rarity = group.rarity ?? "";
    heading.append(element("strong", "", t(group.title)), element("span", "", `${group.entries.filter(entry => entry.owned).length}/${group.entries.length}`));
    return [heading, ...group.entries.map(entry => {
      const row = element("li", "journal-entry"), slot = entry.found ? button("") : element("div"), label = "#" + String(++number).padStart(3, "0");
      row.dataset.rarity = entry.rarity ?? "";
      row.dataset.discovered = entry.found;
      slot.className = "journal-slot";
      slot.append(element("span", "journal-number", label), entry.found ? entry.art() : element("span", "journal-mystery", "?"));
      if (entry.found) {
        const active = entry.id === albumPick[album];
        slot.dataset.albumId = entry.id;
        slot.toggleAttribute("data-missing", !entry.owned);
        slot.setAttribute("aria-pressed", String(active));
        slot.tabIndex = active ? 0 : -1;
        slot.title = label + " · " + t(entry.name) + " · " + t(entry.tag);
        slot.setAttribute("aria-label", slot.title);
      } else row.setAttribute("aria-label", label + " · " + t("Undiscovered"));
      row.append(slot);
      return row;
    })];
  }));
  byId("journal-no-results").hidden = true;
  const entry = all.find(item => item.id === albumPick[album]), sheet = byId("album-entry");
  sheet.hidden = !entry;
  byId("journal-empty").hidden = Boolean(entry);
  if (!entry) write("journal-empty", "Nothing found here yet.");
  else {
    const tag = element("span", "rarity", t(entry.tag));
    sheet.dataset.rarity = tag.dataset.rarity = entry.rarity ?? "";
    sheet.toggleAttribute("data-custom", true);
    sheet.replaceChildren(element("h3", "", t(entry.name)), tag, ...entry.body());
  }
  const have = all.filter(item => item.owned).length, progress = `${have}/${all.length} ${t(albumCounts[album])}`, meter = byId("journal-meter");
  write("journal-progress", progress);
  meter.max = all.length;
  meter.value = have;
  meter.setAttribute("aria-valuetext", progress);
}
onChoice("journal-albums", "album", chosen => { album = chosen; renderJournal(); byId("journal-list").scrollTop = 0; StridePanorama.refresh(); });

function renderJournal() {
  for (const tab of byId("journal-albums").children) tab.setAttribute("aria-pressed", String(tab.dataset.album === album));
  byId("journal").dataset.album = album;
  byId("album-entry").hidden = true;
  if (album !== "minerals") { byId("journal-species").hidden = true; return renderAlbum(); }
  const records = Object.values(state.records);
  const discoveries = records.length;
  const total = catalogue.length;
  const query = searchKey(byId("journal-query").value).replace(/^#/, "");
  const discoveredOnly = byId("journal-discovered").checked;
  const discovered = [], groups = {};
  for (const [index, [id, mineral]] of catalogue.entries()) {
    const record = state.records[id];
    if (discoveredOnly && !record) continue;
    const number = "#" + String(index + 1).padStart(3, "0");
    if (!number.includes(query) && !(record && searchKey(t(mineral.name)).includes(query))) continue;
    const row = element("li", "journal-entry");
    row.dataset.rarity = mineral.rarity;
    (groups[mineral.rarity] ??= []).push(row);
    row.dataset.slot = index + 1;
    row.dataset.discovered = Boolean(record);
    const slot = record ? button("") : element("div");
    slot.className = "journal-slot";
    slot.append(element("span", "journal-number", number));
    if (record) {
      const art = element("img");
      art.loading = "lazy";
      art.src = sprite({ mineral: id, polished: id === journalSelection && journalFinish === "Polished" && record.polished });
      art.alt = "";
      purityArt(art, record.purity);          // the collection shows the best piece found
      slot.dataset.mineral = id;
      slot.setAttribute("aria-label", number + " · " + t(mineral.name));
      slot.title = slot.getAttribute("aria-label");
      slot.append(art);
      discovered.push(row);
    } else {
      row.setAttribute("aria-label", number + " · " + t("Undiscovered"));
      slot.append(element("span", "journal-mystery", "?"));
    }
    row.append(slot);
  }
  const buttons = discovered.map(row => row.firstElementChild);
  if (!buttons.some(slot => slot.dataset.mineral === journalSelection)) {
    journalSelection = buttons[0]?.dataset.mineral ?? null;
    journalFinish = "Raw";
  }
  for (const slot of buttons) {
    const active = slot.dataset.mineral === journalSelection;
    slot.setAttribute("aria-pressed", String(active));
    slot.tabIndex = active ? 0 : -1;
  }
  // One heading per rarity: how many species the player has and the chance with the equipped pickaxe.
  const chances = chancesByRarity(state.equipped, rules.activeTip(state, data));
  const rows = rarityOrder.filter(tier => groups[tier]).flatMap(tier => {
    const heading = element("li", "journal-tier");
    heading.dataset.rarity = tier;
    const members = tierMembers.get(tier);
    const owned = members.filter(id => state.records[id]).length;
    const polished = members.filter(id => state.records[id]?.polished).length;
    const counts = element("span", "journal-tier-counts");
    for (const [label, count] of [["Raw", owned], ["Polished", polished]]) {
      const progress = element("span", "", t(label) + " " + count + "/" + members.length);
      if (count === members.length) progress.dataset.complete = "";
      counts.append(progress);
    }
    heading.append(element("strong", "", t(tier)), counts,
      element("span", "journal-tier-chance", tier in chances ? chanceLabel(chances[tier]) : "0%"));
    return [heading, ...groups[tier]];
  });
  byId("journal-list").replaceChildren(...rows);
  byId("journal-no-results").hidden = rows.length > 0;
  renderJournalDetail();
  const progress = t`${discoveries}/${total} species`;
  write("journal-progress", progress);
  const meter = byId("journal-meter");
  meter.max = total;
  meter.value = discoveries;
  meter.setAttribute("aria-valuetext", progress);
}

function renderJournalDetail() {
  const record = state.records[journalSelection];
  byId("journal-species").hidden = !record;
  byId("journal-empty").hidden = Boolean(record);
  if (!record) {
    write("journal-empty", Object.keys(state.records).length ? "No matching discoveries." : "Mine a mineral to reveal its collection entry.");
    if (!Object.keys(state.records).length) {
      const forms = element("span", "drawer-locked-forms");
      for (const label of ["Raw", "Polished"]) {
        const card = element("span");
        card.append(element("strong", "", label), element("i", "", "?"));
        forms.append(card);
      }
      byId("journal-empty").prepend(forms);
    }
    return;
  }
  const mineral = data.minerals[journalSelection];
  write("journal-name", mineral.name);
  write("journal-rarity", t(mineral.rarity) + " · " + t`${record.polished ? 2 : 1}/2 forms`);
  byId("journal-rarity").dataset.rarity = mineral.rarity;
  purityArt(byId("journal-raw"), record.purity).src = sprite({ mineral: journalSelection });
  const polished = byId("journal-polished");
  if (record.polished) purityArt(polished, record.purity).src = sprite({ mineral: journalSelection, polished: true });
  else polished.removeAttribute("src");
  polished.hidden = !record.polished;
  byId("journal-locked").hidden = Boolean(record.polished);
  // The real mineral: a short sheet and a few sentences, for the entries that have them.
  const fact = data.facts?.[journalSelection], words = fact?.[globalThis.StrideLocale?.language] ?? fact?.en;
  byId("journal-facts").hidden = !fact;
  if (fact) {
    byId("journal-formula").parentElement.hidden = !fact.formula;
    byId("journal-formula").toggleAttribute("data-long", (fact.formula ?? "").length > 24);          // long formulas are set smaller, so the sheet keeps its height
    byId("journal-streak").parentElement.parentElement.hidden = !words.streak;
    byId("journal-system").parentElement.hidden = !fact.system;
    // Subscripts and charges become real <sub> and <sup>, which read better than the font's small digits.
    // A long formula may break before a bracket or the water.
    const low = "₀₁₂₃₄₅₆₇₈₉ₙₓ₋", high = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻", plain = "0123456789nx−0123456789+−", small = low + high;
    byId("journal-formula").replaceChildren(...(fact.formula ?? "").replace(/(?<=.)(?=[(·])/g, "\u200b").split(new RegExp(`([${low}]+|[${high}]+)`)).filter(Boolean).map(part =>
      small.includes(part[0]) ? element(low.includes(part[0]) ? "sub" : "sup", "", Array.from(part, sign => plain[small.indexOf(sign)]).join("")) : part));
    byId("journal-hardness").parentElement.hidden = !fact.hardness;
    byId("journal-hardness").textContent = globalThis.StrideLocale?.language === "pt-PT" ? fact.hardness?.replaceAll(".", ",") : fact.hardness;
    // The hardness as a mark on the scale of ten, with what that means in the hand. Wide ranges get no such note.
    const [soft, hard = soft] = (fact.hardness ?? "").split("–").map(Number);
    byId("journal-mohs").style.setProperty("--from", (soft - .25) * 10 + "%");
    byId("journal-mohs").style.setProperty("--to", (hard + .25) * 10 + "%");
    write("journal-hardness-note", !fact.hardness || hard - soft > 1.5 ? "" : hard <= 2.5 ? "A fingernail scratches it." : hard < 5.5 ? "A steel knife scratches it."
      : soft >= 7 ? "It scratches glass and steel." : soft >= 5.5 ? "It scratches glass." : "About as hard as glass.");
    byId("journal-streak").textContent = words.streak ?? "";
    byId("journal-streak-mark").style.setProperty("--mark", fact.streakColor);
    write("journal-system", fact.system ?? "");
    // The first sentence leads; the others follow as a short list. A full stop after an initial does not end a sentence.
    const [lead, ...rest] = words.about.split(/(?<=[^\p{Lu}]\.)\s+(?=\p{Lu})/u), list = element("ul");
    list.append(...rest.map(sentence => element("li", "", sentence)));
    byId("journal-about").replaceChildren(element("p", "", lead), ...(rest.length ? [list] : []));
  }
  byId("journal-species").dataset.rarity = mineral.rarity;
  const ink = data.pigments[mineral.pigment];
  byId("journal-gives").hidden = !ink;
  if (ink) { byId("journal-gives-swatch").style.backgroundColor = ink.color; write("journal-gives-name", ink.name); }
  renderMineralHints(byId("journal-hints"), mineral);
  for (const form of byId("journal-species").querySelectorAll("[data-journal-form]")) {
    form.disabled = form.dataset.journalForm === "Polished" && !record.polished;
    form.setAttribute("aria-pressed", String(journalFinish === form.dataset.journalForm));
    form.setAttribute("aria-label", t(form.disabled ? "Polished form undiscovered" : form.dataset.journalForm));
  }
  write("journal-purity", percent(record.purity));
  write("journal-weight", grams(record.weight));
  byId("journal-purity-meter").value = record.purity;
  byId("journal-purity-meter").parentElement.dataset.tier = purityTier(record.purity);
}

byId("journal-list").addEventListener("click", event => {
  const slot = event.target.closest("button[data-mineral]");
  if (!slot) return;
  const old = byId("journal-list").querySelector("[aria-pressed=true]");
  if (old && old !== slot) {
    old.tabIndex = -1;
    old.setAttribute("aria-pressed", "false");
    old.querySelector("img").src = sprite({ mineral: old.dataset.mineral });
  }
  journalSelection = slot.dataset.mineral;
  journalFinish = "Raw";
  slot.tabIndex = 0;
  slot.setAttribute("aria-pressed", "true");
  slot.querySelector("img").src = sprite({ mineral: journalSelection });
  renderJournalDetail();
  StridePanorama.refresh();
  if (matchMedia("(max-width: 760px)").matches) StridePanorama.reveal(byId("panorama-full"), byId("journal-species"), "start");
});

byId("journal-list").addEventListener("keydown", navigateSlots);
byId("journal-list").addEventListener("click", event => {
  const slot = event.target.closest("button[data-album-id]");
  if (!slot) return;
  albumPick[album] = slot.dataset.albumId;
  renderAlbum();
  byId("journal-list").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
  StridePanorama.refresh();
});
byId("journal-species").addEventListener("click", event => {
  const form = event.target.closest("[data-journal-form]");
  if (!form || form.disabled) return;
  journalFinish = form.dataset.journalForm;
  byId("journal-list").querySelector("[aria-pressed=true] img").src =
    sprite({ mineral: journalSelection, polished: journalFinish === "Polished" });
  renderJournalDetail();
});
byId("journal-query").placeholder = t("Name or catalogue number");

function render() {
  const usingPigmentAction = byId("pigment-actions").contains(document.activeElement);
  publishStream();
  if (gameGrid.dataset.view === "shop") renderShop();
  renderMural();
  renderCharacter();
  const rank = rules.rank(state);
  write("rank-progress", t`${rank.name} · ${rank.xp} total XP`);
  // The long road, where progression lives: level, experience to the next one and what it gives.
  const reward = Object.entries({ ...rules.unlocks.hair, ...rules.unlocks.face }).filter(([, lock]) => lock.level > rank.level).sort(([, a], [, b]) => a.level - b.level)[0];
  byId("level-strip").firstElementChild.textContent = t`Level ${rank.level}` + (rank.next ? " · " + t`${rank.xp - rank.start}/${rank.next - rank.start} XP to level ${rank.level + 1}` : "")
    + (reward ? " · " + t`At level ${reward[1].level}: ${t(pieceNames[reward[0]] ?? reward[0])}` : "");
  const purse = byId("coins");
  const before = purse.dataset.amount;
  purse.dataset.amount = state.coins;
  if (before !== undefined && Number(before) !== state.coins) {
    purse.dataset.change = (state.coins > Number(before) ? "+" : "") + (state.coins - Number(before));
    replay(purse);
  }
  write("coins", state.coins.toLocaleString(language));
  purse.setAttribute("aria-label", t`${state.coins} coins`);
  write("gear-coins", t`${state.coins} coins`);
  renderMine();
  renderFind();
  renderCollection();
  if (usingPigmentAction && gameGrid.dataset.view === "home") byId("find-context").focus({ preventScroll: true });
  if (gameGrid.dataset.view === "workshop") {
    renderRecipes();
    renderPalette();
    renderGear();
  }
  renderMissions();
  renderContracts();
  if (gameGrid.dataset.view === "journal") renderJournal();
  if (gameGrid.dataset.view === "guild-expedition") StrideExpedition.render();
  if (gameGrid.dataset.view === "diary") StrideDiary.render();
  if (gameGrid.dataset.view === "tournament") StrideContest.render();
  write("save-status", storageOn ? "Progress is stored in this browser." : "Progress lasts while this tab is open.");
  StridePanorama.refresh();
}

function renderExperience(rank, meterId, textId) {
  const meter = byId(meterId);
  meter.max = rank.next === undefined ? 1 : rank.next - rank.start;
  meter.value = rank.next === undefined ? 1 : rank.xp - rank.start;
  const experience = rank.next === undefined ? t`Max level · ${rank.xp} XP` : t`${meter.value}/${meter.max} XP`;
  write(textId, experience);
  meter.setAttribute("aria-valuetext", experience);
}

const starterLook = {
  name: "", skin: "Ochre", hair: "Long braid", head: "base", face: "Freckles", jacket: "Field jacket",
  hat: "Miner’s cap", trousers: "work-pants", boots: "work-boots", scarf: "none",
};
const slotLabels = {
  head: "Face", face: "Beard and freckles", skin: "Skin", hair: "Hair",
  hat: "Headwear", jacket: "Clothing", trousers: "Trousers", boots: "Boots",
};
// Display names; the ids and the art come from art/character-pixel/wardrobe/catalogue.py.
const pieceNames = {
  "base": "Original",
  "sunny": "Freckled smile",
  "keen": "Sharp features",
  "veteran": "Weathered",
  "dimple": "Dimpled",
  "stout": "Strong brow",
  "quiet": "Soft gaze",
  "grin": "Big grin", "wink": "Wink", "sleepy": "Sleepy", "surprised": "Surprised", "stern": "Stern", "scar": "Scarred",
  "rosy": "Rosy cheeks", "smirk": "Smirk", "big-nose": "Big nose", "lashes": "Long lashes", "tired": "Tired", "elder": "Elder",
  "Miner’s cap": "Miner's cap",
  "Crop": "Short crop",
  "Curls": "Short curls",
  "Long braid": "Long braid",
  "wavy-bob": "Wavy bob",
  "long-straight": "Long straight",
  "ponytail": "Ponytail",
  "bun": "Top bun",
  "pigtails": "Pigtails",
  "twin-braids": "Twin braids",
  "undercut": "Undercut",
  "spiky": "Spiky",
  "bowl": "Bowl cut",
  "dreads": "Dreadlocks",
  "Beard": "Short beard",
  "moustache": "Handlebar moustache",
  "goatee": "Goatee",
  "long-beard": "Long beard",
  "sideburns": "Mutton chops",
  "watch-cap": "Knit cap",
  "pith-helmet": "Expedition helmet",
  "beret": "Painter's beret",
  "baker": "Baker boy cap",
  "trail": "Trail hat",
  "trapper": "Trapper hat",
  "peaked": "Peaked cap",
  "bowler": "Bowler hat",
  "cowboy": "Cowboy hat",
  "bucket": "Bucket hat",
  "fedora": "Fedora",
  "bandana": "Bandana",
  "headband": "Headband",
  "kepi": "Kepi",
  "turban": "Turban",
  "nightcap": "Nightcap",
  "hood": "Cloth hood",
  "hard-hat": "Hard hat",
  "goggles": "Goggles",
  "straw": "Straw hat",
  "crown": "Paper crown",
  "Field jacket": "Field shirt",
  "Survey coat": "Survey coat",
  "waistcoat": "Tool waistcoat",
  "capelet": "Clasped capelet",
  "apron": "Lapidary apron",
  "lace-shirt": "Lace-up shirt",
  "henley": "Henley",
  "sailor": "Sailor shirt",
  "cable-knit": "Cable-knit jumper",
  "quilted": "Quilted jacket",
  "hoodie": "Hooded sweatshirt",
  "tshirt": "T-shirt",
  "tank": "Tank top",
  "polo": "Polo shirt",
  "flannel": "Checked shirt",
  "turtleneck": "Turtleneck",
  "cardigan": "Cardigan",
  "raincoat": "Raincoat",
  "lab-coat": "Assayer's coat",
  "poncho": "Poncho",
  "tunic": "Belted tunic",
  "wrap": "Wrap jacket",
  "denim": "Work jacket",
  "puffer-vest": "Padded vest",
  "striped": "Striped jersey",
  "duster": "Duster coat",
  "leather": "Leather coat",
  "work-pants": "Miner's trousers",
  "cargo": "Cargo trousers",
  "corduroy": "Corduroys",
  "knee-patch": "Patched trousers",
  "riding": "Riding breeches",
  "pinstripe": "Pinstripe trousers",
  "joggers": "Joggers",
  "shorts": "Shorts",
  "bermudas": "Long shorts",
  "skirt": "Skirt",
  "long-skirt": "Long skirt",
  "kilt": "Pleated kilt",
  "leggings": "Leggings",
  "wide-leg": "Wide trousers",
  "harem": "Baggy trousers",
  "rolled": "Rolled trousers",
  "work-boots": "Miner's boots",
  "ranger": "Ranger boots",
  "steel-toe": "Steel-toe boots",
  "canvas-boots": "Canvas boots",
  "buckle": "Buckle boots",
  "brogue": "Brogues",
  "waders": "Rubber boots",
  "sandals": "Sandals",
  "sneakers": "Sneakers",
  "clogs": "Wooden clogs",
  "riding-boots": "Riding boots",
  "fur-boots": "Fur boots",
  "slippers": "Slippers",
  "hiking": "Hiking shoes",
  "moccasins": "Moccasins",
  "scarf": "Scarf",
};
const imageSlots = ["head", "hat", "jacket", "trousers", "boots"];
const pieceCategory = byId("piece-category");
const pieceGallery = byId("piece-gallery");
const pieceOffer = byId("piece-offer");
const wardrobe = byId("wardrobe-form");
for (const [slot, title] of Object.entries(slotLabels)) {
  const label = element("label");
  const control = element("select");
  control.id = "look-" + slot;
  control.replaceChildren(...rules.styles[slot].map(choice => option(choice, pieceNames[choice] ?? choice)));
  label.append(element("span", "", title), control);
  byId("look-options").append(label);
}
// The creator's zones: every look slot, then the scarf, which is only a colour.
const zones = [...Object.keys(slotLabels), "scarf"];
const zoneNames = { ...slotLabels, scarf: "Scarf" };
// Hats keep their own colours; the hair is dyed instead.
const zoneDyes = { jacket: "cloth-dye", hair: "hair-dye", trousers: "trouser-dye", scarf: "scarf-dye" };
const skinSwatches = { Porcelain: "#f6cdb2", Ochre: "#e39a5f", Umber: "#a5663c", Ebony: "#6e4429" };
const wardrobeTabs = byId("wardrobe-tabs");
const wardrobeColours = byId("wardrobe-colours");
pieceCategory.replaceChildren(...zones.map(slot => option(slot, zoneNames[slot])));
pieceCategory.value = "jacket";
wardrobeTabs.replaceChildren(...zones.map(slot => {
  const tab = button(zoneNames[slot]);
  tab.dataset.slot = slot;
  return tab;
}));
wardrobeTabs.addEventListener("click", event => {
  const tab = event.target.closest("[data-slot]");
  if (!tab) return;
  pieceCategory.value = tab.dataset.slot;
  showPieceGallery();
});

function galleryIcon(choice) {
  if (choice === "Bareheaded" || Object.hasOwn(skinSwatches, choice)) return null;
  const slug = { "Miner’s cap": "cap", "Clean-shaven": "base", Freckles: "freckles" }[choice] ?? choice.toLowerCase().replaceAll(" ", "-");
  return "game/character/pixel/icons/" + slug + ".png";
}

// Swatches for the zone's dye: the pigments the player owns first, the rest dimmed as previews.
function showColours() {
  const source = byId(zoneDyes[pieceCategory.value] ?? "");
  wardrobeColours.hidden = !source || source.disabled;
  if (wardrobeColours.hidden) return wardrobeColours.replaceChildren();
  const preview = choice => Number(choice.parentElement.label === t("Preview colours"));
  // Colours the player can use come first; the ones still to unlock follow.
  wardrobeColours.replaceChildren(...[...source.options].sort((a, b) => preview(a) - preview(b)).map(choice => {
    const swatch = button(choice.value === "none" ? "∅" : "");
    swatch.dataset.dye = choice.value;
    swatch.title = choice.textContent;
    swatch.setAttribute("aria-label", choice.textContent);
    swatch.setAttribute("aria-pressed", String(choice.value === source.value));
    swatch.style.backgroundColor = data.pigments[choice.value]?.color ?? (choice.value === "none" ? "transparent" : "#b9ae98");
    if (choice.parentElement.label === t("Preview colours")) swatch.dataset.locked = "";
    return swatch;
  }));
  // A label parts the colours the player has from the ones still to find, with how many those are.
  const locked = wardrobeColours.querySelectorAll("[data-locked]");
  if (locked.length) locked[0].before(element("span", "colour-break", t`Still to find: ${locked.length}`));
}
wardrobeColours.addEventListener("click", event => {
  const swatch = event.target.closest("[data-dye]");
  const source = byId(zoneDyes[pieceCategory.value] ?? "");
  if (!swatch || !source) return;
  source.value = swatch.dataset.dye;
  source.dispatchEvent(new Event("input", { bubbles: true }));
  showColours();
});

// What a locked piece asks for, short enough for a tile.
function lockText(lock) {
  return lock.coins ? t`${lock.coins} coins` : lock.mould ? t`Mould: ${t(lock.mould)}` : lock.level ? t`Level ${lock.level}`
    : lock.mission ? t`Mission: ${t(data.missions[lock.mission]?.name ?? lock.mission)}` : lock.expedition ? t("Finish a Guild Expedition")
    : lock.mural ? t(lock.mural === "community" ? "Finish a guild mural" : "Finish a personal mural") : t`Find: ${t(lock.rarity)}`;
}

// A locked piece can be tried on. Under the gallery the creator says what it asks for, with the buy button for shop pieces.
function showPieceOffer() {
  const slot = pieceCategory.value, piece = byId("look-" + slot)?.value;
  const lock = piece ? rules.pieceLock(state, data, slot, piece) : null;
  pieceOffer.hidden = !lock;
  updateSave();
  if (!lock) return;
  write("piece-offer-text", t`${t(pieceNames[piece] ?? piece)} · ${lockText(lock)}`);
  const buy = byId("buy-piece");
  buy.hidden = !lock.coins;
  buy.disabled = state.coins < (lock.coins ?? 0);
  buy.toggleAttribute("data-short", buy.disabled);
  buy.textContent = state.coins < (lock.coins ?? 0) ? t`${lock.coins - state.coins} more coins needed` : t`Buy · ${lock.coins} coins`;
}
byId("buy-piece").addEventListener("click", async () => {
  const slot = pieceCategory.value;
  await run({ type: "buy-piece", slot, piece: byId("look-" + slot).value });
  showPieceGallery();
});

function showPieceGallery() {
  const slot = pieceCategory.value;
  for (const tab of wardrobeTabs.children) tab.setAttribute("aria-pressed", String(tab.dataset.slot === slot));
  const control = byId("look-" + slot);
  pieceGallery.hidden = !control;
  if (pieceGallery.dataset.slot !== slot) {
    const tiles = (rules.styles[slot] ?? []).map(choice => {
      const tile = button(pieceNames[choice] ?? choice);
      tile.dataset.choice = choice;
      tile.append(element("small", "piece-lock"));
      const icon = galleryIcon(choice);
      if (icon || skinSwatches[choice]) {
        const swatch = element("span", "piece-icon");
        if (icon) swatch.style.backgroundImage = `url("${icon}")`;
        else swatch.style.backgroundColor = skinSwatches[choice];
        swatch.setAttribute("aria-hidden", "true");
        tile.prepend(swatch);
      } else {
        const empty = element("span", "no-headwear", "∅");
        empty.setAttribute("aria-hidden", "true");
        tile.prepend(empty);
      }
      return tile;
    });
    pieceGallery.replaceChildren(...tiles);
    pieceGallery.dataset.slot = slot;
  }
  for (const tile of pieceGallery.children) {
    tile.setAttribute("aria-pressed", String(tile.dataset.choice === control?.value));
    const lock = rules.pieceLock(state, data, slot, tile.dataset.choice);
    tile.toggleAttribute("data-locked", Boolean(lock));
    tile.hidden = Boolean(lock);                       // the editor lists only what the player owns; the shop sells the rest
    // Ownership is said, not implied: the piece of the saved look, then the pieces earned or bought.
    const own = lock ? "" : state.character?.[slot] === tile.dataset.choice ? "Wearing" : rules.unlocks[slot]?.[tile.dataset.choice] ? "Owned" : "";
    // A painted piece says its grade after its ownership.
    const grade = state.designs?.[paintKey(slot, { [slot]: tile.dataset.choice }) ?? ""]?.grade;
    tile.querySelector(".piece-lock").textContent = lock ? lockText(lock) : [own, grade].filter(Boolean).map(word => t(word)).join(" · ");
    tile.toggleAttribute("data-own", Boolean(own));
  }
  showPieceOffer();
  showColours();
}

// The shop: everything sold for coins, in one place. Choosing a card shows it (a wardrobe piece is tried on
// the character); one button buys. It uses the same rules as the character editor ("buy-piece") and the
// Pickaxes page ("buy"), so a purchase made in either place is owned in both.
const shopZones = ["tools", "tips", ...Object.keys(slotLabels).filter(slot => Object.values(rules.unlocks[slot] ?? {}).some(rule => rule.coins))];
const shopNames = { ...slotLabels, tools: "Pickaxes", tips: "Tips" };
const shopGoods = zone => zone === "tools" || zone === "tips" ? zone : "piece";
const shopTabs = byId("shop-tabs"), shopList = byId("shop-list");
let shopSlot = shopZones[0], shopPiece = null;
shopTabs.replaceChildren(...shopZones.map(slot => {
  const tab = button(shopNames[slot]);
  tab.dataset.slot = slot;
  return tab;
}));
const rareShare = toolId => Object.entries(chancesByRarity(toolId)).reduce((sum, [tier, chance]) => sum + (rarityOrder.indexOf(tier) >= 2 ? chance : 0), 0);
const tipColours = { stone: "white, grey and black", earth: "yellow, orange and brown", reds: "red and rose", foliage: "green", sea: "blue", violets: "violet" };

// The pigments the player's murals still lack: pixels left to paint beyond the stock, a mixed colour counted as its ingredients.
function muralWants() {
  const wants = new Set();
  const add = id => data.recipes[id] ? Object.keys(data.recipes[id].ingredients).forEach(add) : wants.add(id);
  for (const scope of ["community", "personal"]) {
    const board = rules.muralBoard(state, data, scope);
    if (!board) continue;
    for (const [id, cells] of Object.entries(board.mural.needs)) {
      const left = cells.filter(([x, y]) => !Object.hasOwn(board.filledPixels, y * board.mural.gridSize + x)).length;
      if (left > (state.pigments[id] ?? 0)) add(id);
    }
  }
  return wants;
}

function shopStock(zone) {
  // Pickaxes stay in the order of the ladder: each asks for the one before it.
  if (zone === "tools") return Object.entries(data.tools).map(([id, tool]) => {
    const owned = state.owned.includes(id), blocked = Boolean(tool.requires) && !state.owned.includes(tool.requires);
    return { id, name: tool.name, icon: tool.art, coins: tool.cost, owned, tool, blocked, short: !owned && (blocked || state.coins < tool.cost),
      tag: state.equipped === id ? "Equipped" : owned ? "Owned" : t`${tool.cost} coins` };
  });
  // Tips are consumables: never owned for good, bought again and again. Each helps the search for one family of colours.
  if (zone === "tips") return Object.entries(data.tips).map(([id, tip]) => {
    const have = state.tips[id] ?? 0, blocked = !state.owned.some(tool => data.tools[tool].tier >= tip.tier);
    return { id, name: tip.name, icon: tip.art, coins: tip.cost, owned: false, tip, have, blocked, fitted: rules.activeTip(state, data) === id,
      short: blocked || state.coins < tip.cost, tag: t`${tip.cost} coins`, extra: have ? t`You have ${have}` : "", extraReady: true };
  });
  // Wardrobe: cheapest first, so there is always something within reach at the top; owned pieces step to the end.
  return Object.entries(rules.unlocks[zone]).filter(([, rule]) => rule.coins).map(([piece, rule]) => {
    const owned = !rules.pieceLock(state, data, zone, piece);
    return { id: piece, name: pieceNames[piece] ?? piece, icon: galleryIcon(piece), coins: rule.coins, owned,
      short: !owned && state.coins < rule.coins, tag: owned ? "Owned" : t`${rule.coins} coins` };
  }).sort((a, b) => a.owned - b.owned || a.coins - b.coins);
}

// A grade for everything the shop sells, on the scale the minerals already use: pickaxes and tips by their tier,
// wardrobe pieces by their price. It only dresses the card; it changes no rule.
function shopGrade(entry) {
  const tier = entry.tool?.tier ?? entry.tip?.tier;
  const step = tier ? [3, 6, 9, 11].findIndex(top => tier <= top) : [100, 300, 1000].findIndex(top => entry.coins <= top);
  return rarityOrder[step < 0 ? (tier ? 4 : 3) : step];
}

// What the panel says under the name of the chosen thing.
function shopNote(goods, chosen) {
  if (goods === "piece") return [chosen.owned ? "You own this piece. Wear it in the character editor." : "Trying it on is free. Buying adds it to your wardrobe."];
  const pickaxe = id => t(data.tools[id].name);
  if (goods === "tools") return [t`Rare or better: ${roughChance.format(rareShare(chosen.id))}% of finds · Empty strike: ${roughChance.format(rules.emptyChance(data, chosen.id) * 100)}%`,
    chosen.blocked && t`Requires ${pickaxe(chosen.tool.requires)}`].filter(Boolean);
  const { tip } = chosen, first = Object.keys(data.tools).find(id => data.tools[id].tier >= tip.tier);
  const aimed = id => tip.rarity ? data.minerals[id].rarity === tip.rarity : tip.minerals.includes(id);
  const share = tipId => roughChance.format(Object.entries(rules.miningOdds(data, state.equipped, tipId)).reduce((sum, [id, chance]) => sum + (aimed(id) ? chance : 0), 0));
  const wants = muralWants(), wanted = (tip.minerals ?? []).map(id => data.minerals[id].pigment).filter(id => wants.has(id));
  return [tip.rarity ? t`Makes a ${t(tip.rarity)} find ${tip.factor} times as likely. Rarer finds do not change.`
      : t`Helps you find the ${tip.minerals.length} minerals of ${t(tipColours[tip.family])} pigments, up to ${t(tip.upTo)}: each comes up about ${tip.factor} times as often.`,
    t("Each find uses up one tip. An empty strike does not."),
    data.tools[state.equipped].tier >= tip.tier ? t`With ${pickaxe(state.equipped)}: ${share()}% → ${share(chosen.id)}% of finds`
      : t`Fits the ${pickaxe(first)} or better.`,
    wanted.length && t`Your murals still lack: ${wanted.slice(0, 3).map(id => t(data.pigments[id].name)).join(", ")}${wanted.length > 3 ? "…" : ""}`].filter(Boolean);
}

function renderShop() {
  const goods = shopGoods(shopSlot), pieces = shopStock(shopSlot);
  // The first card shown is the next thing to buy: the next pickaxe of the ladder, the tip in use, or the cheapest piece.
  if (!pieces.some(entry => entry.id === shopPiece)) shopPiece = (goods === "tools" ? pieces.find(entry => !entry.owned && !entry.blocked) ?? pieces.find(entry => entry.id === state.equipped)
    : goods === "tips" ? pieces.find(entry => entry.fitted) ?? pieces[0] : pieces[0]).id;
  const chosen = pieces.find(entry => entry.id === shopPiece);
  // Focus stays in the shop when the list is rebuilt, and when a button hides after a purchase.
  const held = shopList.contains(document.activeElement) || [byId("shop-buy"), byId("shop-use")].includes(document.activeElement);
  for (const tab of shopTabs.children) tab.setAttribute("aria-pressed", String(tab.dataset.slot === shopSlot));
  shopList.replaceChildren(...pieces.map(entry => {
    const card = button(entry.name);
    card.dataset.piece = entry.id;
    card.setAttribute("aria-pressed", String(entry.id === shopPiece));
    card.toggleAttribute("data-owned", entry.owned);
    card.toggleAttribute("data-short", !entry.owned && state.coins < entry.coins);      // the price turns red only for coins
    card.toggleAttribute("data-locked", Boolean(entry.blocked));
    const icon = element("span", "piece-icon");
    icon.style.backgroundImage = `url("${entry.icon}")`;
    icon.setAttribute("aria-hidden", "true");
    card.prepend(icon);
    card.dataset.rarity = shopGrade(entry);
    card.append(element("small", "shop-grade", t(card.dataset.rarity)));
    card.append(element("small", "shop-price", entry.tag));
    if (entry.extra) card.append(element("small", "shop-tip tip-ready", entry.fitted ? entry.extra + " · " + t("on the pickaxe") : entry.extra));
    return card;
  }));
  // Right side: a wardrobe piece on the character, or the pickaxe or tip itself with what it does.
  byId("shop-preview").hidden = goods !== "piece";
  byId("shop-art").hidden = goods === "piece";
  byId("shop-edit").hidden = goods !== "piece";
  if (goods !== "piece") byId("shop-art").src = chosen.icon;
  else {
    fitFigure(byId("shop-preview"));      // the canvas was hidden on the other tabs, so its size was never set
    drawLook(byId("shop-preview"), { ...(state.character ?? starterLook), [shopSlot]: shopPiece }, state.background);
  }
  write("shop-preview-name", chosen.name);
  byId("shop-preview-note").replaceChildren(...inkBlock([...shopNote(goods, chosen), ...(goods === "tools" ? toolRows(chosen.id) : [])]));
  const buy = byId("shop-buy"), use = byId("shop-use");
  buy.hidden = chosen.owned && (goods !== "tools" || state.equipped === chosen.id);
  buy.disabled = chosen.short;
  buy.toggleAttribute("data-short", chosen.short);
  buy.textContent = chosen.owned ? t("Equip") : chosen.blocked && goods === "tips" ? t("Needs a better pickaxe")
    : state.coins < chosen.coins ? t`${chosen.coins - state.coins} more coins needed` : t`Buy · ${chosen.coins} coins`;
  // A tip in the bag goes on the pickaxe in hand, or comes off it.
  use.hidden = !chosen.have;
  use.disabled = !chosen.fitted && goods === "tips" && data.tools[state.equipped].tier < chosen.tip.tier;
  use.textContent = t(chosen.fitted ? "Take off the pickaxe" : "Put on the pickaxe");
  if (held && (document.activeElement === document.body || document.activeElement.hidden)) shopList.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  write("shop-coins", t`${state.coins} coins`);
  const all = goods === "piece" ? shopZones.filter(zone => shopGoods(zone) === "piece").flatMap(shopStock) : pieces, have = all.filter(entry => entry.owned).length;
  write("shop-count", goods === "tools" ? t`${have} of ${all.length} pickaxes owned` : goods === "piece" ? t`${have} of ${all.length} pieces owned`
    : t`${all.reduce((sum, entry) => sum + entry.have, 0)} tips in your bag`);
}
shopTabs.addEventListener("click", event => {
  const tab = event.target.closest("[data-slot]");
  if (!tab) return;
  shopSlot = tab.dataset.slot;
  shopPiece = null;
  renderShop();
});
shopList.addEventListener("click", event => {
  const card = event.target.closest("[data-piece]");
  if (!card) return;
  shopPiece = card.dataset.piece;
  renderShop();
  shopList.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
});
byId("shop-buy").addEventListener("click", () => {
  const goods = shopGoods(shopSlot);
  if (goods === "piece") run({ type: "buy-piece", slot: shopSlot, piece: shopPiece });
  else if (goods === "tips") run({ type: "buy-tip", tip: shopPiece });
  else run({ type: state.owned.includes(shopPiece) ? "equip" : "buy", tool: shopPiece });
});
byId("shop-use").addEventListener("click", () => run({ type: "fit-tip", tip: rules.activeTip(state, data) === shopPiece ? null : shopPiece }));

pieceCategory.addEventListener("input", showPieceGallery);
pieceGallery.addEventListener("click", event => {
  const tile = event.target.closest("[data-choice]");
  if (!tile) return;
  const control = byId("look-" + pieceCategory.value);
  control.value = tile.dataset.choice;
  control.dispatchEvent(new Event("input", { bubbles: true }));
  showPieceGallery();
});

// Painted pieces. A player paints the cloth of a piece they own, pixel by pixel, with the colours they have found.
const figureArt = globalThis.drawStrideCharacter;
const paintDialog = byId("paint-dialog"), paintCanvas = byId("paint-canvas");
// The piece of a zone that can be painted, as the key of its design, or null: hats drawn with the hair and the leather coat have no cloth of their own.
function paintKey(slot, look) {
  if (slot === "scarf") return look.scarf === "none" ? null : "scarf:scarf";
  if (slot === "hat") return ["hood", "headband"].includes(look.hat) ? "hat:" + look.hat : null;
  if (slot === "jacket") return look.jacket && look.jacket !== "leather" ? "jacket:" + look.jacket : null;
  return slot === "trousers" && look.trousers ? "trousers:" + look.trousers : null;
}
// A painted pixel as the character art reads it: the colour, and the finish its pigment's rarity gives.
// Common and Uncommon are matte; Rare sparkles; Very Rare and Exceptional are metallic; the three above are radiant.
function paintColour(id) {
  const finish = rules.freePaint(data, id) ? 0 : [0, 0, 1, 2, 2, 3, 3, 3][rarityOrder.indexOf(rules.pigmentRarity(data, id))] ?? 0;
  return 0x1000000 + finish * 0x2000000 + parseInt(data.pigments[id].color.slice(1), 16);
}
const paintLayers = new Map();
function paintLayer(runs) {
  const key = JSON.stringify(runs);
  if (!paintLayers.has(key)) {
    if (paintLayers.size > 40) paintLayers.clear();
    const layer = new Uint32Array(figureArt.W * figureArt.H);
    for (const [id, list] of Object.entries(runs)) {
      const colour = paintColour(id);
      for (let at = 0; at < list.length; at += 2) layer.fill(colour, list[at], list[at] + list[at + 1]);
    }
    paintLayers.set(key, { key, layer });
  }
  return paintLayers.get(key);
}
let painting = null;                                   // the piece open in the paint dialog
// What the character art needs to show a look's painted pieces: the saved designs, or the one being painted.
function lookPaint(look) {
  const painted = { key: "" };
  for (const slot of ["jacket", "trousers", "hat", "scarf"]) {
    const key = paintKey(slot, look);
    const entry = key && key === painting?.key ? { key: "draft" + painting.revision, layer: painting.colours }
      : state.designs?.[key] ? paintLayer(state.designs[key].runs) : null;
    if (entry) { painted[slot] = entry.layer; painted.key += slot + entry.key; }
  }
  return painted.key ? painted : null;
}

function paintRuns() {
  const runs = {};
  for (let at = 0; at < painting.ids.length; at++) {
    const index = painting.ids[at];
    if (!index) continue;
    let end = at + 1;
    while (end < painting.ids.length && painting.ids[end] === index) end++;
    (runs[painting.list[index - 1]] ??= []).push(at, end - at);
    at = end - 1;
  }
  return runs;
}

function drawPainting() {
  const { W, H } = figureArt, { box, base, atlas, end } = painting;
  const pixels = figureArt.piece(atlas, base, null, undefined, painting.colours);
  pixels.fill(0, end * W * 4);
  const sheet = document.createElement("canvas");
  sheet.width = W; sheet.height = H;
  sheet.getContext("2d").putImageData(new ImageData(pixels, W, H), 0, 0);
  const ctx = paintCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#3e3546";
  ctx.fillRect(0, 0, paintCanvas.width, paintCanvas.height);
  ctx.drawImage(sheet, box.x, box.y, box.w, box.h, 0, 0, paintCanvas.width, paintCanvas.height);
  if (document.activeElement === paintCanvas) {          // the keyboard's brush
    const scale = paintCanvas.width / box.w, [cx, cy] = painting.cursor, side = painting.brush * scale;
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#2e222f"; ctx.strokeRect((cx - box.x) * scale - 1, (cy - box.y) * scale - 1, side + 2, side + 2);
    ctx.strokeStyle = "#ffffff"; ctx.strokeRect((cx - box.x) * scale + 1, (cy - box.y) * scale + 1, side - 2, side - 2);
  }
  drawLook(byId("paint-preview"), painting.look, draftBackground);
  // The bill: what saving would spend, and the grade the piece would have.
  const runs = paintRuns(), cost = rules.paintCost(state, data, painting.key, runs) ?? {};
  const short = Object.entries(cost).some(([id, units]) => amount(state.pigments, id) < units);
  const list = Object.entries(cost).map(([id, units]) => t`${units} × ${t(data.pigments[id].name)} (you have ${amount(state.pigments, id)})`).join(", ");
  const grade = rules.designGrade(data, runs, painting.cloth);
  byId("paint-bill").textContent = (list ? t`Cost: ${list}.` : t("Free to save.")) + (grade ? " " + t`Grade: ${t(grade)}` : "");
  byId("paint-bill").toggleAttribute("data-short", short);
  byId("paint-save").disabled = short;
}

function choosePaint(id) {
  painting.pigment = id;
  for (const swatch of byId("paint-palette").children) swatch.setAttribute("aria-pressed", String((swatch.dataset.pigment ?? null) === id));
  const rarity = id && !rules.freePaint(data, id) ? rules.pigmentRarity(data, id) : null;
  byId("paint-colour").textContent = !id ? t("Eraser") : rules.freePaint(data, id) ? t`${t(data.pigments[id].name)} · free`
    : t`${t(data.pigments[id].name)} · ${t(rarity ?? "Mixed colour")} · ${amount(state.pigments, id)} in stock`;
  const finish = id ? ["", "Sparkle finish", "Metallic finish", "Radiant finish"][paintColour(id) >>> 25] : "";
  if (finish) byId("paint-colour").append(" · " + t(finish));
}

async function openPaint() {
  const look = readOutfit(), slot = pieceCategory.value, key = paintKey(slot, look);
  if (!key) return;
  const { W, H } = figureArt, piece = key.slice(key.indexOf(":") + 1);
  const [atlas, boots] = await Promise.all([figureArt.atlas(figureArt.file(piece)), figureArt.atlas(look.boots)]);
  // Trouser legs are tucked into the boots, as the figure draws them.
  let end = H;
  if (slot === "trousers") {
    let bootTop = 0;
    while (bootTop < H && !boots.subarray(bootTop * W * 4, (bootTop + 1) * W * 4).some((value, at) => at % 4 === 3 && value >= 128)) bootTop++;
    end = Math.min(H, bootTop + 5);
  }
  const mask = new Uint8Array(W * H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0, cloth = 0;
  for (let at = 0; at < W * end; at++) if (atlas[at * 4 + 3] >= 128) {
    const x = at % W, y = (at - x) / W;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (atlas[W * H * 4 + at * 4 + 3]) { mask[at] = 1; cloth++; }
  }
  const box = { x: Math.max(0, x0 - 3), y: Math.max(0, y0 - 3) };
  box.w = Math.min(W, x1 + 4) - box.x; box.h = Math.min(H, y1 + 4) - box.y;
  const base = slot === "jacket" ? data.pigments[look.cloth]?.color ?? figureArt.linen
    : slot === "trousers" ? piece === "work-pants" ? figureArt.workBrown : data.pigments[look.trouserDye]?.color ?? figureArt.linen
    : slot === "scarf" ? data.pigments[look.scarf]?.color ?? "#d8b48b" : figureArt.linen;
  painting = { slot, piece, key, look, atlas, mask, box, end, cloth, base, brush: 4, pigment: null, revision: 0,
    cursor: [box.x + (box.w >> 1), box.y + (box.h >> 1)],
    list: [], ids: new Uint16Array(W * H), colours: new Uint32Array(W * H) };
  for (const [id, list] of Object.entries(state.designs?.[key]?.runs ?? {})) {
    const index = painting.list.push(id), colour = paintColour(id);
    for (let at = 0; at < list.length; at += 2) { painting.ids.fill(index, list[at], list[at] + list[at + 1]); painting.colours.fill(colour, list[at], list[at] + list[at + 1]); }
  }
  const scale = Math.max(2, Math.floor(440 / Math.max(box.w, box.h)));
  paintCanvas.width = box.w * scale; paintCanvas.height = box.h * scale;
  write("paint-title", t`Paint: ${t(pieceNames[piece] ?? piece)}`);
  byId("paint-brushes").replaceChildren(...[1, 2, 4, 8].map(size => {
    const choice = button(size + " px");
    choice.dataset.brush = size;
    choice.setAttribute("aria-pressed", String(size === painting.brush));
    return choice;
  }));
  // Colours the player has met: the free base colours first, then the special ones by rarity.
  const rank = id => rules.freePaint(data, id) ? -1 : rarityOrder.indexOf(rules.pigmentRarity(data, id) ?? "Common");
  const found = Object.keys(data.pigments).filter(id => rules.colourFound(state, data, id))
    .sort((a, b) => rank(a) - rank(b) || t(data.pigments[a].name).localeCompare(t(data.pigments[b].name), language));
  const eraser = button("∅");
  eraser.setAttribute("aria-label", t("Eraser"));
  eraser.title = t("Eraser");
  byId("paint-palette").replaceChildren(eraser, ...found.map(id => {
    const swatch = button("");
    swatch.dataset.pigment = id;
    swatch.style.backgroundColor = data.pigments[id].color;
    swatch.title = t(data.pigments[id].name) + (rules.freePaint(data, id) ? "" : " · " + amount(state.pigments, id));
    swatch.setAttribute("aria-label", swatch.title);
    if (!rules.freePaint(data, id)) swatch.dataset.special = "";
    return swatch;
  }));
  choosePaint(found[0] ?? null);
  paintDialog.showModal();
  drawPainting();
}

function paintStroke(event) {
  const { box, brush } = painting, frame = paintCanvas.getBoundingClientRect();
  paintAt(box.x + Math.floor((event.clientX - frame.left) / frame.width * box.w) - (brush >> 1),
    box.y + Math.floor((event.clientY - frame.top) / frame.height * box.h) - (brush >> 1));
}
// Paints the brush with its top left corner at a pixel of the figure.
function paintAt(x, y) {
  const { W, H } = figureArt, { mask, brush, pigment } = painting;
  let index = 0, colour = 0;
  if (pigment) {
    index = painting.list.indexOf(pigment) + 1 || painting.list.push(pigment);
    colour = paintColour(pigment);
  }
  // A fast drag skips pixels between two pointer events: fill the line from the last point.
  const from = painting.last ?? [x, y], steps = Math.max(Math.abs(x - from[0]), Math.abs(y - from[1]), 1);
  for (let step = 0; step <= steps; step++) {
    const sx = Math.round(from[0] + (x - from[0]) * step / steps), sy = Math.round(from[1] + (y - from[1]) * step / steps);
    for (let py = Math.max(0, sy); py < Math.min(H, sy + brush); py++) for (let px = Math.max(0, sx); px < Math.min(W, sx + brush); px++) {
      const at = py * W + px;
      if (mask[at]) { painting.ids[at] = index; painting.colours[at] = colour; }
    }
  }
  painting.last = [x, y];
  painting.revision++;
  if (!painting.frame) painting.frame = requestAnimationFrame(() => { if (painting) { painting.frame = 0; drawPainting(); } });
}
paintCanvas.addEventListener("pointerdown", event => { paintCanvas.setPointerCapture(event.pointerId); painting.last = null; paintStroke(event); });
paintCanvas.addEventListener("pointermove", event => { if (paintCanvas.hasPointerCapture(event.pointerId)) paintStroke(event); });
// The keyboard: the arrows move the brush by its own size (one pixel with Shift); Space or Enter paints.
paintCanvas.addEventListener("keydown", event => {
  const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (!move && event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  const { box, brush, cursor } = painting, step = event.shiftKey ? 1 : brush;
  if (move) {
    cursor[0] = Math.max(box.x, Math.min(box.x + box.w - brush, cursor[0] + move[0] * step));
    cursor[1] = Math.max(box.y, Math.min(box.y + box.h - brush, cursor[1] + move[1] * step));
    drawPainting();
  } else { painting.last = null; paintAt(cursor[0], cursor[1]); }
});
for (const type of ["focus", "blur"]) paintCanvas.addEventListener(type, () => painting && drawPainting());
byId("paint-brushes").addEventListener("click", event => {
  const choice = event.target.closest("[data-brush]");
  if (!choice) return;
  painting.brush = Number(choice.dataset.brush);
  for (const other of byId("paint-brushes").children) other.setAttribute("aria-pressed", String(other === choice));
});
byId("paint-palette").addEventListener("click", event => {
  const swatch = event.target.closest("button");
  if (swatch) choosePaint(swatch.dataset.pigment ?? null);
});
byId("paint-clear").addEventListener("click", () => { painting.ids.fill(0); painting.colours.fill(0); painting.revision++; drawPainting(); });
byId("paint-cancel").addEventListener("click", () => paintDialog.close());
byId("paint-save").addEventListener("click", async () => {
  const { slot, piece, cloth } = painting;
  if (await run({ type: "paint-piece", slot, piece, cloth, runs: paintRuns() })) paintDialog.close();
});
paintDialog.addEventListener("close", () => { painting = null; showPieceGallery(); previewOutfit(); });
byId("paint-piece").addEventListener("click", openPaint);

function prepareDyes() {
  const unlocked = new Set(state.scarfDyes);
  const groups = ["Unlocked dyes", "Pigments in stock", "Preview colours"].map(label => {
    const group = element("optgroup");
    group.label = t(label);
    return group;
  });
  const pigments = Object.entries(data.pigments).sort(([, a], [, b]) => t(a.name).localeCompare(t(b.name), language));
  for (const [id, pigment] of pigments) {
    const group = unlocked.has(id) ? 0 : amount(state.pigments, id) > 0 ? 1 : 2;
    groups[group].append(option(id, pigment.name));
  }
  const available = groups.filter(group => group.children.length);
  byId("scarf-dye").replaceChildren(option("none", "No scarf"), option("undyed", "Natural linen"), ...available.map(group => group.cloneNode(true)));
  for (const id of ["cloth-dye", "hat-dye", "trouser-dye"]) {
    byId(id).replaceChildren(option("undyed", "Undyed fabric"), ...available.map(group => group.cloneNode(true)));
  }
  byId("hair-dye").replaceChildren(option("undyed", "Natural hair"), ...available.map(group => group.cloneNode(true)));
}

const garmentDyeFields = {
  jacket: { control: "cloth-dye", saved: "clothDyes" }, hat: { control: "hat-dye", saved: "hatDyes" },
  trousers: { control: "trouser-dye", saved: "trouserDyes" },
};
function selectGarmentDye(slot) {
  const { control, saved } = garmentDyeFields[slot];
  const choice = byId("look-" + slot).value;
  const dye = byId(control);
  dye.disabled = ["Bareheaded", "Miner’s cap", "work-pants", "hard-hat", "goggles", "straw", "crown", "leather"].includes(choice);
  dye.value = dye.disabled ? "undyed" : state.character?.[saved]?.[choice] ?? "undyed";
}

let outfitDraft = null, discardDraft = false;
function openWardrobe() {
  prepareDyes();
  const draft = outfitDraft;
  outfitDraft = null;
  const look = draft?.look ?? state.character ?? starterLook;
  draftBackground = draft?.background ?? state.background;
  byId("character-name").value = look.name;
  for (const slot of Object.keys(rules.styles)) byId("look-" + slot).value = look[slot];
  byId("scarf-dye").value = look.scarf;
  byId("hair-dye").value = look.hairDye ?? "undyed";
  byId("wardrobe-feedback").hidden = true;
  for (const slot of Object.keys(garmentDyeFields)) selectGarmentDye(slot);
  if (draft) for (const [id, value] of [["cloth-dye", draft.look.cloth], ["trouser-dye", draft.look.trouserDye]]) {
    if (!byId(id).disabled && [...byId(id).options].some(option => option.value === value)) byId(id).value = value;
  }
  showPieceGallery();
  if (previewDye) {
    byId("cloth-dye").value = previewDye;
    previewDye = null;
  }
  renderBackgroundPicker();
  previewOutfit();
}

function readOutfit() {
  const look = {
    name: byId("character-name").value.trim(), scarf: byId("scarf-dye").value, cloth: byId("cloth-dye").value,
    hairDye: byId("hair-dye").value, trouserDye: byId("trouser-dye").value,
  };
  for (const slot of Object.keys(rules.styles)) look[slot] = byId("look-" + slot).value;
  return look;
}

const backgroundImages = new Map();
function completedBackground(background) {
  const mural = rules.backgroundMural(state, data, background);
  return mural ? finishedMural(mural) : null;
}
// A mural as it looks when every pixel is painted, drawn once.
function finishedMural(mural) {
  const key = JSON.stringify([mural.id, Object.keys(mural.needs)]);
  if (!backgroundImages.has(key)) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = mural.gridSize * 4;
    const filled = {};
    for (const [id, cells] of Object.entries(mural.needs)) {
      for (const [x, y] of cells) filled[y * mural.gridSize + x] = id;
    }
    drawPlayableMural(canvas.getContext("2d"), mural, data.pigments, filled, null, false);
    backgroundImages.set(key, canvas);
  }
  return backgroundImages.get(key);
}

function drawLook(canvas, look, backgroundId = state.background, portrait = false) {
  const cloth = look.cloth ?? look.clothDyes?.[look.jacket];
  const hairDye = look.hairDye;
  const trouserDye = look.trouserDye ?? look.trouserDyes?.[look.trousers];
  const scarfColour = look.scarf === "none" ? null : data.pigments[look.scarf]?.color ?? "#d8b48b";
  const background = completedBackground(backgroundId);
  const carry = data.tools[state.equipped].carry ?? state.equipped;
  globalThis.drawStrideCharacter(canvas, look, scarfColour, carry, portrait, data.pigments[cloth]?.color, background,
    data.pigments[hairDye]?.color, data.pigments[trouserDye]?.color, lookPaint(look))
    .catch(() => announce("The character art could not be loaded.", { error: true }));
}

// Pixel art is even only at a whole number of device pixels per art pixel, so the figure's canvas snaps down to one.
// `across` is how many art pixels of the width must stay in view: the card beside the pages is narrow and tall, so its figure
// is sized by the height and only the empty sides of the frame go past the card.
function fitFigure(canvas, across = 160) {
  canvas.style.width = canvas.style.height = "";
  // Layout size, not the size on screen: a large window scales the whole panel, and a figure measured after that scale outgrew its card.
  const fill = Math.min(canvas.clientWidth / across, canvas.clientHeight / 220);                    // the figure is 160 × 220 art pixels
  const scaled = Math.abs(canvas.getBoundingClientRect().width / canvas.clientWidth - 1) > 0.01;
  // Whole screen pixels per art pixel keep the art crisp. Under a scaled panel no size does that, so the figure takes the room it has.
  const perPixel = scaled ? fill : Math.floor(fill * devicePixelRatio) / devicePixelRatio;
  if (perPixel * devicePixelRatio < 1) return;
  canvas.style.width = 160 * perPixel + "px";
  canvas.style.height = 220 * perPixel + "px";
}
for (const id of ["outfit-preview", "side-avatar", "shop-preview"]) {
  new ResizeObserver(() => requestAnimationFrame(() => fitFigure(byId(id), id === "side-avatar" ? 128 : 160))).observe(byId(id).parentElement);
}

// The portrait in the bar has one canvas pixel for each screen pixel.
new ResizeObserver(() => {
  const avatar = byId("profile-avatar"), size = Math.round(avatar.getBoundingClientRect().width * devicePixelRatio);
  if (!size || avatar.width === size) return;
  avatar.width = avatar.height = size;
  drawLook(avatar, state.character ?? starterLook, null, true);
}).observe(byId("profile-avatar").parentElement);

function previewOutfit() {
  const look = readOutfit();
  drawLook(byId("outfit-preview"), look, draftBackground);
  write("wardrobe-tool", data.tools[state.equipped].name);
  const unlocks = rules.newOutfitDyes(state, look);
  write("dye-cost", unlocks.length ? unlocks.map(id =>
    t`Unlock for 1 × ${data.pigments[id].name}. In stock: ${amount(state.pigments, id)}.`).join(" ") : "These colours are free to wear.");
  // The chosen colour by name: a swatch alone says it only on hover.
  const chosen = wardrobeColours.querySelector('[aria-pressed="true"]');
  if (chosen && !wardrobeColours.hidden) byId("dye-cost").prepend(element("strong", "", chosen.getAttribute("aria-label")), " · ");
  byId("paint-piece").hidden = !paintKey(pieceCategory.value, look);
  updateSave();
}

// The one place that decides whether the look can be saved; the reason shows beside the button.
function updateSave() {
  const look = readOutfit();
  const locked = Object.keys(rules.unlocks).some(zone => rules.pieceLock(state, data, zone, byId("look-" + zone)?.value));   // a look with a locked piece is a preview
  const short = rules.newOutfitDyes(state, look).some(id => !amount(state.pigments, id));
  const reason = !look.name ? "Give your miner a name to save." : locked ? "You are trying on a piece you do not own yet." : short ? "A colour needs a pigment you do not have." : "";
  byId("save-outfit").disabled = Boolean(reason);
  write("save-reason", reason);
}

function renderProfile() {
  const rank = rules.rank(state);
  drawLook(byId("profile-avatar"), state.character ?? starterLook, null, true);
  byId("profile-name").textContent = state.character?.name ?? t("New miner");
  write("profile-level", String(rank.level));
  renderExperience(rank, "profile-meter", "profile-xp");
  drawLook(byId("panorama-portrait"), state.character ?? starterLook, state.background);
  byId("panorama-player-name").textContent = byId("profile-name").textContent;
  byId("panorama-player-level").textContent = t`Level ${rank.level}`;
  const wins = state.contests.wins;
  byId("panorama-player-wins").hidden = !wins;
  byId("panorama-player-wins").textContent = t`Contests won: ${wins}`;
  renderExperience(rank, "panorama-player-meter", "panorama-player-xp");
  // The side card repeats the essentials beside every page.
  byId("side-name").textContent = byId("profile-name").textContent;
  byId("side-level").textContent = t`Level ${rank.level}`;
  byId("side-coins").textContent = t`${state.coins} coins`;
  byId("side-pick").textContent = t(data.tools[state.equipped].name) + tipSuffix();
  const nextPick = Object.entries(data.tools).find(([id, tool]) => !state.owned.includes(id) && (!tool.requires || state.owned.includes(tool.requires)));
  byId("side-next").textContent = nextPick ? t`${nextPick[1].cost} coins` : "—";
  // The purse beside Mine: at one third and as a bar the top of the game is behind the stream.
  write("rail-coins", t`${state.coins} coins`);
  write("rail-next", nextPick ? t`Next pickaxe ${nextPick[1].cost}` : "");
  byId("side-species").textContent = Object.keys(state.records).length + " / " + catalogue.length;
  drawLook(byId("side-avatar"), state.character ?? starterLook, state.background);
  // The best grade among the painted pieces the miner wears.
  const worn = ["jacket", "trousers", "hat", "scarf"].map(slot => state.designs?.[paintKey(slot, state.character ?? starterLook) ?? ""]?.grade).filter(Boolean);
  const best = worn.sort((a, b) => rarityOrder.indexOf(b) - rarityOrder.indexOf(a))[0];
  byId("side-outfit-row").hidden = !best;
  byId("side-outfit").textContent = best ? t(best) : "";
}

function renderCharacter() {
  renderProfile();
  if (gameGrid.dataset.view === "edit-character") {
    renderBackgroundPicker();
    previewOutfit();
  }
}

byId("look-options").addEventListener("input", event => {
  const slot = event.target.id.slice("look-".length);
  if (Object.hasOwn(garmentDyeFields, slot)) selectGarmentDye(slot);
  if (imageSlots.includes(slot)) {
    pieceCategory.value = slot;
    showPieceGallery();
  }
});
byId("character-background").addEventListener("change", event => {
  draftBackground = event.target.value;
  byId("wardrobe-feedback").hidden = true;
  updateBackgroundLink();
  previewOutfit();
});
byId("equip-mural").addEventListener("click", async () => {
  const id = rules.muralBoard(state, data, muralScope).mural.id;
  await run({ type: "background", background: id });
  if (state.background === id) location.hash = "home";
});
byId("next-personal-mural").addEventListener("click", () => run({ type: "new-personal-mural" }));
byId("background-mural-link").addEventListener("click", event => {
  const archive = state.personalHistory[draftBackground] ?? StrideCommunity.allBoards(state, data).find(entry => entry.mural.id === draftBackground && StrideCommunity.complete(entry));
  if (!archive) return;
  event.preventDefault();
  write("archived-mural-name", archive.mural.name);
  const sheet = byId("archived-mural");
  drawPlayableMural(sheet.querySelector("canvas").getContext("2d"), archive.mural, data.pigments, archive.filledPixels);
  sheet.showModal();
});
wardrobe.addEventListener("input", () => {
  byId("wardrobe-feedback").hidden = true;
  previewOutfit();
});
async function saveOutfit() {
  if (!wardrobe.reportValidity() || byId("save-outfit").disabled) return;
  const saved = await run({ type: "wardrobe", look: readOutfit(), background: draftBackground });
  if (gameGrid.dataset.view !== "edit-character") return;
  if (saved) {
    discardDraft = true;
    location.hash = "home";
  } else {
    write("wardrobe-feedback", byId("feedback").textContent);
    byId("wardrobe-feedback").hidden = false;
  }
}
byId("save-outfit").addEventListener("click", saveOutfit);
byId("cancel-outfit").addEventListener("click", () => { discardDraft = true; });
wardrobe.addEventListener("submit", (event) => {
  event.preventDefault();
  saveOutfit();
});
byId("character-name").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  saveOutfit();
});

function ask(action, title, copy, confirm) {
  pendingAction = action;
  write("action-title", title);
  write("action-copy", copy);
  write("action-confirm", confirm);
  dialog.showModal();
}

function onChoice(id, attribute, handler) {
  byId(id).addEventListener("click", (event) => {
    const target = event.target.closest(`[data-${attribute}]`);
    if (target && !target.disabled) handler(target.getAttribute(`data-${attribute}`), target);
  });
}

byId("mine-button").addEventListener("click", () => run({ type: state.mining ? "collect" : "mine" }));
// Names that can be cut with an ellipsis keep their full text as a tooltip.
for (const id of ["find-name", "find-output-name", "overlook-objective-name"]) {
  const node = byId(id);
  const label = () => { if (node.title !== node.textContent) node.title = node.textContent; };
  new MutationObserver(label).observe(node, { childList: true, characterData: true, subtree: true });
  label();
}
// The single-key shortcut can be switched off (WCAG 2.1.4); the choice stays in this browser.
let shortcutOn = true;
try { shortcutOn = localStorage.getItem("stridekeep.shortcut-m") !== "off"; } catch { /* storage is off: the shortcut stays on */ }
function showShortcut() {
  byId("shortcut-toggle").setAttribute("aria-pressed", String(shortcutOn));
  byId("shortcut-toggle").textContent = t(shortcutOn ? "M key mines: on" : "M key mines: off");
  if (shortcutOn && window === window.top) byId("mine-button").setAttribute("aria-keyshortcuts", "M"); else byId("mine-button").removeAttribute("aria-keyshortcuts");
}
byId("shortcut-toggle").addEventListener("click", () => {
  shortcutOn = !shortcutOn;
  try { localStorage.setItem("stridekeep.shortcut-m", shortcutOn ? "on" : "off"); } catch { /* lasts for this visit only */ }
  showShortcut();
});
showShortcut();
document.addEventListener("keydown", event => {
  // In the editor Esc goes back; the look being tried is kept for the next visit.
  if (event.key === "Escape" && gameGrid.dataset.view === "edit-character" && !document.querySelector("dialog[open], #panorama-menu[open]")) {
    location.hash = "home";
    return;
  }
  // Esc steps the drawer down one height when nothing smaller (a menu, a dialog) is open.
  if (event.key === "Escape" && !document.querySelector("dialog[open], #panorama-menu[open]") && StridePanorama.height === "full"
    && byId("panorama-drawer").contains(document.activeElement)) {
    StridePanorama.setHeight("third");
    byId("panorama-grip").focus();
    return;
  }
  if (window !== window.top || !shortcutOn) return;      // embedded (a Twitch panel): single-key shortcuts are not allowed there
  if (event.key?.toLowerCase() !== "m" || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.target.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]")) return;
  byId("mine-button").click();
});

function inspectSpecimen(id) {
  selected = id;
  inspectedPigment = null;
  renderFind();
  renderCollection();
  focusInspector();
}

function focusInspector() {
  StridePanorama.refresh();
  StridePanorama.reveal(byId("panorama-full"), byId("find"));
  byId("find-context").focus({ preventScroll: true });
}

byId("move-button").addEventListener("click", () => selected !== null && run({ type: "toggle-protection", id: selected }));
for (const bag of ["specimens", "special-specimens"]) byId(bag).addEventListener("click", event => {
  const star = event.target.closest("[data-star]");
  if (!star) return;
  event.stopImmediatePropagation();                              // the star is not a selection
  run({ type: "toggle-protection", id: Number(star.dataset.star) });
});
// Chosen from the grid: focus stays on the slot so the arrow keys keep moving; on narrow screens the details sit below, so focus goes there.
for (const bag of ["specimens", "special-specimens"]) onChoice(bag, "specimen", id => {
  inspectSpecimen(Number(id));
  if (!matchMedia("(max-width: 760px)").matches) byId(bag).querySelector(`[data-specimen="${id}"]`)?.focus({ preventScroll: true });
});
function askSale(everything) {
  const rare = item => rarityOrder.indexOf(data.minerals[item.mineral].rarity) >= rarityOrder.indexOf("Rare");
  const selling = state.items.filter(item => !item.protected && !item.polished && (everything || !rare(item)));      // the same pieces the rule sells
  const coins = selling.reduce((total, item) => total + rules.salePrice(item, data), 0);
  const prizes = selling.filter(rare).length;
  ask({ type: "sell-all", everything }, t(everything ? "Sell the whole general bag?" : "Sell the common specimens?"),
    (everything ? t`${selling.length} specimens for ${coins} coins, ${prizes} of them Rare or better.` : t`${selling.length} Common and Uncommon specimens for ${coins} coins. Rare and better pieces stay.`)
      + " " + t("The special pouch is not touched."), t(everything ? "Sell all" : "Sell common"));
}
byId("sell-common-button").addEventListener("click", () => askSale(false));
byId("sell-all-button").addEventListener("click", () => askSale(true));
const bagSortControl = byId("bag-sort");
bagSortControl.replaceChildren(...[["recent", "Newest first"], ["rarity", "Rarity"], ["purity", "Purity"], ["value", "Value"]].map(([value, label]) => {
  const option = element("option", "", t(label)); option.value = value; return option;
}));
bagSortControl.value = bagSort;
bagSortControl.addEventListener("change", () => { bagSort = bagSortControl.value; try { localStorage.setItem("stridekeep.bag-sort", bagSort); } catch {} renderCollection(); });
onChoice("pigment-stock", "stock-pigment", id => {
  lastCrush = null;
  inspectedPigment = id;
  renderFind();
  renderCollection();
  focusInspector();
});
// On narrow screens the card sits under its list: bring its button into view after a choice.
function revealFocusCard(id) {
  if (matchMedia("(max-width: 760px)").matches) (byId(id).querySelector("button") ?? byId(id)).scrollIntoView({ block: "nearest" });
}
// One Tab stop per group; the arrow keys move inside it by position, so wrapped rows and sub-groups both work.
function rove(group) {
  const items = () => [...group.querySelectorAll("button")].filter(button => button.offsetParent);
  const settle = () => {
    const all = items();
    const home = all.find(button => button === document.activeElement) ?? all.find(button => button.matches('[aria-pressed="true"], [aria-selected="true"]')) ?? all[0];
    for (const button of all) button.tabIndex = button === home ? 0 : -1;
  };
  new MutationObserver(settle).observe(group, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed", "aria-selected", "hidden"] });
  group.addEventListener("focusin", settle);
  settle();
  group.addEventListener("keydown", event => {
    const all = items(), index = all.indexOf(event.target.closest("button"));
    if (index < 0) return;
    const box = all[index].getBoundingClientRect();
    const row = direction => all.map(button => [button, button.getBoundingClientRect()])
      .filter(([, other]) => direction * (other.top - box.top) > box.height / 2)
      .sort(([, a], [, b]) => direction * (a.top - b.top) || Math.abs(a.left - box.left) - Math.abs(b.left - box.left))[0]?.[0];
    const next = { ArrowRight: all[index + 1], ArrowLeft: all[index - 1], ArrowDown: row(1), ArrowUp: row(-1), Home: all[0], End: all.at(-1) };
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    next[event.key]?.focus();
  });
}
for (const id of ["wardrobe-tabs", "piece-gallery", "wardrobe-colours", "pigments", "shop-tabs", "shop-list"]) rove(byId(id));
// A vertical wheel moves the one-row strips sideways.
for (const id of ["piece-gallery", "wardrobe-colours", "shop-list", "tool-list"]) byId(id).addEventListener("wheel", event => {
  const strip = event.currentTarget, card = event.target.closest(".work-row");
  if (card && card.scrollHeight > card.clientHeight + 1) return;   // a card that scrolls keeps the wheel
  if (strip.scrollWidth <= strip.clientWidth || getComputedStyle(strip).overflowY !== "hidden" && strip.scrollHeight > strip.clientHeight + 1 || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  strip.scrollLeft += event.deltaY;
  event.preventDefault();
}, { passive: false });

function navigateSlots(event) {
  const cells = [...event.currentTarget.querySelectorAll("button")];
  const current = cells.indexOf(event.target);
  if (current < 0) return;
  const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
  const positions = {
    ArrowLeft: current - 1, ArrowRight: current + 1, ArrowUp: current - columns,
    ArrowDown: current + columns, Home: 0, End: cells.length - 1,
  };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  const next = cells[Math.min(cells.length - 1, Math.max(0, positions[event.key]))];
  next.focus({ preventScroll: true });
  StridePanorama.reveal(event.currentTarget, next);
}
byId("specimens").addEventListener("keydown", navigateSlots);
byId("special-specimens").addEventListener("keydown", navigateSlots);
byId("pigment-stock").addEventListener("keydown", navigateSlots);
byId("show-latest-find").addEventListener("click", () => inspectSpecimen(state.latest));
for (const tab of inventoryTabs) tab.addEventListener("click", () => setInventoryTab(tab.dataset.inventoryTab, true));
byId("inventory-tabs").addEventListener("keydown", event => {
  const current = inventoryTabs.indexOf(event.target);
  if (current < 0) return;
  let index;
  if (event.key === "Home") index = 0;
  else if (event.key === "End") index = inventoryTabs.length - 1;
  else if (event.key === "ArrowLeft") index = (current - 1 + inventoryTabs.length) % inventoryTabs.length;
  else if (event.key === "ArrowRight") index = (current + 1) % inventoryTabs.length;
  else return;
  event.preventDefault();
  const tab = inventoryTabs[index];
  setInventoryTab(tab.dataset.inventoryTab, true);
  tab.focus();
});
onChoice("pigments", "pigment", (id) => {
  selectedPigment = id;
  selectedPixel = rules.nextMuralPixel(state, data, id, muralScope);
  renderMural();
  StridePanorama.refresh();
  byId("pigments").querySelector("[aria-pressed=true]").focus({ preventScroll: true });
});
for (const id of ["recipe-list", "mission-list"]) {
  byId(id).addEventListener("keydown", event => {
    const current = event.target.closest("[data-inspect-recipe],[data-track-mission]");
    if (!current) return;
    const region = current.closest(".activity-mission-list,.activity-completed,#recipe-list");
    if (!region) return;
    const rows = [...region.querySelectorAll("button")];
    const index = rows.indexOf(current);
    const destinations = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 };
    if (!(event.key in destinations)) return;
    event.preventDefault();
    const next = rows[Math.min(rows.length - 1, Math.max(0, destinations[event.key]))];
    next.click();
    const focused = byId(id).querySelector('[aria-pressed="true"]');
    if (focused) StridePanorama.reveal(focused.closest(".activity-mission-list,.activity-completed,#recipe-list"), focused);
  });
}
onChoice("recipe-list", "inspect-recipe", id => {
  StridePanoramaQuick.selectRecipe(id);
  renderRecipes();
  byId("recipe-list").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
  revealFocusCard("panorama-recipe-focus");
});
onChoice("panorama-recipe-focus", "recipe", async recipe => {
  const restore = byId("panorama-recipe-focus").contains(document.activeElement);
  await run({ type: "mix", recipe });
  if (restore) {
    const target = byId("panorama-recipe-focus").querySelector("button:enabled") ?? byId("recipe-list").querySelector('[aria-pressed="true"]');
    target?.focus({ preventScroll:true });
  }
});
onChoice("mission-list", "track-mission", id => {
  reviewedMission = state.claimed.includes(id) ? id : null;
  if (!reviewedMission) StridePanoramaQuick.trackMission(id);
  renderMissions();
  byId("mission-list").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
  revealFocusCard("panorama-mission-focus");
});
onChoice("panorama-mission-focus", "mission", async mission => {
  const restore = byId("panorama-mission-focus").contains(document.activeElement);
  await run({ type: "claim", mission });
  if (restore) byId("mission-list").querySelector('button[tabindex="0"],summary')?.focus({ preventScroll:true });
});
byId("overlook-objective").addEventListener("click", event => {
  if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    StridePanorama.setHeight("full");
  }
});
for (const id of ["journal-query", "journal-discovered"]) {
  byId(id).addEventListener("input", () => {
    renderJournal();
    byId("journal-list").scrollTop = 0;
  });
}
for (const id of ["recipe-query", "recipe-ready"]) byId(id).addEventListener("input", () => {
  byId("recipe-list").scrollTop = 0;
  renderRecipes();
});
for (const id of ["palette-query", "palette-source"]) byId(id).addEventListener("input", () => {
  byId("palette-list").scrollTop = 0;
  listPages.palette = 0;
  renderPalette();
});
byId("palette-book").addEventListener("toggle", renderPalette);
onChoice("pigment-actions", "recipe", (recipe) => run({ type: "mix", recipe }));
onChoice("pigment-actions", "dye", (pigment) => {
  previewDye = pigment;
  location.hash = "edit-character";
});
onChoice("tool-list", "tool", (tool) => run({ type: state.owned.includes(tool) ? "equip" : "buy", tool }));
onChoice("mission-list", "mission", (mission) => run({ type: "claim", mission }));
onChoice("pigment-actions", "place", (pigment, target) => run({ type: "paint", pigment, scope: target.dataset.scope }));
byId("find-pigment").addEventListener("click", () => StridePanoramaQuick.ingredientSource(selectedPigment));
byId("paint-button").addEventListener("click", () => {
  const cell = selectedPixel ?? rules.nextMuralPixel(state, data, selectedPigment, muralScope);
  if (cell !== null) run({ type: "paint", pigment: muralTargets[cell], pixel: cell, scope: muralScope, boardId: rules.muralBoard(state, data, muralScope).mural.id });
});
byId("wash-brush").addEventListener("click", () => {
  const board = rules.muralBoard(state, data, muralScope);
  const pigment = muralTargets[selectedPixel];
  const units = rules.brushStroke(board, pigment, selectedPixel).length;
  if (units < 2) return;
  ask({ type: "wash-brush", pigment, pixel: selectedPixel, scope: muralScope, boardId: board.mural.id, units },
    "Wide brush", t`Paint ${units} consecutive pixels to the right using ${units} × ${data.pigments[pigment].name}?`, "Apply pigment");
});
function requestSpecimenAction(type, item) {
  if (!item) return;
  const { fee, output, price, canPolish, canCrush, canSell, canFinish } = specimenOffers(item);
  const mineral = data.minerals[item.mineral];
  const command = { type, id: item.id };
  if (type === "polish" && canPolish) {
    const copy = output
      ? t`Polish ${mineral.name} for ${coinAmount(fee)}? You will no longer be able to crush it or sell it for coins.`
      : t`Polish ${mineral.name} for ${coinAmount(fee)}?`;
    ask(command, "Polish this specimen?", copy, "Polish");
  }
  if (type === "crush" && canCrush) {
    ask(command, "Crush this specimen?", t`${mineral.name} will be consumed to make ${output.amount} × ${output.name}.`,
      output.material ? "Crush for powder" : "Crush for pigment");
  }
  if (type === "sell" && canSell) {
    ask(command, "Sell this specimen?", t`${mineral.name} will leave your collection for ${price} coins.`, "Sell specimen");
  }
  if (type === "finish" && canFinish) {
    ask(command, "Apply high-gloss finish?", t`Finish ${mineral.name} using 1 unit of Diamond Powder.`, "Apply finish");
  }
}
for (const type of ["polish", "crush", "sell", "finish"]) {
  byId(type + "-button").addEventListener("click", () => requestSpecimenAction(type, current()));
}
byId("specimens").parentElement.addEventListener("keydown", event => {          // the star by keyboard: S on the focused specimen
  const slot = event.target.closest?.("[data-specimen]");
  if (slot && event.key.toLowerCase() === "s") run({ type: "toggle-protection", id: Number(slot.dataset.specimen) });
});
// The save as a file: a backup the player keeps, and the way back from a lost or broken save.
byId("export-save").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: "application/json" }));
  link.download = "stridekeep-save.json";
  link.click();
  URL.revokeObjectURL(link.href);
});
byId("import-save").addEventListener("click", () => byId("import-file").click());
byId("import-file").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  const none = {};
  const restored = rules.restore(await file.text(), data, none);
  if (restored === none) return announce("This file is not a Stridekeep save.", { error: true });
  await withSaveLock(() => {
    try { localStorage.setItem(storageKey + ".before-import", JSON.stringify(readSave(state))); } catch {}
    state = restored;
    latestMilestone = null;
    selected = null;
    save();
    render();
    announce("Save imported.");
  });
});
byId("reset-button").addEventListener("click", () => ask(
  { type: "reset" }, "Reset the local playtest?", "This clears your character, wardrobe, collection, journal, equipment, contracts, expedition, diary and mural progress.", "Reset progress"
));
byId("action-cancel").addEventListener("click", () => {
  pendingAction = null;
  dialog.close();
});
byId("action-confirm").addEventListener("click", () => {
  if (!pendingAction) return;
  const action = pendingAction;
  pendingAction = null;
  dialog.close();
  run(action);
  // The sale can remove or disable the button that asked: focus lands on the bag instead of nowhere.
  if (action.type === "sell-all") requestAnimationFrame(() => {
    const held = document.activeElement;
    if (held && held !== document.body && held.isConnected && !held.disabled) return;
    (bagSortControl.offsetParent ? bagSortControl : document.querySelector("#panorama-quick .panq-slot") ?? byId("mine-button")).focus();
  });
});
dialog.addEventListener("cancel", () => { pendingAction = null; });
window.addEventListener("storage", (event) => {
  if (event.key === storageKey) {
    state = readSave(state);
    latestMilestone = null;
    render();
  }
});

document.documentElement.lang = language;
document.title = pageTitle;
for (const node of document.querySelectorAll("[data-text]")) node.textContent = t(node.textContent);
for (const node of document.querySelectorAll("[aria-label]")) node.setAttribute("aria-label", t(node.getAttribute("aria-label")));
if (language === "pt-PT") {
  const switchLink = byId("language-switch");
  switchLink.setAttribute("href", "?lang=en");
  switchLink.lang = switchLink.hreflang = "en";
  switchLink.textContent = "English";
  for (const guide of document.querySelectorAll("[data-guide]")) {
    guide.setAttribute("href", `play-guide.pt-PT.html${guide.hash}`);
  }
}
window.addEventListener("stride-home-ready", () => {
  renderFind();
  StridePanorama.refresh();
});
window.addEventListener("hashchange", showGameView);
window.addEventListener("popstate", () => {
  const urlWatch = new URLSearchParams(location.search).get("mode") === "watch" || location.hash === "#watch";
  if ((gameGrid.dataset.homeMode === "watch") !== urlWatch) showGameView();
});
window.addEventListener("pageshow", () => {
  const hash = location.hash;
  if (!hash) return;
  requestAnimationFrame(() => {
    if (location.hash === hash) window.scrollTo(0, 0);
  });
}, { once: true });
showGameView();
render();
setInterval(() => {
  tickMining();
  markNews();
}, 250);
StrideDiary.start();
StrideExpedition.start();
StrideContest.start();
