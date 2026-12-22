"use strict";

// The expedition screens: choose a destination, prepare the crew, follow the trip, open the cart.
// Classic script: `state`, `data`, `rules`, `run`, `element`, `button` and `t` come from play.js.
globalThis.StrideExpedition = (() => {
  const text = StrideCommunity.text;
  const quick = new URLSearchParams(location.search).has("test") && ["localhost", "127.0.0.1"].includes(location.hostname);   // short trips, no daily limit
  const root = () => byId("expedition-view");
  let drawn = "", opened = null, timer = null;

  const clock = ms => {
    const seconds = Math.ceil(ms / 1000), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60;
    return hours ? hours + " h " + String(minutes).padStart(2, "0") : minutes + ":" + String(seconds % 60).padStart(2, "0");
  };
  const chance = value => percentages.format(Math.round(value * 1000) / 10) + "%";
  const picture = (src, className = "", alt = "") => Object.assign(element("img", className), { src, alt });
  const box = (className, ...children) => { const node = element("div", className); node.append(...children.filter(Boolean)); return node; };
  const act = (label, action, primary = false) => {
    const node = button(label);
    if (primary) node.className = "primary";
    node.dataset.trip = action.type + (action.route ?? action.role ?? action.place ?? "");
    node.addEventListener("click", () => run(action));
    return node;
  };

  function swatches(place, withNames = false) {
    const list = element("ul", "trip-colours");
    list.setAttribute("aria-label", text("Colours of this place", "Cores deste local"));
    const colours = rules.tripColours(state, data, place).sort((a, b) => b.needed - a.needed);
    for (const { pigment, needed } of colours) {
      const name = t(data.pigments[pigment].name), row = element("li");
      row.style.setProperty("--ink", data.pigments[pigment].color);
      row.title = needed ? name + " · " + text(needed + " missing in the channel mural", "faltam " + needed + " no mural do canal") : name;
      if (needed) row.dataset.needed = "";
      row.append(withNames && needed ? element("span", "", name + " · " + needed) : element("span", "trip-hidden", row.title));
      if (!withNames || needed) list.append(row);
    }
    return list;
  }

  function finds(place) {
    const list = element("ul", "trip-finds");
    list.setAttribute("aria-label", text("Specimens of this place", "Espécimes deste local"));
    const rank = id => rarityOrder.indexOf(data.minerals[id].rarity);
    for (const id of [...data.expedition.destinations[place].minerals].sort((a, b) => rank(b) - rank(a)).slice(0, 6)) {
      const mineral = data.minerals[id], known = Boolean(state.records[id]), row = element("li");
      row.className = "trip-find";
      row.dataset.rarity = mineral.rarity;
      if (!known) row.dataset.unknown = "";
      row.title = (known ? t(mineral.name) : t("Undiscovered")) + " · " + t(mineral.rarity);
      row.append(picture(sprite({ mineral: id }), "", row.title));
      list.append(row);
    }
    return list;
  }

  function conditionChip(id) {
    const condition = data.expedition.conditions[id], chip = element("span", "trip-condition", condition.name);
    chip.dataset.condition = id;
    chip.title = t(condition.text);
    return chip;
  }

  function riskLabel(hazard) {
    const node = element("span", "trip-risk", hazard ? text(chance(hazard) + " risk", chance(hazard) + " de risco") : text("Safe ground", "Terreno seguro"));
    if (hazard) node.dataset.risk = "";
    return node;
  }

  function banner(trip, heading, ...extra) {
    const place = data.expedition.destinations[trip.place], node = box("trip-banner", picture(place.art), box("trip-banner-text",
      element("small", "", heading), element("h3", "", place.name), element("p", "", place.text)), conditionChip(trip.condition), ...extra);
    return node;
  }

  function destinations(status) {
    const found = state.stats.mined >= data.expedition.minFinds, resting = status.next && !quick;
    const head = box("trip-head", element("h3", "", text("Where does the crew go?", "Para onde vai a equipa?")), element("p", "",
      !found ? t("Collect your first mining find to join the crew.")
        : text("Fifteen minutes, one trip a day. Bring back one specimen and colours for the channel mural.", "Quinze minutos, uma viagem por dia. Trazes um espécime e cores para o mural do canal.")));
    if (resting) { const wait = element("p", "trip-wait"); wait.dataset.until = status.next; head.append(wait); }
    const cards = element("div", "trip-cards"), tier = data.tools[state.equipped].tier;
    for (const [id, place] of Object.entries(data.expedition.destinations)) {
      const tool = data.tools[place.tool], locked = tier < tool.tier;
      const now = rules.tripCondition(data, id, Date.now());
      const card = element("article", "trip-card");
      card.dataset.place = id;
      if (locked) card.dataset.locked = "";
      const go = act(text("Prepare crew", "Preparar equipa"), { type: "expedition-join", place: id, quick }, !locked);
      go.setAttribute("aria-label", text("Prepare crew", "Preparar equipa") + " · " + t(place.name));
      go.disabled = locked || !found || Boolean(resting);
      card.append(picture(place.art, "trip-art"), conditionChip(now.id), box("trip-card-body",
        element("h4", "", place.name), finds(id), swatches(id),
        riskLabel(rules.tripOffer(data, { place: id, role: "scout", condition: now.id }, "safe").hazard),
        locked ? box("trip-lock", picture(tool.art), element("span", "", t`Requires ${t(tool.name)}`)) : go));
      cards.append(card);
    }
    return [head, cards];
  }

  function crewList(trip, roles) {
    const list = element("ul", "trip-crew");
    list.setAttribute("aria-label", t("Expedition crew"));
    const row = (name, role, lead) => {
      const node = element("li"), badge = element("span", "trip-ready");
      badge.dataset.lead = lead;
      node.append(element("strong", "", name), element("small", "", role ? data.expedition.roles[role].name : ""), badge);
      return node;
    };
    const spare = roles.filter(id => id !== trip.role);
    list.append(row(state.character?.name || t("You"), trip.role, ""), ...data.expedition.crew.map((mate, index) => row(mate.name, spare[index], mate.leadSeconds)));
    return list;
  }

  function offerLine(trip, route) {
    const offer = rules.tripOffer(data, trip, route);
    return box("trip-offer", element("strong", "", text(offer.cargo + " units of colour", offer.cargo + " unidades de cor")), riskLabel(offer.hazard));
  }

  function lobby(trip) {
    const roles = Object.keys(data.expedition.roles);
    const choices = box("trip-roles", ...roles.map(id => {
      const role = data.expedition.roles[id], node = act("", { type: "expedition-role", role: id });
      node.replaceChildren(element("strong", "", role.name), element("small", "", role.text));
      node.setAttribute("aria-pressed", String(trip.role === id));
      return node;
    }));
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", text("Your role", "A tua função"));
    const depart = act(text("Set off", "Partir"), { type: "expedition-depart" }, true);
    depart.id = "trip-depart";
    return [banner(trip, text("Crew at the entrance", "Equipa à entrada")), box("trip-columns",
      box("trip-panel", element("h4", "", text("Your role", "A tua função")), choices),
      box("trip-panel", element("h4", "", t("Expedition crew")), crewList(trip, roles),
        element("p", "trip-note", text("Mara and Ivo are simulated. Only your role gives a bonus.", "A Mara e o Ivo são simulados. Só a tua função dá bónus."))),
      box("trip-panel", element("h4", "", text("What you can bring", "O que podes trazer")),
        ...Object.keys(data.expedition.routes).map(id => box("trip-way", element("span", "", data.expedition.routes[id].name), offerLine(trip, id))),
        swatches(trip.place, true),
        box("trip-actions", depart, act("Leave crew", { type: "expedition-leave" }))))];
  }

  function story(trip, status) {
    const lines = [text("The crew leaves the entrance and lights the lamps.", "A equipa sai da entrada e acende as lanternas.")];
    if (status.route === "deep") lines.push(text("You take the deep seam.", "Seguem pelo veio fundo."));
    if (status.route === "safe") lines.push(text("You take the timbered way.", "Seguem pelo caminho escorado."));
    if (status.leg >= 1 && !status.route) lines.push(text("The gallery splits in two. The crew waits for your word.", "A galeria divide-se em duas. A equipa espera pela tua decisão."));
    if (status.leg >= 2) lines.push(status.rockfall
      ? text("Rockfall! Everyone is fine, but half the colour is lost.", "Derrocada! Estão todos bem, mas perdeu-se metade da cor.")
      : text("The cart is loaded. No trouble on the way.", "O carrinho está carregado. Caminho sem problemas."));
    if (status.phase === "back") lines.push(text("The crew is back at the entrance.", "A equipa está de volta à entrada."));
    const list = element("ol", "trip-story");
    list.setAttribute("aria-label", text("What happened so far", "O que aconteceu até agora"));
    list.append(...lines.reverse().map(line => element("li", "", line)));
    return list;
  }

  function journey(trip, status) {
    const track = box("trip-track", ...[text("The way in", "Entrada"), text("The fork", "Bifurcação"), text("The way home", "Regresso")].map((label, index) => {
      const step = element("span", "", label);
      if (status.leg > index) step.dataset.done = "";
      else if (status.leg === index) step.setAttribute("aria-current", "step");
      return step;
    }));
    const bar = element("progress", "trip-progress");
    bar.max = 1;
    bar.setAttribute("aria-label", text("Progress of the trip", "Progresso da viagem"));
    const side = box("trip-panel");
    if (status.phase === "back") {
      side.append(element("h4", "", text("The cart is here", "O carrinho chegou")),
        element("p", "", text("One specimen for you and colours for the mural.", "Um espécime para ti e cores para o mural.")),
        box("trip-actions", act(text("Open the cart", "Abrir o carrinho"), { type: "expedition-claim" }, true)));
    } else if (status.route) {
      side.append(element("h4", "", data.expedition.routes[status.route].name), offerLine(trip, status.route),
        element("p", "trip-note", text("You can keep mining, or close the game. The crew finds its way home.", "Podes continuar a minar ou fechar o jogo. A equipa volta sozinha.")));
    } else {
      const wait = element("p", "trip-note"); wait.dataset.fork = "";
      side.append(element("h4", "", text("Which way?", "Por onde?")), box("trip-ways", ...Object.entries(data.expedition.routes).map(([id, route]) => {
        const node = act("", { type: "expedition-route", route: id });
        const offer = rules.tripOffer(data, trip, id);
        node.replaceChildren(element("strong", "", route.name), element("small", "", route.text),
          element("span", "", text(offer.cargo + " units of colour", offer.cargo + " unidades de cor") + (id === "deep" ? " · " + text("better specimens", "melhores espécimes") : "")), riskLabel(offer.hazard));
        return node;
      })), wait);
    }
    const left = element("span", "trip-left");
    return [banner(trip, status.phase === "back" ? text("Back home", "De volta") : text("On the way", "Em viagem"), left), track, bar,
      box("trip-columns trip-columns-two", box("trip-panel", story(trip, status)), side)];
  }

  function haul(trip) {
    const item = state.items.find(entry => entry.id === trip.haul.item), mineral = item && data.minerals[item.mineral];
    const prize = box("trip-panel trip-prize");
    if (item) {
      prize.dataset.rarity = mineral.rarity;
      prize.append(purityArt(picture(sprite(item)), item.purity), box("", element("h4", "", mineral.name), element("span", "trip-rarity", mineral.rarity),
        element("p", "", t("Purity") + " " + percent(item.purity) + " · " + grams(item.weight))));
    }
    const colours = element("ul", "trip-cargo");
    for (const [pigment, units] of Object.entries(trip.haul.cargo)) {
      const row = element("li", "", t(data.pigments[pigment].name) + " × " + units);
      row.style.setProperty("--ink", data.pigments[pigment].color);
      colours.append(row);
    }
    const done = button(text("Back to destinations", "Voltar aos destinos"));
    done.dataset.trip = "done";
    done.addEventListener("click", () => { opened = null; render(); });
    const mural = Object.assign(element("a", "sk-btn", text("See mural", "Ver mural")), { href: "#guild-mural" });
    return [banner(trip, text("What the crew brought", "O que a equipa trouxe")), box("trip-columns trip-columns-two", prize,
      box("trip-panel", element("h4", "", text("Colours you received", "Cores que recebeste")), colours,
        trip.haul.rockfall ? element("p", "trip-note", text("The rockfall took half the colour.", "A derrocada levou metade da cor.")) : null,
        box("trip-actions", mural, done)))];
  }

  function render() {
    const trip = state.trip, status = rules.tripStatus(state, data, Date.now());
    if (trip && trip.phase !== "claimed") opened = trip.readyAt;
    const showHaul = trip?.phase === "claimed" && trip.haul && opened !== null;
    const key = JSON.stringify([trip, status.phase, status.leg, status.route, Boolean(status.next), showHaul, state.equipped, state.stats.mined > 0,
      state.character?.name, Math.floor(Date.now() / 21600000), Object.keys(state.records).length, state.trip?.phase === "active" ? 0 : state.pigments, StrideCommunity.board(state, data)?.painted]);
    if (key !== drawn) {
      drawn = key;
      const focus = root().contains(document.activeElement) ? document.activeElement.dataset.trip : null;
      root().dataset.screen = showHaul ? "haul" : status.phase === "none" ? "map" : status.phase === "lobby" ? "lobby" : "trip";
      root().replaceChildren(...(showHaul ? haul(trip) : status.phase === "none" ? destinations(status) : status.phase === "lobby" ? lobby(trip) : journey(trip, status)));
      if (focus) ([...root().querySelectorAll("[data-trip]")].find(node => node.dataset.trip === focus && !node.disabled) ?? byId("guild-expedition")).focus({ preventScroll: true });
    }
    tick(status);
  }

  function tick(status = rules.tripStatus(state, data, Date.now())) {
    if (byId("guild-expedition").hidden) return;
    const set = (selector, value) => { const node = root().querySelector(selector); if (node && node.textContent !== value) node.textContent = value; };
    if (status.phase === "lobby") {
      for (const badge of root().querySelectorAll(".trip-ready")) {
        const ready = badge.dataset.lead === "" || status.left <= badge.dataset.lead * 1000, label = t(ready ? "Ready" : "Joining");
        if (badge.textContent !== label) badge.textContent = label;
        badge.dataset.ready = String(ready);
      }
      const depart = byId("trip-depart");
      if (depart && depart.disabled !== status.left > 0) depart.disabled = status.left > 0;
    } else if (status.phase === "active") {
      set(".trip-left", clock(status.left));
      set("[data-fork]", text("If nobody chooses, the crew takes the timbered way in " + clock(status.forkLeft) + ".", "Se ninguém escolher, a equipa segue pelo caminho escorado daqui a " + clock(status.forkLeft) + "."));
    } else if (status.next) set(".trip-wait", text("The crew is resting. Next trip in " + clock(status.next - Date.now()) + ".", "A equipa está a descansar. Próxima viagem em " + clock(status.next - Date.now()) + "."));
    const bar = root().querySelector(".trip-progress");
    if (bar && status.done !== undefined) bar.value = status.done;
  }

  // The trip moves by the clock: the page is drawn again when a leg ends, and a card tells the player who is elsewhere.
  let told = null;
  function watch() {
    const status = rules.tripStatus(state, data, Date.now()), trip = state.trip;
    const mark = trip ? trip.readyAt + status.phase + status.leg : "";
    if (told !== null && told !== mark && status.phase === "back") notify({ title: text("The crew is back", "A equipa voltou"), art: data.tools[state.equipped].art, lines: [text("Open the cart in Expeditions.", "Abre o carrinho em Expedições.")] });
    if (told !== null && told !== mark && status.phase === "active" && status.leg === 1 && !status.route) notify({ title: text("The crew is at the fork", "A equipa chegou à bifurcação"), art: data.tools[state.equipped].art, lines: [text("Choose the way in Expeditions.", "Escolhe o caminho em Expedições.")] });
    told = mark;
    if (!byId("guild-expedition").hidden) render();
  }

  function start() { timer ??= setInterval(watch, 500); watch(); }
  return { render, start };
})();
