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
  const portuguese = (new URLSearchParams(location.search).get("lang") ?? navigator.language).toLowerCase().startsWith("pt");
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

  function showEvent(event) {
    if (!event || typeof event.title !== "string") return;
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
