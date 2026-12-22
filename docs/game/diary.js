"use strict";

// The Mine Diary: what the player did, kept in this browser, apart from the save so the save stays small.
// An entry keeps ids and numbers only; the words are written when it is shown, in the language of the moment.
// Classic script: `state`, `data`, `rules`, `t` and the element helpers come from play.js.
globalThis.StrideDiary = (() => {
  const key = "stridekeep.diary.v1", limit = 2000, page = 60, merge = 120000;
  const text = StrideCommunity.text;
  const kinds = {
    find: ["Find", "Achado"], strike: ["Empty strike", "Batida vazia"], sell: ["Sale", "Venda"], crush: ["Crushed", "Trituração"],
    polish: ["Polish", "Polimento"], mix: ["Mix", "Mistura"], paint: ["Pixels", "Píxeis"], mission: ["Mission", "Missão"],
    level: ["Level", "Nível"], buy: ["Purchase", "Compra"], trip: ["Expedition", "Expedição"], contest: ["Contest", "Concurso"],
  };
  let entries = null, shown = page, day = "today";

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.isArray(saved) ? saved.filter(entry => entry && Number.isFinite(entry.at) && Object.hasOwn(kinds, entry.k)) : [];
    } catch { return []; }
  }
  const load = () => entries ??= read();

  // What one action did, from the state before and after it.
  function describe(action, was, now, { empty = false } = {}) {
    const coins = now.coins - was.coins, piece = item => item && { m: item.mineral, p: item.purity, w: item.weight, i: item.id };
    const before = was.items.find(item => item.id === action.id), after = now.items.find(item => item.id === action.id);
    const latest = now.items.find(item => item.id === now.latest);
    switch (action.type) {
      case "mine": case "collect": return empty ? { k: "strike" } : { k: "find", ...piece(latest) };
      case "sell": return { k: "sell", ...piece(before), c: coins };
      case "sell-all": return { k: "sell", n: was.items.length - now.items.length, c: coins };
      case "crush": {
        const made = before && data.minerals[before.mineral];
        return { k: "crush", m: before?.mineral, g: made?.pigment ?? null, n: made?.pigment ? amount(now.pigments, made.pigment) - amount(was.pigments, made.pigment) : 1 };
      }
      case "polish": case "finish": return { k: "polish", ...piece(after), c: coins };
      case "mix": return { k: "mix", g: action.recipe };
      case "barter": return { k: "mix", g: action.pigment, b: 1 };
      case "paint": case "wash-brush": return { k: "paint", g: action.pigment, n: now.stats.painted - was.stats.painted, s: action.scope === "personal" ? "personal" : "community" };
      case "claim": return { k: "mission", id: action.mission, c: coins };
      case "claim-contract": return { k: "mission", id: action.contract, o: 1, c: coins };
      case "buy": return { k: "buy", id: action.tool, c: coins };
      case "expedition-depart": return { k: "trip", id: now.trip.place, go: 1 };
      case "expedition-claim": return { k: "trip", id: now.trip.place, ...piece(latest), n: Object.values(now.trip.haul.cargo).reduce((sum, units) => sum + units, 0) };
      case "contest-collect": return { k: "contest", n: action.finds.length, r: action.place };
    }
    return coins < 0 ? { k: "buy", c: coins } : null;                  // clothes, tips, paint on a piece
  }

  function record(action, was, now, result) {
    if (action.type === "reset") { entries = []; return store(); }
    const at = Date.now(), fresh = [];
    const entry = describe(action, was, now, result);
    if (entry) fresh.push({ at, ...entry });
    const level = rules.rank(now).level;
    if (level > rules.rank(was).level) fresh.push({ at, k: "level", n: level });
    if (!fresh.length) return;
    entries = read();                                                  // another tab may have written since
    const last = entries.at(-1), [first] = fresh;
    if (first.k === "paint" && last?.k === "paint" && last.g === first.g && last.s === first.s && at - last.at < merge) {
      last.n += first.n; last.at = at; fresh.shift();
    }
    entries.push(...fresh);
    if (entries.length > limit) entries.splice(0, entries.length - limit);
    store();
  }

  function store() {
    try { localStorage.setItem(key, JSON.stringify(entries)); } catch {}    // storage refused: the diary lasts this visit only
    if (!byId("diary").hidden) render();
  }

  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  const mineralName = id => t(data.minerals[id]?.name ?? id), pigmentName = id => t(data.pigments[id]?.name ?? id);

  function detail(entry) {
    const weight = entry.w ? percent(entry.p) + " · " + grams(entry.w) : "";
    switch (entry.k) {
      case "strike": return text("The strike found nothing.", "A batida não encontrou nada.");
      case "find": case "polish": return mineralName(entry.m) + " · " + weight;
      case "sell": return entry.m ? mineralName(entry.m) + " · " + weight : text(entry.n + " specimens", entry.n + " espécimes");
      case "crush": return mineralName(entry.m) + " → " + (entry.g ? pigmentName(entry.g) : t("Diamond Powder")) + " × " + entry.n;
      case "mix": return pigmentName(entry.g) + (entry.b ? " · " + text("exchange with the crew", "troca com a equipa") : "");
      case "paint": return pigmentName(entry.g) + " × " + entry.n + " · " + t(entry.s === "personal" ? "Personal mural" : "Community mural");
      case "mission": return t((entry.o ? data.contracts : data.missions)[entry.id]?.name ?? entry.id);
      case "level": return t`Level ${entry.n}`;
      case "buy": return entry.id ? t(data.tools[entry.id]?.name ?? entry.id) : text("Shop or wardrobe", "Loja ou guarda-roupa");
      case "contest": return text("Purity Contest · place " + entry.r + " · " + entry.n + " specimens", "Concurso de Pureza · " + entry.r + ".º lugar · " + entry.n + " espécimes");
      case "trip": {
        const place = t(data.expedition.destinations[entry.id]?.name ?? entry.id);
        return entry.go ? place + " · " + text("departure", "partida") : place + " · " + mineralName(entry.m) + " · " + text(entry.n + " units of colour", entry.n + " unidades de cor");
      }
    }
    return "";
  }

  function icon(entry) {
    const node = element("span", "diary-icon");
    if (entry.m && data.minerals[entry.m]) node.append(Object.assign(element("img"), { src: sprite({ mineral: entry.m, polished: entry.k === "polish" }), alt: "", loading: "lazy" }));
    else if (entry.g && data.pigments[entry.g]) { node.dataset.ink = ""; node.style.setProperty("--ink", data.pigments[entry.g].color); }
    else if (entry.k === "buy" && data.tools[entry.id]) node.append(Object.assign(element("img"), { src: data.tools[entry.id].art, alt: "" }));
    return node;
  }

  // A line leads to the thing it speaks of.
  function open(entry) {
    if (entry.i && state.items.some(item => item.id === entry.i)) { selected = entry.i; setInventoryTab("minerals"); go("home"); }
    else if (entry.m) { journalSelection = entry.m; journalFinish = "Raw"; byId("journal-query").value = ""; go("journal"); }
    else go({ mix: "workshop", paint: entry.s === "personal" ? "mural" : "guild-mural", mission: entry.o ? "contracts" : "missions", buy: entry.id ? "gear" : "shop", trip: "guild-expedition", contest: "tournament" }[entry.k] ?? "home");
  }
  function go(hash) { location.hash = hash; globalThis.render(); }        // play.js draws the whole game; `render` here is the diary

  function filtered() {
    const kind = byId("diary-kind").value, rarity = byId("diary-rarity").value, query = searchKey(byId("diary-query").value), now = Date.now();
    return load().filter(entry => (day === "all" || sameDay(entry.at, now)) && (!kind || entry.k === kind) &&
      (!rarity || data.minerals[entry.m]?.rarity === rarity) &&
      (!query || searchKey(t(kinds[entry.k][0]) + " " + text(...kinds[entry.k]) + " " + detail(entry)).includes(query))).reverse();
  }

  function summary() {
    const now = Date.now(), today = load().filter(entry => sameDay(entry.at, now)), of = (...names) => today.filter(entry => names.includes(entry.k));
    const total = (list, field) => list.reduce((sum, entry) => sum + (entry[field] ?? 0), 0);
    const facts = [
      [of("find", "strike").length, text("strikes", "batidas")], [of("find").length, text("finds", "achados")],
      [today.reduce((sum, entry) => sum + Math.max(0, entry.c ?? 0), 0), text("coins earned", "moedas ganhas")], [total(of("paint"), "n"), text("pixels painted", "píxeis pintados")],
    ];
    const nodes = facts.map(([value, label]) => { const node = element("li"); node.append(element("strong", "", value.toLocaleString(language)), document.createTextNode(" " + label)); return node; });
    const rank = entry => rarityOrder.indexOf(data.minerals[entry.m]?.rarity) * 20000 + entry.p;
    const best = of("find", "trip").filter(entry => entry.m).sort((a, b) => rank(b) - rank(a))[0];
    if (best) {
      const node = element("li", "diary-best"), link = button(mineralName(best.m) + " · " + percent(best.p));
      link.addEventListener("click", () => open(best));
      node.append(element("span", "", text("Best find today", "Melhor achado de hoje")), link);
      nodes.push(node);
    }
    const next = Object.values(data.tools).filter(tool => !state.owned.includes(Object.keys(data.tools).find(id => data.tools[id] === tool))).sort((a, b) => a.tier - b.tier)[0];
    if (next) {
      const missing = Math.max(0, next.cost - state.coins), node = element("li", "diary-best");
      node.append(element("span", "", t("Next pickaxe")), document.createTextNode(t(next.name) + " · " + (missing ? t`${missing} more coins needed` : t("Can buy"))));
      nodes.push(node);
    }
    byId("diary-summary").replaceChildren(...nodes);
  }

  function render() {
    summary();
    const list = filtered(), rows = [], now = Date.now();
    for (const entry of list.slice(0, shown)) {
      const row = element("li"), link = button(""), when = new Date(entry.at), time = element("time", "", (sameDay(entry.at, now) ? "" : when.toLocaleDateString(language, { day: "2-digit", month: "2-digit" }) + " ") + when.toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" }));
      time.dateTime = when.toISOString();
      link.className = "diary-row";
      link.dataset.kind = entry.k;
      if (data.minerals[entry.m]) link.dataset.rarity = data.minerals[entry.m].rarity;
      const coins = element("span", "diary-coins", entry.c ? (entry.c > 0 ? "+" : "−") + Math.abs(entry.c) : "");
      if (entry.c) coins.title = coinAmount(entry.c);
      link.append(time, element("span", "diary-kind", text(...kinds[entry.k])), icon(entry), element("span", "diary-detail", detail(entry)), coins);
      link.addEventListener("click", () => open(entry));
      row.append(link);
      rows.push(row);
    }
    byId("diary-list").replaceChildren(...rows);
    byId("diary-empty").hidden = list.length > 0;
    byId("diary-empty").textContent = load().length ? text("Nothing matches these filters.", "Nada corresponde a estes filtros.") : text("Your diary starts with your next strike.", "O teu diário começa na próxima batida.");
    byId("diary-more").hidden = list.length <= shown;
    byId("diary-export").disabled = !list.length;
    for (const node of byId("diary-days").children) node.setAttribute("aria-pressed", String(node.dataset.day === day));
    const first = load()[0];
    byId("diary-note").textContent = first ? text(load().length + " lines since " + new Date(first.at).toLocaleDateString(language) + ". Kept only in this browser, up to " + limit + ".",
      load().length + " linhas desde " + new Date(first.at).toLocaleDateString(language) + ". Ficam só neste navegador, até " + limit + ".") : "";
  }

  function csv() {
    const cell = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const head = [text("Date", "Data"), text("Type", "Tipo"), text("Detail", "Detalhe"), text("Rarity", "Raridade"), t("Coins")];
    const lines = filtered().map(entry => [new Date(entry.at).toISOString(), text(...kinds[entry.k]), detail(entry), data.minerals[entry.m] ? t(data.minerals[entry.m].rarity) : "", entry.c ?? ""]);
    const link = Object.assign(document.createElement("a"), { download: "stridekeep-diary.csv", href: URL.createObjectURL(new Blob(["\ufeff" + [head, ...lines].map(line => line.map(cell).join(";")).join("\r\n")], { type: "text/csv" })) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function start() {
    byId("diary-kind").append(option("", text("All types", "Todos os tipos")), ...Object.entries(kinds).map(([id, names]) => option(id, text(...names))));
    byId("diary-rarity").append(option("", text("All rarities", "Todas as raridades")), ...rarityOrder.map(tier => option(tier, tier)));
    byId("diary-query").placeholder = text("Mineral, colour, mission…", "Mineral, cor, missão…");
    const again = () => { shown = page; render(); };
    for (const id of ["diary-kind", "diary-rarity", "diary-query"]) byId(id).addEventListener("input", again);
    for (const node of byId("diary-days").children) node.addEventListener("click", () => { day = node.dataset.day; again(); });
    byId("diary-more").addEventListener("click", () => { shown += page; render(); });
    byId("diary-export").addEventListener("click", csv);
    addEventListener("storage", event => { if (event.key === key) { entries = null; if (!byId("diary").hidden) render(); } });
  }

  return { record, describe, render, start };
})();
