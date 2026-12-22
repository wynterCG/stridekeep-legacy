// One tooltip for the whole game. Hovering (or reaching with the keyboard) any control or figure shows a
// short explanation: what it is, what a click does, why it is off, and for the things of the game their figures
// (chances with the pickaxe in hand, prices, yields, what is left to do). The text comes, in this order, from the
// element's own `data-tip`, the rules below, or its `title` (taken over, so the browser's own tooltip never
// doubles ours). A tooltip only adds to what is on the screen: nothing can be learned only from one,
// because touch has no hover.
"use strict";
(() => {
  const t = (text, ...values) => globalThis.StrideLocale?.t(text, ...values) ?? text;
  const own = element => (element.textContent ?? "").replace(/\s+/g, " ").trim();
  const label = element => element.getAttribute("aria-label") ?? own(element);

  // Where a link inside the game leads.
  const places = {
    home: "Inventory: your bag, your pigments and your latest find.",
    collection: "Inventory: your bag, your pigments and your latest find.",
    journal: "Collection: every mineral species, and the ones you have found.",
    workshop: "Workshop: mix pigments into new colours.",
    gear: "Pickaxes: what each one finds, side by side.",
    missions: "Missions: goals that pay coins when you claim them.",
    contracts: "Guild contracts: deliver a specimen or a pigment for coins.",
    "guild-expedition": "Expeditions: a trip with a crew, for a specimen and colours of the place.",
    diary: "Mine Diary: what you did, with the finds and coins of each day.",
    mural: "Personal mural: a picture only you paint. Finished, it can be your character's background.",
    "guild-mural": "Community mural: an event the streamer opens. Everyone paints the same picture, one pixel at a time.",
    shop: "Shop: pickaxes, tips and clothes, for coins.",
    market: "Market: trade with other players. Not open yet.",
    tournament: "Tournaments: the Purity Contest a streamer opens for the channel.",
    leaderboard: "Leaderboard: rankings across players. Not open yet.",
    "edit-character": "Character editor: name, face, hair and clothes.",
    watch: "Watch and play: a Twitch stream above, the game below.",
  };
  const place = element => { const text = places[(element.getAttribute("href") ?? "").split("#")[1]]; return text && t(text); };
  const rarity = "Rarity of the species. Common is found most often; Artifact almost never.";
  const level = "Experience towards the next level. Each strike, polish, mix and painted pixel gives 1 XP.";
  const coins = "Your coins. Selling finds and claiming missions earn them; the shop spends them.";
  const off = (element, reason, on) => t(element.disabled || element.getAttribute("aria-disabled") === "true" ? reason : on);

  // ----- the figures behind a thing: chances, prices, yields. They use the game's own state and rules, read when asked. -----
  const lines = (...parts) => parts.flat().filter(Boolean).join("\n");
  const share = number => roughChance.format(number) + "%";
  const odds = () => rules.miningOdds(data, state.equipped, rules.activeTip(state, data));
  const finds = () => 1 - rules.emptyChance(data, state.equipped);          // the part of the strikes that find something
  const chanceLine = id => odds()[id]
    ? t("{0} of finds with your pickaxe · about 1 in {1} strikes.", share(odds()[id]), Math.max(1, Math.round(100 / (odds()[id] * finds()))))
    : t("Your pickaxe cannot find it.");
  // Strikes for one unit of a pigment with the pickaxe in hand; a mixed colour costs the sum of its ingredients.
  const strikesPerUnit = id => data.recipes[id]
    ? Object.entries(data.recipes[id].ingredients).reduce((sum, [part, units]) => sum + units * strikesPerUnit(part), 0)
    : 100 / (finds() * Object.entries(odds()).reduce((sum, [mineral, chance]) =>
        sum + (data.minerals[mineral].pigment === id ? chance * rules.expectedPigmentYield(data.minerals[mineral]) : 0), 0));
  const rarityFacts = tier => {
    const species = Object.entries(data.minerals).filter(([, mineral]) => mineral.rarity === tier);
    return [t("{0} of finds with your pickaxe.", share(chancesByRarity(state.equipped, rules.activeTip(state, data))[tier] ?? 0)),
      t("{0} of {1} species found.", species.filter(([id]) => state.records[id]).length, species.length)];
  };
  function mineralTip(id, item) {
    const mineral = data.minerals[id], record = state.records[id], crush = item && !item.polished && rules.crushOutput(item, data);
    return lines(t(mineral.name) + " · " + t(mineral.rarity),
      item && t("Purity {0} · {1} · {2}", percent(item.purity), grams(item.weight), specimenFinish(item)),
      item && !item.polished && t("Sells for {0} coins · polishing costs {1}.", rules.salePrice(item, data), rules.polishFee(item, data)),
      item?.protected && t("In the special pouch: never sold or crushed."),
      mineral.collectibleOnly ? t("A collector's piece: it gives no pigment.")
        : crush ? t("Crushed: {0} × {1}.", crush.amount, crush.name)
        : !item && t("Crushed: {0}.", (data.materials[mineral.material] ?? data.pigments[mineral.pigment]).name),
      chanceLine(id),
      !item && record && t("Your best: {0} purity · {1}.", percent(record.purity), grams(record.weight)));
  }
  function pigmentTip(id) {
    const pigment = data.pigments[id];
    if (!pigment) return null;
    const recipe = data.recipes[id], strikes = strikesPerUnit(id), have = part => state.pigments[part] ?? 0;
    const sources = Object.entries(odds()).filter(([mineral]) => data.minerals[mineral].pigment === id);
    const known = sources.filter(([mineral]) => state.records[mineral]).sort((a, b) => b[1] - a[1]);
    const left = scope => {
      const board = rules.muralBoard(state, data, scope), cells = board?.mural.needs[id] ?? [];
      return cells.filter(([x, y]) => !Object.hasOwn(board.filledPixels, y * board.mural.gridSize + x)).length;
    };
    return lines(t(pigment.name) + " · " + t("{0} in stock", have(id)),
      recipe && t("Mixed from: {0}.", Object.entries(recipe.ingredients).map(([part, units]) =>
        units + " × " + t(data.pigments[part].name) + " (" + t("you have {0}", have(part)) + ")").join(" + ")),
      known.length && t("Crush: {0}.", known.slice(0, 3).map(([mineral, chance]) => t(data.minerals[mineral].name) + " (" + share(chance) + ")").join(", ")),
      sources.length > known.length && t("Sources not found yet: {0}.", sources.length - known.length),
      Number.isFinite(strikes) && t("About {0} strikes for one unit, with your pickaxe.", Math.round(strikes)),
      left("community") && t("Community mural: {0} pixels left in this colour.", left("community")),
      left("personal") && t("Personal mural: {0} pixels left in this colour.", left("personal")));
  }
  const rarityShares = tiers => rarityOrder.filter(tier => tiers[tier]).map(tier => t(tier) + " " + share(tiers[tier])).join(" · ");
  function toolTip(id) {
    const tool = data.tools[id], tiers = chancesByRarity(id);
    return lines(t(tool.name) + " · " + t("tier {0}", tool.tier),
      t("Grade: {0}", t(shopGrade({ tool }))),
      toolRows(id),
      id === state.equipped ? t("In your hand.") : state.owned.includes(id) ? t("Yours.") : t("Price: {0} coins.", tool.cost));
  }
  const chosenTip = () => { const item = state.items.find(piece => piece.id === selected); return item && mineralTip(item.mineral, item); };
  const missionTip = id => {
    const mission = data.missions[id];
    return mission && lines(t(mission.name), t(mission.text),
      t("Progress: {0} of {1} · reward: {2} coins.", Math.min(rules.missionProgress(state, data, id), mission.goal), mission.goal, mission.coins));
  };
  const fittedTip = () => { const id = rules.activeTip(state, data); return id && t("Tip on it: {0} × {1}.", data.tips[id].name, state.tips[id]); };
  const pigmentOf = element => element.dataset.stockPigment ?? element.dataset.inspectRecipe ?? element.dataset.pigment ?? element.dataset.powder
    ?? element.querySelector("[data-powder]")?.dataset.powder;

  // First match wins, from the element under the pointer up through its parents.
  // A string is translated; a function returns the final text, or nothing to let a parent answer.
  const tipRules = [
    // ----- figures first: the same element may also have a plain sentence further down -----
    ["#profile-meter, #profile-xp, #panorama-player-meter, #panorama-player-xp, #rank-progress, #level-strip, #profile-level, #panorama-player-level", () => {
      const now = rules.rank(state);
      return lines(t("Level {0} · {1} XP", now.level, now.xp), now.next ? t("{0} XP to level {1}.", now.next - now.xp, now.level + 1) : t("The highest level."),
        t(level), t("A level opens hair and beard styles, and it never goes down."));
    }],
    // The chances of the next strike live here and on the pickaxe; the full table is in the wiki.
    ["#mine-button", element => lines(off(element, t("You cannot strike now.") + " " + own(element) + ".", "Strike the rock. After each strike the miner rests before the next one. Key: M."),
      t("Empty strike: {0} of strikes.", share(rules.emptyChance(data, state.equipped) * 100)) + " " + t("Rest: {0}.", clock(rules.mineSeconds(data, state.equipped) * 1000)),
      t("Of the finds:") + " " + rarityShares(chancesByRarity(state.equipped, rules.activeTip(state, data))),
      fittedTip(), t("Bag: {0} of {1}.", state.items.filter(item => !item.protected).length, rules.bags.general))],
    ["#player-pick, #wardrobe-tool", () => lines(toolTip(state.equipped), fittedTip())],
    ["[data-specimen]", element => { const item = state.items.find(piece => String(piece.id) === element.dataset.specimen); return item && mineralTip(item.mineral, item); }],
    ["#find-sprite", () => chosenTip()],
    [".journal-slot[data-mineral]", element => mineralTip(element.dataset.mineral)],
    [".journal-entry[data-discovered=false]", element => lines(t("Not found yet") + " · " + t(element.dataset.rarity), rarityFacts(element.dataset.rarity))],
    ["#find-rarity, #journal-rarity, .rarity, .discovery-tier, [data-rarity]:is(span, small, b)", element => {
      const tier = element.closest("[data-rarity]")?.dataset.rarity;
      return rarityOrder.includes(tier) ? lines(t(tier), rarityFacts(tier), t(rarity)) : t(rarity);
    }],
    ["[data-stock-pigment], [data-inspect-recipe], #pigments button, .activity-component, .activity-stock-pot, #palette-list > li", element => pigmentTip(pigmentOf(element))],
    ["#tool-list .work-row", element => toolTip(element.querySelector("[data-tool]").dataset.tool)],
    ["#shop-list button[data-piece]", element => {
      const goods = shopGoods(shopSlot), entry = shopStock(shopSlot).find(item => item.id === element.dataset.piece);
      if (!entry) return null;
      return lines(goods === "tools" ? [toolTip(entry.id), entry.blocked && t("Requires {0}", data.tools[entry.tool.requires].name)]
        : [t(entry.name) + (entry.owned ? " · " + t("Yours.") : " · " + t("{0} coins", entry.coins)), t("Grade: {0}", t(shopGrade(entry))), entry.have && t("You have {0}", entry.have), ...shopNote(goods, entry).map(line => t(line))],
        !entry.owned && state.coins < entry.coins && t("{0} more coins needed", entry.coins - state.coins));
    }],
    ["[data-track-mission]", element => missionTip(element.dataset.trackMission)],
    ["#rail-next", () => {
      const next = Object.keys(data.tools).find(id => !state.owned.includes(id) && (!data.tools[id].requires || state.owned.includes(data.tools[id].requires)));
      return next ? lines(t("Next pickaxe:") + " " + toolTip(next)) : t("Price of the next pickaxe on the ladder.");
    }],
    // ----- the short panel (one third of the window, or only the bar) shows the same things under its own names -----
    ['[data-quick-key^="piece-"]', element => { const item = state.items.find(piece => "piece-" + piece.id === element.dataset.quickKey); return item && mineralTip(item.mineral, item); }],
    ['[data-quick-key^="journal-"]', element => mineralTip(element.dataset.quickKey.slice(8))],
    ['[data-quick-key^="source-"]', element => lines(pigmentTip(element.dataset.quickKey.slice(7)), t("See where this ingredient comes from."))],
    ['[data-quick-key^="ink-"]', element => pigmentTip(element.dataset.quickKey.slice(4))],
    [".panq-specimen-name", () => lines(chosenTip(), t("Open the full sheet of this specimen."))],
    [".panq-icon.purity-art:not(button *), .panq-specimen-meta", () => chosenTip()],
    [".panq-detail", () => { const slot = document.querySelector('[data-quick-key^="journal-"][aria-pressed=true]'); return slot && mineralTip(slot.dataset.quickKey.slice(8)); }],
    ["[data-quick-key=catalogue]", "Open this species in the Collection."],
    [".panq-locked", "Not found yet"],
    ["[data-quick-key=mix]", element => off(element, "An ingredient is missing.", "Mix: the ingredients are used up and the new colour goes to your stock.")],
    [".panq-formula", () => pigmentTip(StridePanoramaQuick.recipe())],
    ["[data-quick-key=claim]", "Take the reward."],
    ["[data-quick-key=objective]", "Go to the page where this goal is done."],
    [".panq-objective", () => missionTip(StridePanoramaQuick.mission())],
    ['[data-quick-key^="scope-"]', "Switch between the community mural and your personal mural."],
    ["[data-quick-key=mural-grid]", "The mural. Click a pixel to choose it; arrow keys move, Enter paints."],
    [".panq-mural-guide", "Show, on each empty pixel, the colour it asks for."],
    ["[data-quick-key=paint]", element => off(element, "Choose a pixel and have its pigment in stock to paint.", "Paint the chosen pixel. It uses one unit of the pigment.")],
    ["[data-quick-key=supply]", "See where this pigment comes from."],
    [".panq-paint-choice", () => pigmentTip(selectedPigment)],
    // ----- top bar -----
    ["#profile-meter, #profile-xp, #panorama-player-meter, #panorama-player-xp, #rank-progress, #level-strip", level],
    ["#profile-level, #panorama-player-level", "Your level. It opens hair and beard styles, and it never goes down."],
    ["#panorama-player-toggle", "Your miner. Click to open the player card."],
    [".play-nav a[data-soon]", element => place(element) + " " + t("It needs player accounts and a shared server.")],
    ["#panorama-mode a[data-home-mode=play]", "Play: the game fills the window."],
    ["#coins, #rail-coins, #shop-coins, #gear-coins", coins],
    ["#panorama-menu > summary", "Options: language, sound, animations, the M key, stream overlay, guide and your save."],
    ["#cloud-signin", "Sign in with Twitch to keep your progress on any device."],
    ["#panorama-menu a[data-guide]", "The game guide. Opens in a new tab."],
    ["#language-switch", "Change the language of the game."],
    ["#panorama-menu a[href='overlay.html']", "A page for OBS: it shows your finds and the mural on stream. Opens in a new tab."],
    ["#shortcut-toggle", "The M key strikes the rock. Turn it off if it gets in the way of typing."],
    ["#export-save", "Download your progress as a file, to keep it or move it to another browser."],
    ["#import-save", "Load progress from a file. It replaces what is here now."],
    ["#reset-button", "Start again from nothing. Your progress is erased; export it first to keep it."],
    // ----- the drawer and its bar -----
    ["#panorama-grip", "Drag up or down, or click, to change the height of the panel."],
    ["[data-panorama-height=bar]", "Close the panel: only this bar stays."],
    ["[data-panorama-height=third]", "Open the panel to one third of the window."],
    ["[data-panorama-height=full]", "Open the panel over the whole window."],
    ["#panorama-summary", "What is waiting for you: a full bag, a reward to claim, a recipe ready."],
    ["#rail-objective, #overlook-objective", element => lines(missionTip(element.dataset.objective), t("Your next goal. Click to see it in Missions."))],
    ["#player-pick, #wardrobe-tool", "The pickaxe in your hand, and the tip on it with how many are left."],
    ["#player-species, #journal-progress, #journal-meter", "Mineral species you have found, out of all that exist."],
    ["#panorama-portrait, #profile-avatar", "Your character. Change it in the character editor."],
    // ----- inventory and the find sheet -----
    ["#inventory-tab-minerals", "The specimens you carry: the general bag and the special pouch."],
    ["#inventory-tab-pigments", "Pigments, made by crushing minerals. They paint murals and dye clothes."],
    ["#inventory-tab-materials", "Materials, such as Diamond Powder for the high-gloss finish."],
    ["#special-count", "Pieces in the special pouch, out of the ones it holds. Nothing in it is ever sold or crushed."],
    ["#collection-count", "Pieces in the general bag, out of the ones it holds. A full bag stops the mining."],
    [".bag-sort", "The order of the general bag."],
    ["#sell-common-button, .panq-sell-common", element => off(element, "Nothing Common or Uncommon to sell.", "Sell every Common and Uncommon specimen of the general bag. Rare and better pieces stay. It asks first.")],
    ["#sell-all-button", element => off(element, "The general bag is empty.", "Sell everything in the general bag. The special pouch is not touched. It asks first.")],
    ["#find-rarity, .rarity, .discovery-tier, [data-rarity]:is(span, small, b)", rarity],
    ["#find-weight", "Weight of this specimen. A heavy one gives two pigments when crushed."],
    [".find-purity-group, .panq-purity, #journal-purity-meter", "Purity, from 0 to 100%. A purer specimen sells for more."],
    ["#find-state", "Raw, as it came out of the rock, or polished."],
    ["#find-output", "What crushing this specimen gives."],
    ["#polish-button, [data-quick-key=polish]", element => lines(off(element, "Polishing costs coins you do not have, or this piece is already polished.", "Polish: pay to make a collector's piece. A polished specimen can no longer be crushed or sold for coins."), chosenTip())],
    ["#crush-button, [data-quick-key=crush]", element => lines(off(element, "This specimen cannot be crushed.", "Crush into pigment. The specimen is used up."), chosenTip())],
    ["#sell-button, [data-quick-key=sell]", element => lines(off(element, "This specimen cannot be sold for coins.", "Sell this specimen for the coins shown."), chosenTip())],
    ["#move-button, [data-quick-key=move]", element => off(element, "The general bag is full.", "Move between the general bag and the special pouch.")],
    [".panq-pill", "Show this part of what you carry."],
    [".panq-specimen-name", "Open the full sheet of this specimen."],
    [".panq-decision", element => off(element, "Not possible now: the button says why.", "Do this with the chosen specimen.")],
    [".purity-art:not(button *, a *), #find-sprite", "The specimen. A purer one shines more."],
    ["#finish-button", "Spend Diamond Powder for a high-gloss finish on this polished specimen."],
    ["#show-latest-find", "Go back to the specimen you found last."],
    ["#find-more > summary", "Your records for this species."],
    ["#find-best, .journal-records > div:first-child", "The purest specimen of this species you ever found."],
    ["#find-heaviest, .journal-records > div", "The heaviest specimen of this species you ever found."],
    // ----- collection -----
    ["label:has(#journal-query)", "Find a species by its name or its catalogue number."],
    ["label:has(#journal-discovered)", "Show only the species you have found."],
    [".journal-form", "See this species raw or polished. The polished form shows once you have polished one."],
    ["#tool-list button", element => off(element, own(element) === t("Equipped") ? "This pickaxe is in your hand." : "You cannot buy it yet: the row says what is missing.",
      own(element) === t("Equip") ? "Take this pickaxe in your hand." : "Buy this pickaxe. It goes straight into your hand.")],
    ["#tool-list .work-row", "A pickaxe. A better one finds rarer minerals a little more often and misses less. Its figures are compared with the pickaxe in your hand."],
    // ----- missions, contracts, expedition -----
    ["#view-all-missions", "Show every mission, also the ones already claimed."],
    [".activity-goto", "Go to the page where this goal is done."],
    [".contract-done", "This contract is delivered and paid."],
    [".activity-gauge", "How far this goal is."],
    [".activity-mission-icon:not(button *)", "The kind of goal."],
    [".activity-reward button", element => off(element, "Not ready: finish the goal first.", "Take the reward.")],
    [".activity-mission-list > button", "A mission. Click to see its goal and its reward."],
    ["#mission-list button, #contract-list button, .mission-list button", element => off(element, "Not ready: finish the goal first.", "Take the reward.")],
    ["#mission-list > *, .mission-list > *", "A mission: a goal and the coins it pays."],
    ["#contract-list > *", "A guild contract: what to deliver and what it pays."],
    ["#guild-expedition .trip-card button", element => off(element, "Not available now: the text above or the lock says why.", "Go to the entrance. Nothing starts until you set off.")],
    [".trip-risk", "The chance of a rockfall. It takes half the colour of the trip, never something you own."],
    [".diary-row", "Go to what this line speaks of."],
    ["#diary-export", "Save the lines on this page's filters as a spreadsheet file."],
    // ----- murals -----
    ["label:has(#mural-guide-toggle)", "Show, on each empty pixel, the colour it asks for."],
    ["label:has(#mural-zoom)", "Draw the mural larger, to aim at one pixel."],
    ["#mural-canvas", "The mural. Click a pixel to choose it; arrow keys move, Enter paints."],
    ["#paint-button", element => off(element, "Choose a pixel and have its pigment in stock to paint.", "Paint the chosen pixel. It uses one unit of the pigment.")],
    ["#find-pigment", "See where this pigment comes from."],
    ["#wash-brush", "Clean the brush to change colour."],
    ["#equip-mural", "Use this finished mural as your character's background."],
    ["#next-personal-mural", "Start a new personal mural. The finished one is kept."],
    ["#pigments > *", "A colour this mural needs: pixels left to paint, and how much you have."],
    ["#overlook-mural-reference", "The finished picture, for reference."],
    ["#mural-status", "How much of the mural is painted."],
    ["#activity-guild-tools > summary", "Settings of the community mural, for whoever runs the community."],
    ["#community-studio .guild-controls label:nth-of-type(2):has(select)", "The mural this community paints now. Each mural keeps its own progress."],
    ["#community-studio label:has(select)", "The community whose mural you see and paint."],
    ["#community-studio summary", "Open this part of the community settings."],
    ["#community-studio label:has(input)", "Fill this in before pressing the button beside it."],
    ["#community-studio button", "Does what the button says, for the community chosen above."],
    [".coming-plate .sk-chip", "This page waits for player accounts and a shared server."],
    // ----- workshop -----
    ["label:has(#recipe-query)", "Filter the recipes by the name of a colour or of an ingredient."],
    ["label:has(#recipe-ready)", "Show only the recipes you can mix now."],
    ["#recipe-list > *", "A recipe. Click to see its ingredients and mix it."],
    [".activity-component button", "See where this ingredient comes from."],
    [".activity-mix-actions button, #panorama-recipe-focus button", element => off(element, "An ingredient is missing.", "Mix: the ingredients are used up and the new colour goes to your stock.")],
    ["#activity-stock-rack > *, #pigment-stock > *, #material-stock > *", "In stock. Click for details."],
    ["#palette-book > summary", "Every colour of the game and where it comes from."],
    ["label:has(#palette-query), label:has(#palette-source)", "Filter the colour catalogue."],
    ["#palette-list > *", "A colour: mined, or mixed from others."],
    [".list-pages button", "Another page of this list."],
    // ----- character editor and shop -----
    ["label:has(#character-name)", "The name other players see. Up to 24 characters."],
    [".background-picker", "What stands behind your character. A finished personal mural can be used."],
    ["#wardrobe-tabs button", "A part of the character. Click to see its pieces."],
    ["#piece-gallery button", element => element.hasAttribute("data-locked")
      ? t("Locked. You can try it on; the line under the list says how to get it.") : t("Yours. Click to wear it.")],
    ["#wardrobe-colours button", element => lines(pigmentTip(element.dataset.dye) ?? label(element), t(element.hasAttribute("data-locked") ? "You do not have this pigment yet." : "A new colour costs one unit of the pigment, once."))],
    ["#buy-piece", element => off(element, "You need more coins for this piece.", "Buy this piece. It is yours for good.")],
    ["#save-outfit", element => off(element, "Nothing to save, or a piece is still locked: the line beside says which.", "Keep this look.")],
    ["#cancel-outfit", "Leave without keeping the changes."],
    ["#outfit-preview, #shop-preview", "A preview. Nothing changes until you save or buy."],
    ["#shop-tabs button", "A shelf of the shop."],
    ["#shop-list button", element => t(element.hasAttribute("data-owned") ? "Yours already." : element.hasAttribute("data-locked") ? "Not for you yet: the panel on the right says what it asks for."
      : element.hasAttribute("data-short") ? "You need more coins for this." : "Click to see it; the button on the right buys it.")],
    ["#shop-buy", element => off(element, "You cannot buy it yet: the button says what is missing.", "Buy with your coins.")],
    ["#shop-use", "Only one kind of tip is on the pickaxe. Each find uses one up."],
    ["#shop-count", "How much of this shelf is yours."],
    ["#shop-art", "What you are looking at."],
    // ----- stream -----
    ["#expand-stream-chat", "Give the chat more room."],
    ["#standalone-chat", "Open the chat on Twitch, in a new tab."],
    // ----- anything else that leads somewhere -----
    ["a[data-guide]", "Opens the game guide in a new tab."],
    ["a[href*='#']", place],
    // A row of figures answers with the tooltip of its value.
    ["dl > div", element => { const value = element.querySelector("dd"); return value && globalThis.StrideTooltips.textFor(value); }],
  ];

  const tip = document.createElement("div");
  tip.id = "sk-tooltip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(tip);

  function textFor(start) {
    for (let element = start; element && element !== document.body; element = element.parentElement) {
      if (element === tip) return null;
      // A native title would show a second, unstyled tooltip late: its text is kept aside and the attribute goes.
      if (element.title) { element.dataset.tipTitle = element.title; element.removeAttribute("title"); }
      if (element.dataset.tip) return { element, text: element.dataset.tip };
      const rule = tipRules.find(([selector]) => element.matches(selector));
      const text = rule && (typeof rule[1] === "function" ? rule[1](element) : t(rule[1])) || element.dataset.tipTitle;
      if (text) return { element, text };
    }
    return null;
  }

  let shown = null, timer = 0, lastHidden = 0;
  function place_(element) {
    const box = element.getBoundingClientRect(), gap = 8;
    tip.style.left = tip.style.top = "0px";
    const size = tip.getBoundingClientRect();
    const left = Math.min(Math.max(8, box.left + box.width / 2 - size.width / 2), innerWidth - size.width - 8);
    const below = box.bottom + gap + size.height <= innerHeight - 8;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(below ? box.bottom + gap : Math.max(8, box.top - gap - size.height)) + "px";
  }
  function show(found) {
    clearTimeout(timer);
    // The open player card is right under the portrait: a tooltip there would cover it.
    if (!found.element.isConnected || found.element.closest("#panorama-player-toggle[aria-expanded=true]")) return;
    shown = found.element;
    tip.replaceChildren(...inkBlock(found.text.split("\n"), true));      // the first line is the name: it keeps its one gold
    tip.toggleAttribute("data-rich", found.text.includes("\n"));
    tip.hidden = false;
    place_(found.element);
  }
  function hide() {
    clearTimeout(timer);
    if (shown) lastHidden = performance.now();
    shown = null;
    tip.hidden = true;
  }
  // Exposed for the coverage check in the tests: what would this element say?
  globalThis.StrideTooltips = { textFor: element => textFor(element)?.text ?? null, hide };

  document.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    const found = textFor(event.target);
    if (!found) return hide();
    if (found.element === shown) return;
    clearTimeout(timer);
    // The first tooltip waits a moment; moving on to a neighbour shows the next at once.
    const wait = performance.now() - lastHidden < 400 || shown ? 60 : 450;
    if (shown) { shown = null; tip.hidden = true; lastHidden = performance.now(); }
    timer = setTimeout(() => show(found), wait);
  });
  document.addEventListener("pointerout", event => { if (!event.relatedTarget) hide(); });
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("scroll", hide, true);
  document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); else if (!["Shift", "Control", "Alt", "Meta"].includes(event.key) && shown && !shown.matches(":focus-visible")) hide(); });
  // The keyboard gets the same help: the tooltip of the focused control, when focus is shown.
  document.addEventListener("focusin", event => {
    const found = event.target.matches?.(":focus-visible") && textFor(event.target);
    if (found) show(found); else hide();
  });
  document.addEventListener("focusout", hide);
  // A control that disappears or changes under the pointer takes its tooltip with it.
  new MutationObserver(() => { if (shown && (!shown.isConnected || !shown.getClientRects().length)) hide(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
})();
