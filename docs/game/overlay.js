"use strict";

// The streamer's overlay: it listens to the game's stream feed and draws it over the video.
// It sends nothing to Twitch. Everything it receives is treated as untrusted text: written with
// textContent, colours and picture paths checked before use.
(() => {
  const byId = id => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = String(text).slice(0, 80);
    return node;
  };
  const colour = value => /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
  const picture = value => typeof value === "string" && /^[\w./-]{1,200}\.(png|webp)$/.test(value) && !value.includes("..") && !value.startsWith("/");
  const portuguese = StrideLocale.language === "pt-PT";
  let seen = false;

  function showSnapshot(snapshot) {
    const mural = snapshot?.mural, size = Number(mural?.size);
    if (!mural || !Number.isInteger(size) || size < 1 || size > 64 || !Array.isArray(mural.target) || !Array.isArray(mural.colours)) return;
    seen = true;
    byId("overlay-hint").hidden = true;
    byId("overlay-mural").hidden = false;
    byId("overlay-mural-name").textContent = String(mural.name ?? "").slice(0, 60);
    byId("overlay-mural-status").textContent = String(mural.status ?? "").slice(0, 60);
    const percent = Math.max(0, Math.min(100, Number(mural.percent) || 0));
    byId("overlay-mural-percent").textContent = percent + "%";
    byId("overlay-mural-bar").style.width = percent + "%";
    // Whole pixels per cell: the canvas takes a multiple of the grid, CSS shows it at a fixed 192 px.
    const canvas = byId("overlay-canvas"), cell = Math.max(1, Math.floor(192 / size)), context = canvas.getContext("2d");
    canvas.width = canvas.height = size * cell;
    const filled = new Set(Array.isArray(mural.filled) ? mural.filled : []);
    mural.target.slice(0, size * size).forEach((index, at) => {
      if (!(index >= 0)) return;
      // A cell still to paint shows a faint trace of its colour, so the picture is readable from the first stroke.
      context.globalAlpha = filled.has(at) ? 1 : .16;
      context.fillStyle = colour(mural.colours[index]);
      context.fillRect((at % size) * cell, Math.floor(at / size) * cell, cell, cell);
    });
    byId("overlay-missing").replaceChildren(...(Array.isArray(mural.missing) ? mural.missing : []).slice(0, 4).map(entry => {
      const row = make("li"), dot = make("i");
      dot.style.background = colour(entry?.color);
      row.append(dot, make("span", "", entry?.name), make("b", "", Number(entry?.left) || 0));
      return row;
    }));
  }

  // A find worth stopping for is a card in the middle of the picture, one at a time; the rest are the small notes on the right.
  const rarities = ["Common", "Uncommon", "Rare", "Very Rare", "Exceptional", "Legendary", "Mythic", "Artifact"];
  const waiting = [];
  let showing = false;
  function nextFind() {
    const event = waiting.shift();
    showing = Boolean(event);
    if (!event) return;
    const rarity = rarities.includes(event.rarity) ? event.rarity : "Common", pure = ["high", "perfect"].includes(event.find.pure) ? event.find.pure : "";
    const card = make("article", "find-card"), stage = make("div", "find-art"), stats = make("dl");
    card.dataset.rarity = rarity;
    card.dataset.tier = String(Math.max(rarities.indexOf(rarity) >= 5 ? 3 : rarities.indexOf(rarity) >= 4 ? 2 : 1, pure === "perfect" ? 3 : pure ? 2 : 1));
    if (pure) card.dataset.pure = pure;
    if (picture(event.art)) {
      const image = make("img");
      image.src = event.art; image.alt = "";
      stage.append(image);
    }
    for (const [label, value] of [[portuguese ? "Pureza" : "Purity", event.find.purity], [portuguese ? "Peso" : "Weight", event.find.weight]]) {
      const cell = make("div");
      cell.append(make("dt", "", label), make("dd", "", String(value ?? "").slice(0, 12)));
      stats.append(cell);
    }
    card.append(make("header", "", event.tag), stage, make("strong", "", event.title));
    if (pure) card.append(make("em", "", pure === "perfect" ? (portuguese ? "Pureza perfeita" : "Perfect purity") : (portuguese ? "Pureza excecional" : "Exceptional purity")));
    card.append(stats, make("footer", "", (portuguese ? "Encontrado por " : "Found by ") + String(event.player ?? "").slice(0, 25)));
    byId("overlay-find").replaceChildren(card);
    setTimeout(() => card.setAttribute("data-leaving", ""), 6500);
    setTimeout(() => { card.remove(); nextFind(); }, 7100);
  }

  const shown = new Set();
  function showEvent(event) {
    if (!event || typeof event.title !== "string") return;
    if (typeof event.id === "string") {
      if (shown.has(event.id)) return;
      shown.add(event.id);
    }
    if (event.find && typeof event.find === "object") {
      if (waiting.length < 5) waiting.push(event);                    // a burst does not hold the screen for a minute
      if (!showing) nextFind();
      return;
    }
    const card = make("div", "overlay-card"), copy = make("div");
    if (typeof event.rarity === "string") card.dataset.rarity = event.rarity.slice(0, 20);
    if (picture(event.art)) {
      const image = make("img");
      image.src = event.art; image.alt = "";
      card.append(image);
    }
    copy.append(make("small", "", event.player), make("strong", "", event.title));
    if (event.tag) copy.append(make("em", "", event.tag));
    card.append(copy);
    const stack = byId("overlay-events");
    stack.append(card);
    while (stack.childElementCount > 3) stack.firstElementChild.remove();
    setTimeout(() => card.setAttribute("data-leaving", ""), 8000);
    setTimeout(() => card.remove(), 8700);
  }

  // Carrier 1, the local server's relay: the one an OBS browser source uses, since it shares no storage with the game.
  let after = null, relayed = false;
  async function poll() {
    try {
      const response = await fetch("api/overlay/feed?after=" + (after ?? 0), { cache: "no-store" });
      if (!response.ok) return;                      // a static host has no relay: the same-browser channel is all there is
      const feed = await response.json();
      relayed = true;
      if (feed.snapshot) showSnapshot(feed.snapshot);
      // The first answer only sets the starting point: events from before the overlay opened are not replayed.
      if (after !== null && feed.seq >= after) for (const event of feed.events ?? []) showEvent(event);
      after = Number(feed.seq) || 0;
    } catch { /* the server is restarting: try again */ }
    setTimeout(poll, 2000);
  }
  poll();

  // Carrier 2, the same browser: an overlay window beside the game, for a static host or a quick look.
  if ("BroadcastChannel" in globalThis) {
    const channel = new BroadcastChannel("stridekeep-overlay");
    channel.addEventListener("message", ({ data }) => {
      if (relayed || !data) return;
      if (data.snapshot) showSnapshot(data.snapshot);
      if (data.event) showEvent(data.event);
    });
    channel.postMessage({ hello: true });
  }

  // Carrier 3, the game's server: ?channel=<Twitch login> shows the finds of everyone playing beside that channel.
  const watched = (new URLSearchParams(location.search).get("channel") ?? "").toLowerCase();
  // The server sends the find itself, never words: the name, rarity and picture come from this page's own catalogue.
  function showFind(sent) {
    const mineral = Object.hasOwn(StrideData.minerals, sent?.mineral) ? StrideData.minerals[sent.mineral] : null;
    const purity = Number(sent?.purity), weight = Number(sent?.weight);
    if (!mineral || !(purity >= 0 && purity <= 10000) || !(weight > 0)) return;
    const figure = (value, digits) => value.toLocaleString(StrideLocale.language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    showEvent({ id: sent.id, player: sent.player, title: StrideLocale.t(mineral.name), tag: StrideLocale.t(mineral.rarity), rarity: mineral.rarity,
      art: `mineral-art/${sent.polished ? "polished/" : ""}${sent.mineral}.png`,
      find: { purity: figure(purity / 100, 2) + "%", weight: figure(weight / 10, 1) + " g", pure: purity >= 10000 ? "perfect" : purity >= 9900 ? "high" : "" } });
  }
  if (watched && globalThis.StrideCloud?.listen(watched, showFind)) seen = true;

  // The channel's Purity Contest: the five best while it is open, and the result for half a minute after.
  let contest = null, over = null;
  function showContest() {
    const left = contest ? contest.endsAt - Date.now() : -Infinity;
    byId("overlay-contest").hidden = left < -30000;
    if (left < -30000) return;
    byId("overlay-contest-name").textContent = left > 0 ? (portuguese ? "Concurso de Pureza" : "Purity Contest") : (portuguese ? "Resultado do concurso" : "Contest result");
    const seconds = Math.max(0, Math.ceil(left / 1000));
    byId("overlay-contest-clock").textContent = left > 0 ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") : "";
    if (left <= 0 && over !== contest.id) { over = contest.id; setTimeout(() => StrideCloud.contestRefresh(), 1500); }   // the last strikes may still be on their way
  }
  if (watched) globalThis.StrideCloud?.contest(watched, next => {
    contest = next;
    byId("overlay-contest-board").replaceChildren(...(contest?.board ?? []).slice(0, 5).map(entry => {
      const row = make("li"), mineral = Object.hasOwn(StrideData.minerals, entry.mineral) ? StrideData.minerals[entry.mineral] : null;
      if (mineral) { const image = make("img"); image.src = `mineral-art/${entry.mineral}.png`; image.alt = ""; row.append(image); }
      row.append(make("span", "", entry.player), make("b", "", (Number(entry.purity) / 100).toLocaleString(StrideLocale.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%"));
      return row;
    }));
    showContest();
  });
  setInterval(showContest, 500);

  // Outside OBS, say what this page is instead of showing an empty tab.
  setTimeout(() => {
    if (seen || globalThis.obsstudio) return;
    const hint = byId("overlay-hint");
    hint.textContent = portuguese
      ? "Overlay do Stridekeep. Adiciona este endereço no OBS como Fonte de browser e abre o jogo: o mural e os achados raros aparecem aqui. Nada é escrito no chat."
      : "Stridekeep overlay. Add this address in OBS as a Browser source and open the game: the mural and the rare finds show here. Nothing is written to chat.";
    hint.hidden = false;
  }, 1500);
})();
