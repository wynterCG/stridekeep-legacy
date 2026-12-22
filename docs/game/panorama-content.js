"use strict";

globalThis.StridePanoramaQuick = (() => {
  let recipeChoice, missionChoice;
  let currentView = "home";
  const text = (en, pt) => (language === "pt-PT" ? pt : en);

  function icon(item) {
    const image = element("img", "panq-icon");
    image.alt = "";
    image.src = sprite(item);
    return image;
  }

  function specimenSlot(item, key, label, active, choose) {
    const node = button("");
    node.className = "panq-slot";
    node.dataset.quickKey = key;
    node.setAttribute("aria-label", label);
    node.title = label;
    node.setAttribute("aria-pressed", String(active));
    node.append(icon(item));
    node.onclick = choose;
    return node;
  }

  function pickList(key, label, entries, value, onChange) {
    const list = element("select", "panq-select");
    list.dataset.quickKey = key;
    list.setAttribute("aria-label", label);
    for (const [id, name] of entries) list.append(option(id, name));
    list.value = value;
    list.onchange = () => {
      onChange(list.value);
      render(currentView);
    };
    return list;
  }

  function action(key, label, disabled, perform) {
    const control = button(label, disabled);
    control.className = "panq-action";
    control.dataset.quickKey = key;
    control.onclick = perform;
    return control;
  }

  function mark(index) {
    const node = element("i", "panq-mark");
    node.style.setProperty("--index", index);
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  function title(panel, index, name, ...controls) {
    const head = element("header", "panq-title");
    head.append(mark(index), element("strong", "", name), ...controls);
    panel.append(head);
  }

  function tile(className, ...nodes) {
    const box = element("div", className);
    box.append(...nodes);
    return box;
  }

  function rail(summary, art, main, detail = "", narrow = detail) {
    const line = element("span", "panq-rail-text");
    line.append(element("strong", "panq-rail-main", main));
    if (detail) line.append(element("span", "panq-rail-detail", " · " + detail));
    summary.title = line.textContent;
    if (narrow) line.append(element("span", "panq-rail-short", narrow));
    summary.append(art, line);
  }

  function dish(pigment) {
    const bowl = tile("panq-dish", powder(pigment));
    bowl.style.setProperty("--ink", data.pigments[pigment].color);
    return bowl;
  }

  function gauge(value, max, label) {
    const meter = element("progress");
    meter.max = max || 1;
    meter.value = value;
    meter.setAttribute("aria-label", label);
    return meter;
  }

  function full(anchor) {
    StridePanorama.setHeight("full");
    if (location.hash !== "#" + anchor) location.hash = anchor;
    else showGameView();
  }

  function go(key, name, anchor) {
    return action(key, name, false, () => full(anchor));
  }

  function inspectItem(item) {
    selected = item.id;
    inspectedPigment = null;
    renderFind();
    full("find");
    requestAnimationFrame(focusInspector);
  }

  function powder(id) {
    return swatch(element("i", "panq-powder recipe-powder"), data.pigments[id]);
  }

  function choosePill(key, name, active, choose) {
    const node = action(key, name, false, choose);
    node.className = "panq-pill";
    node.setAttribute("aria-pressed", String(active));
    return node;
  }

  // Keep the most important mark visible and the complete context in the slot's accessible name.
  function specimenNotes() {
    const needed = neededPigments();
    const objective = activeMission();
    const mission = data.missions[objective];
    const metric = mission && rules.missionProgress(state, data, objective) < mission.goal ? mission.metric : null;
    const stage = rules.stage(state);
    const contracts = new Map();
    for (const [id, contract] of Object.entries(data.contracts)) {
      if (contract.pigment || state.contracts.includes(id) || stage < contract.level) continue;
      for (const piece of rules.contractSpecimens(state, contract)) contracts.set(piece.id, contract);
    }
    const notes = {};
    for (const item of state.items) {
      const contract = contracts.get(item.id);
      const pigment = data.minerals[item.mineral].pigment;
      const hints = [];
      if (item.protected) hints.push(["protected", t("In the special pouch")]);
      if (contract) hints.push(["contract", t("Guild contract"), t(contract.name)]);
      if (item.id === latestMilestone?.id) {
        const { kind } = latestMilestone;
        hints.push([kind, t(kind === "record" ? "Purity record" : "New discovery")]);
      }
      if (!item.polished && needed.has(pigment)) hints.push(["mural", t("Colour needed"), t(data.pigments[pigment].name)]);
      // Only direct, currently usable contributions. A sale target must never mark the whole bag for sale.
      if (!item.polished && !item.protected && (
        (metric === "pigment-stocked" && pigment) ||
        (metric === "polished" || (metric === "polish-variety" && !state.records[item.mineral]?.polished)) &&
          specimenOffers(item).canPolish
      )) hints.push(["mission", t("Current mission"), t(mission.name)]);
      if (!hints.length) continue;
      const [kind, label] = hints[0];
      notes[item.id] = { kind, label, description: hints.map(([, ...parts]) => parts.join(" · ")).join(" · ") };
    }
    return notes;
  }

  /** @returns {import("../../frontend/src/home-types").HomeState} */
  function homeState() {
    const tab = document.querySelector("#inventory-tabs [aria-selected=true]")?.dataset.inventoryTab ?? "minerals";
    const receipt = activeCrushResult(tab);
    return {
      tab, items: sortedBag(state.items), notes: specimenNotes(), item: current() ?? state.items[0], latest: state.latest, emptyStrike,
      mined: state.stats.mined, coins: state.coins, pigments: state.pigments, materials: state.materials,
      tool: data.tools[state.equipped], data, receipt: receipt ? crushReceiptModel(receipt) : null,
      // Near a full bag the one-third view offers the bulk sale the full view has.
      sellCommon: (() => {
        const general = state.items.filter(item => !item.protected);
        const common = general.filter(item => !item.polished && rarityOrder.indexOf(data.minerals[item.mineral].rarity) < rarityOrder.indexOf("Rare"));
        return general.length >= rules.bags.general - 2 && common.length ? { count: common.length, ask: () => askSale(false) } : null;
      })(),
      labels: {
        recent: text("Inventory", "Inventário"),
        minerals: text("Recent minerals", "Minerais recentes"),
        inspect: text("Inspect specimen", "Ver exemplar"),
      },
      t, sprite, percent, grams, coinAmount, specimenFinish, offers: specimenOffers,
      currentObjective() {
        const id = activeMission();
        const mission = data.missions[id];
        return mission ? { ...mission, progress: rules.missionProgress(state, data, id) } : null;
      },
      changeTab(id) {
        setInventoryTab(id);
        render(currentView);
      },
      select(id) {
        selected = id;
        inspectedPigment = null;
        renderFind();
        renderCollection();
        render(currentView);
      },
      inspect: inspectItem,
      inspectStock(category, id) {
        full("inventory-" + category);
        if (category === "pigments") {
          inspectedPigment = id;
          renderFind();
          renderCollection();
        }
      },
      open: full, request: requestSpecimenAction,
      unprotect: id => run({ type: "toggle-protection", id }),
      bags: globalThis.StrideRules.bags,
    };
  }

  function collection(summary, panel) {
    const records = Object.entries(state.records);
    const discovered = records.length;
    const count = t`${discovered}/${catalogue.length} species`;
    const species = state.records[journalSelection] ? journalSelection : records.at(-1)?.[0];
    rail(summary, species ? icon({ mineral: species }) : mark(1), species ? t(data.minerals[species].name) : t("Collection"), count);
    if (!panel) return;
    const totals = tile("panq-totals");
    for (const [finish, found] of [["Raw", discovered], ["Polished", records.filter(([, entry]) => entry.polished).length]]) {
      const label = t(finish) + " " + found + "/" + catalogue.length;
      const total = element("span", "", label);
      total.append(gauge(found, catalogue.length, label));
      totals.append(total);
    }
    title(panel, 1, t("Collection"), totals);
    const visible = records
      .slice(-5)
      .reverse()
      .map(([id]) => id);
    if (species && !visible.includes(species)) visible[visible.length - 1] = species;
    const strip = tile("panq-strip");
    for (const id of visible) {
      const mineral = data.minerals[id];
      const slot = specimenSlot({ mineral: id }, "journal-" + id, t(mineral.name) + " · " + t(mineral.rarity), species === id, () => {
        album = "minerals";
        journalSelection = id;
        journalFinish = "Raw";
        byId("journal-query").value = "";
        renderJournal();
        render(currentView);
      });
      slot.dataset.rarity = mineral.rarity;
      strip.append(slot);
    }
    for (let i = visible.length; i < 5 && i - visible.length < catalogue.length - discovered; i++) {
      const lock = element("span", "panq-locked", "?");
      lock.setAttribute("aria-label", t("Undiscovered"));
      strip.append(lock);
    }
    const details = tile("panq-detail");
    if (species) {
      const rec = state.records[species];
      const rarity = element("small", "panq-specimen-rarity panq-record-rarity", data.minerals[species].rarity);
      rarity.dataset.rarity = data.minerals[species].rarity;
      for (const [finish, known] of [
        ["Raw", true],
        ["Polished", rec.polished],
      ]) {
        const box = tile(
          "panq-form",
          known ? icon({ mineral: species, polished: finish === "Polished" }) : element("i", "panq-locked", "?"),
          element("small", "", finish),
        );
        box.classList.add("panq-species-form");
        details.append(box);
      }
      details.prepend(
        tile(
          "panq-stack",
          element("strong", "", data.minerals[species].name),
          rarity,
          element("small", "", t("Best purity") + " " + percent(rec.purity)),
          element("small", "panq-heaviest", t("Heaviest find") + " " + grams(rec.weight)),
        ),
      );
      details.append(action("catalogue", text("View record", "Ver registo"), false, () => {
        album = "minerals";
        journalSelection = species;
        byId("journal-query").value = "";
        renderJournal();
        full("journal");
      }));
    } else {
      details.append(
        mark(1),
        tile(
          "panq-stack",
          element("strong", "", data.missions.first.name),
          element("small", "", "Mine a mineral to reveal its collection entry."),
          go("catalogue", "Mineral catalogue", "journal"),
        ),
      );
    }
    panel.append(tile("panq-band", strip, details));
  }
  function activeRecipe() {
    recipeChoice ??= Object.entries(data.recipes).find(([, recipe]) => rules.hasStock(state, recipe.ingredients))?.[0] ?? "mintwash";
    return recipeChoice;
  }

  function pigmentSource(id) {
    if (data.recipes[id]) return data.recipes[id].name;
    const source = sourceMinerals.get(id);
    if (state.records[source]) return data.minerals[source].name;
    return source === data.expedition.exclusive ? t("Silver Fault") : t("Mineral source undiscovered");
  }

  function ingredientSource(id) {
    if (data.recipes[id]) {
      recipeChoice = id;
      byId("recipe-query").value = "";
      byId("recipe-ready").checked = false;
      full("workshop");
    } else {
      const source = sourceMinerals.get(id);
      const piece = state.items.find((it) => it.mineral === source && !it.polished && !it.protected);
      if (piece) inspectItem(piece);
      else if (source === data.expedition.exclusive) full("guild-expedition");
      else {
        // Nothing to crush and no page of chances: a card says what to look for and how often it turns up.
        const mineral = data.minerals[source], chance = rules.miningOdds(data, state.equipped, rules.activeTip(state, data))[source];
        notify({ title: data.pigments[id].name, rarity: mineral.rarity, lines: [
          state.records[source] ? t`Crush ${mineral.name}` : t`From a ${t(mineral.rarity)} mineral you have not found yet.`,
          chance ? t`${roughChance.format(chance)}% of finds with your pickaxe` : t("Your pickaxe cannot find it.")] });
      }
    }
  }

  function workshop(summary, panel) {
    const id = activeRecipe(),
      recipe = data.recipes[id],
      ingredients = Object.entries(recipe.ingredients);
    const canMix = rules.hasStock(state, recipe.ingredients);
    const readiness = canMix ? t("Recipe ready") : t("Missing pigments");
    rail(summary, powder(id), t(recipe.name), readiness, canMix ? t("Mix ready") : t("Missing pigments"));
    if (!panel) return;
    const list = pickList(
      "recipe",
      t("Recipes"),
      Object.entries(data.recipes).map(([key, entry]) => [key, entry.name]),
      id,
      (choice) => {
        recipeChoice = choice;
        byId("recipe-query").value = "";
        if (!rules.hasStock(state, data.recipes[choice].ingredients)) byId("recipe-ready").checked = false;
      },
    );
    title(
      panel,
      2,
      t("Workshop"),
      list,
      element("small", "panq-meta", readiness),
    );
    const formula = tile("panq-formula");
    for (const [paint, need] of ingredients) {
      if (formula.childElementCount) formula.append(element("b", "panq-sigil", "+"));
      const stock = amount(state.pigments, paint);
      const source = pigmentSource(paint);
      const sourceLabel = data.recipes[paint] ? t("Recipes") : t(source);
      const piece = action("source-" + paint, "", false, () => ingredientSource(paint));
      piece.className = "panq-reagent";
      piece.title = text("See source", "Ver origem") + " · " + t(source);
      const held = element("small", stock < need ? "panq-short" : "panq-owned", t`${stock} in stock`);
      held.append(element("span", "panq-source", " · " + sourceLabel));
      if (stock < need) held.append(element("span", "panq-source-link", t("See source") + " ›"));
      piece.append(
        dish(paint),
        tile("panq-stack", element("strong", "", need + " × " + t(data.pigments[paint].name)), held),
      );
      formula.append(piece);
    }
    const mix = action("mix", "Mix", !canMix, () => run({ type: "mix", recipe: id }));
    formula.append(
      element("b", "panq-sigil", "→"),
      tile(
        "panq-output",
        dish(id),
        tile(
          "panq-stack",
          element("strong", "", recipe.name),
          element("small", "", t`${amount(state.pigments, id)} in stock`),
        ),
      ),
      mix,
    );
    panel.append(formula);
  }
  const availableMissions = () =>
    Object.entries(data.missions).filter(([id]) => !state.claimed.includes(id) && rules.missionAvailable(state, data, id));
  function activeMission(available = availableMissions()) {
    return (available.find(([id]) => id === missionChoice) ??
      available.find(([id, entry]) => rules.missionProgress(state, data, id) >= entry.goal) ??
      available[0])?.[0];
  }

  function missions(summary, panel) {
    const available = availableMissions();
    const reviewed = reviewedMission && state.claimed.includes(reviewedMission) ? reviewedMission : null;
    if (!available.length && !reviewed) {
      const completed = Object.keys(data.missions).every((id) => state.claimed.includes(id));
      const rank = rules.rank(state);
      const status = completed ? t("All mission rewards claimed.") : t`Level ${rank.level}`;
      rail(summary, mark(3), status);
      if (panel) {
        title(panel, 3, t("Missions"), element("small", "panq-meta", status));
        const pending = Object.values(data.missions)
          .filter((m) => m.level > rank.level)
          .sort((a, b) => a.level - b.level)[0];
        const next = pending ? t`Next at level ${pending.level}: ${t(pending.name)}` : t("Expeditions");
        const reward = t("One specimen and colours for the channel mural");
        panel.append(
          tile(
            "panq-band",
            tile("panq-feature", mark(5), tile("panq-stack", element("strong", "", next), element("small", "", reward))),
            go("expedition-open", "Guild Expedition", "guild-expedition"),
          ),
        );
      }
      return;
    }
    const id = reviewed ?? activeMission(available),
      mission = data.missions[id];
    const progress = reviewed ? mission.goal : Math.min(mission.goal, rules.missionProgress(state, data, id));
    const count = progress + "/" + mission.goal;
    const status = reviewed ? t("Claimed") : progress >= mission.goal ? t("Ready to claim") : count;
    rail(summary, mark(3), t(mission.name), status);
    if (!panel) return;
    const select = pickList(
      "mission",
      t("Current mission"),
      Object.entries(data.missions).filter(([key]) => available.some(([id]) => id === key) || state.claimed.includes(key))
        .map(([key, value]) => [key, t(value.name) + (state.claimed.includes(key) ? " · " + t("Claimed") : "")]),
      id,
      (choice) => {
        reviewedMission = state.claimed.includes(choice) ? choice : null;
        if (!reviewedMission) missionChoice = choice;
      },
    );
    title(
      panel,
      3,
      t("Missions"),
      select,
      element(
        "small",
        "panq-meta",
        reviewed ? t("Claimed") : progress >= mission.goal ? t("Ready to claim") : t("In progress"),
      ),
    );
    const [anchor, label] = missionDestination(id, mission);
    const item = state.items.find((piece) =>
      id === "polish"
        ? !piece.polished
        : id === "first-pigment"
          ? !piece.polished && !piece.protected && data.minerals[piece.mineral].pigment
          : id === "sell" && !piece.protected,
    );
    const art = missionArtwork(mission);
    art.className = art.classList.contains("activity-tool-icon") ? "panq-tool" : "panq-icon";
    const objective = tile(
      "panq-feature",
      art,
      tile("panq-stack", element("strong", "", mission.text)),
    );
    const award = tile(
      "panq-mission-status",
      tile("panq-meter-line", gauge(progress, mission.goal, t(mission.name)), element("strong", "", count)),
      tile("panq-award", element("i", "panq-coin"), element("span", "", t("Reward") + " · " + coinAmount(mission.coins))),
    );
    const control =
      reviewed ? element("span", "panq-claimed", t("Reward received")) : progress >= mission.goal
        ? action("claim", "Claim", false, () => run({ type: "claim", mission: id }))
        : item
          ? action("objective", "Inspect a specimen", false, () => inspectItem(item))
          : mission.metric === "mined"
            ? element("span", "panq-mine-prompt", "Use the Mine button")
            : go("objective", label, anchor);
    panel.append(tile("panq-band panq-objective", objective, award, control));
  }

  function muralThumb(mural, pixels, reference) {
    const label = text(reference ? "Design" : "Painted", reference ? "Modelo" : "Pintado");
    const canvas = element("canvas", "panq-board");
    canvas.width = canvas.height = Math.min(512, mural.gridSize * (reference ? 3 : 8));
    canvas.setAttribute("aria-label", label + " · " + t(mural.name));
    canvas.setAttribute("role", "img");
    if (reference) {
      const ctx = canvas.getContext("2d"),
        size = canvas.width / mural.gridSize;
      ctx.fillStyle = mural.backing ?? "#3e3546";   // dusk, so the dark lineart of a mural shows on the bare canvas
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const [id, cells] of Object.entries(mural.needs)) {
        ctx.fillStyle = data.pigments[id].color;
        for (const [x, y] of cells)
          ctx.fillRect(Math.floor(x * size), Math.floor(y * size), Math.ceil(size), Math.ceil(size));
      }
      return tile("panq-form", canvas, element("small", "", label));
    }
    const guide = byId("mural-guide-toggle").checked;
    drawPlayableMural(canvas.getContext("2d"), mural, data.pigments, pixels, selectedPixel, guide);
    canvas.setAttribute("role", "group");
    canvas.tabIndex = 0;
    canvas.dataset.quickKey = "mural-grid";
    bindMuralCanvas(canvas);
    const marker = element("i");
    marker.setAttribute("aria-hidden", "true");
    markMuralCell(marker, mural);
    const choice = element("input");
    choice.type = "checkbox";
    choice.dataset.quickKey = "mural-guide";
    choice.checked = guide;
    choice.addEventListener("change", () => setMuralGuide(choice.checked));
    const labelGuide = element("label", "panq-mural-guide");
    labelGuide.append(choice, t("Colour guide"));
    return tile("panq-form panq-live-board", tile("panq-grid-surface", canvas, marker), labelGuide);
  }

  function muralScopes() {
    const scopeButtons = tile("panq-pills");
    for (const [scope, name] of [
      ["personal", "Personal mural"],
      ["community", "Community mural"],
    ]) {
      scopeButtons.append(
        choosePill("scope-" + scope, t(name), muralScope === scope, () => {
          StridePanorama.setHeight("third");
          location.hash = scope === "personal" ? "mural" : "guild-mural";
        }),
      );
    }
    return scopeButtons;
  }

  // The community tab at this height: the open murals as a row of cards; one click opens that mural to paint.
  function communityMurals(summary, panel) {
    rail(summary, mark(4), t("Murals"));
    if (!panel) return;
    panel.classList.add("panq-guild-list");
    const directory = StrideCommunity.directory(state);
    const open = Object.entries(directory.groups).map(([id, group]) => [id, group, StrideCommunity.event(state, data, id)]).filter(([, , event]) => event.active);
    title(panel, 4, t("Murals"), muralScopes(), element("small", "panq-meta", open.length ? text("Communities with an open mural", "Comunidades com mural aberto") : ""));
    if (!open.length) {
      panel.append(element("small", "panq-guild-none", text("No community mural is open. One opens when a streamer starts an event.",
        "Não há murais de comunidade abertos. Abrem quando um streamer começa um evento.")));
      return;
    }
    const row = tile("panq-guilds");
    for (const [id, group, { board }] of open) {
      const progress = Object.values(board.mural.needs).reduce((sum, cells) => sum + cells.length, 0), filled = Object.keys(board.filledPixels).length;
      const card = action("guild-" + id, "", false, () => {
        StrideCommunityUI.enter();
        if (id === directory.active) { renderMural(); render(currentView); }
        else run({ type: "community-select", group: directory.active, id });
      });
      card.className = "panq-guild";
      const picture = muralThumb(board.mural, board.filledPixels, false).querySelector("canvas");
      card.append(picture, tile("panq-stack", element("strong", "", StrideCommunity.groupTitle(group)), element("small", "", t(board.mural.name)),
        gauge(filled, progress, t(board.mural.name)), element("small", "", filled + " / " + progress + " px")));
      row.append(card);
    }
    panel.append(row);
  }

  function murals(summary, panel) {
    const board = rules.muralBoard(state, data, muralScope);
    if (muralScope === "community" && (!board || !StrideCommunityUI.inside())) return communityMurals(summary, panel);
    const { mural, painted, filledPixels } = board;
    const colors = Object.keys(mural.needs);
    const pigment = colors.includes(selectedPigment) ? selectedPigment : colors[0];
    const progress = rules.muralProgress(state, data, muralScope);
    const count = progress.filled + "/" + progress.needed;
    const stock = amount(state.pigments, pigment);
    rail(summary, powder(pigment), t(data.pigments[pigment].name),
      t(mural.name) + " · " + count + " · " + t`${stock} in stock`, t`${stock} in stock`);
    if (!panel) return;
    const scopeButtons = muralScopes();
    if (muralScope === "community")
      scopeButtons.append(choosePill("guild-back", text("← Communities", "← Comunidades"), false, () => { StrideCommunityUI.leave(); renderMural(); render(currentView); }),
        element("small", "panq-guild-name", StrideCommunity.groupTitle(StrideCommunity.directory(state).groups[StrideCommunity.directory(state).active])));
    title(panel, 4, t("Murals"), scopeButtons, element("small", "panq-meta", count + " " + t("pixels")));
    const previews = tile("panq-boards", muralThumb(mural, filledPixels, false), muralThumb(mural, filledPixels, true));
    const info = tile(
      "panq-stack",
      element("strong", "", mural.name),
      gauge(progress.filled, progress.needed, t(mural.name)),
    );
    if (!progress.left) {
      info.append(element("small", "", "Mural complete"), muralStockLabel(mural, pigment));
      panel.append(
        tile(
          "panq-band panq-paint",
          previews,
          info,
          go("view-mural", text("View mural", "Ver mural"), muralScope === "personal" ? "mural" : "guild-mural"),
        ),
      );
      return;
    }
    const cell = selectedPixel ?? rules.nextMuralPixel(state, data, pigment, muralScope);
    const left = mural.needs[pigment].length - amount(painted, pigment);
    const colorsList = pickList(
      "pigment",
      t("Pigments"),
      colors.map((id) => [id, t(data.pigments[id].name) + " · " + amount(state.pigments, id)]),
      pigment,
      (choice) => {
        selectedPigment = choice;
        selectedPixel = null;
        renderMural();
      },
    );
    const swatches = tile("panq-mural-inks");
    swatches.setAttribute("role", "group");
    swatches.setAttribute("aria-label", t("Pigments"));
    for (const color of colors) {
      const name = t(data.pigments[color].name);
      const units = amount(state.pigments, color);
      const chip = choosePill("ink-" + color, "", color === pigment, () => {
        selectedPigment = color;
        selectedPixel = null;
        renderMural();
        render(currentView);
      });
      chip.title = name + " · " + t`${units} in stock`;
      chip.setAttribute("aria-label", chip.title);
      chip.className = "panq-ink";
      chip.style.setProperty("--ink", data.pigments[color].color);
      swatches.append(chip);
    }
    info.append(tile("panq-paint-choice", powder(pigment), colorsList), swatches);
    const apply = action("paint", "Apply pigment", cell === null || Boolean(filledPixels[cell]) || !stock, () =>
      run({ type: "paint", scope: muralScope, pigment, pixel: cell, boardId: mural.id }),
    );
    const controls = tile("panq-actions", muralStockLabel(mural, pigment), apply);
    if (!stock && left)
      controls.append(
        action("supply", data.recipes[pigment] ? t("How to mix") : text("Find pigment", "Encontrar pigmento"), false, () =>
          ingredientSource(pigment),
        ),
      );
    panel.append(tile("panq-band panq-paint", previews, info, controls));
  }
  const views = {
    journal: collection,
    workshop,
    missions,
    mural: murals,
    "guild-expedition": missions,
  };

  function render(view) {
    currentView = view;
    const summary = byId("panorama-summary"),
      quick = byId("panorama-quick");
    if (!summary || !quick) return;
    const focus = quick.contains(document.activeElement) ? document.activeElement.dataset.quickKey : null;
    const previousSpecimen = quick.querySelector(".panq-assay")?.dataset.specimenId;
    const previous = quick.dataset.section;
    const same = previous === view;
    const scroll = same ? (quick.querySelector(".panq-strip")?.scrollLeft ?? 0) : 0;
    const scrollY = same ? (quick.querySelector(".panq-strip")?.scrollTop ?? 0) : 0;
    quick.dataset.section = view;
    const legacyRenderer = views[view];
    let content;
    if (legacyRenderer) {
      window.StrideHomeDrawer?.unmount();
      content = quick.hidden ? null : element("div", "panq-row panq-" + view);
      quick.replaceChildren(...(content ? [content] : []));
      summary.replaceChildren();
      legacyRenderer(summary, content);
    } else {
      if (previous && views[previous]) {
        summary.replaceChildren();
        quick.replaceChildren();
      }
      if (!window.StrideHomeDrawer) return;
      window.StrideHomeDrawer.render(summary, quick, view, homeState());
      content = quick.firstElementChild;
    }
    if (!content) return;
    const strip = content.querySelector(".panq-strip");
    if (strip) {
      strip.scrollLeft = scroll;
      strip.scrollTop = scrollY;
      const active = strip.querySelector('[tabindex="0"]');
      if (active && previousSpecimen !== content.querySelector(".panq-assay")?.dataset.specimenId) {
        const box = strip.getBoundingClientRect(), slot = active.getBoundingClientRect();
        if (slot.right > box.right) strip.scrollLeft += slot.right - box.right;
        if (slot.left < box.left) strip.scrollLeft += slot.left - box.left;
        if (slot.bottom > box.bottom) strip.scrollTop += slot.bottom - box.bottom;
        if (slot.top < box.top) strip.scrollTop += slot.top - box.top;
      }
    }
    if (same && focus) {
      const specimen = content.querySelector(".panq-assay");
      const changed = previousSpecimen && previousSpecimen !== specimen?.dataset.specimenId;
      const restored = content.querySelector('[data-quick-key="' + CSS.escape(focus) + '"]:not(:disabled)');
      const safeTarget = specimen?.querySelector(".panq-specimen-name") ??
        (byId("mine-button").disabled ? content.querySelector("button:enabled") : byId("mine-button"));
      const decision = ["crush", "polish", "sell", "finish", "unprotect"].includes(focus);
      (changed && decision ? safeTarget : restored ?? safeTarget)?.focus({ preventScroll: true });
    }
  }

  return {
    render,
    muralThumb,
    ingredientSource,
    recipe: activeRecipe,
    mission: activeMission,
    selectRecipe(id) {
      if (Object.hasOwn(data.recipes, id)) {
        recipeChoice = id;
        render(currentView);
      }
    },
    ingredientSource,
    trackMission(id) {
      if (Object.hasOwn(data.missions, id)) {
        missionChoice = id;
        render(currentView);
      }
    },
  };
})();
