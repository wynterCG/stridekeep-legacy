"use strict";

globalThis.StrideRules = (() => {
  const metrics = ["mined", "strikes", "polished", "sold", "mixed", "painted"];   // strikes include the empty ones; mined are finds
  const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
    Number.isSafeInteger(value) && value >= min && value <= max;
  const count = (map, key) => map[key] ?? 0;
  const known = (map, key) => Object.hasOwn(map, key);
  const record = (value) => value && typeof value === "object" && !Array.isArray(value);
  const t = globalThis.StrideLocale?.t ?? ((message, ...values) => typeof message === "string" ? message : String.raw(message, ...values));
  const fail = (message) => { throw new Error(t(message)); };
  const hasStock = (state, ingredients) =>
    Object.entries(ingredients).every(([id, parts]) => count(state.pigments, id) >= parts);
  // The wardrobe: ids match the layer files built by art/character-pixel/wardrobe.
  const styles = {
    skin: ["Porcelain", "Ochre", "Umber", "Ebony"],
    hair: ["Crop", "Curls", "Long braid", "wavy-bob", "long-straight", "ponytail", "bun", "pigtails", "twin-braids", "undercut", "spiky", "bowl", "dreads"],
    face: ["Clean-shaven", "Freckles", "Beard", "moustache", "goatee", "long-beard", "sideburns"],
    head: ["base", "sunny", "keen", "veteran", "dimple", "stout", "quiet", "grin", "wink", "sleepy", "surprised", "stern", "scar", "rosy", "smirk", "big-nose", "lashes", "tired", "elder"],
    jacket: ["Field jacket", "Survey coat", "waistcoat", "capelet", "apron", "lace-shirt", "henley", "sailor", "cable-knit", "quilted", "hoodie", "tshirt", "tank", "polo", "flannel", "turtleneck", "cardigan", "raincoat", "lab-coat", "poncho", "tunic", "wrap", "denim", "puffer-vest", "striped", "duster", "leather"],
    hat: ["Bareheaded", "Miner’s cap", "watch-cap", "pith-helmet", "beret", "baker", "trail", "trapper", "peaked", "bowler", "cowboy", "bucket", "fedora", "bandana", "headband", "kepi", "turban", "nightcap", "hood", "hard-hat", "goggles", "straw", "crown"],
    trousers: ["work-pants", "cargo", "corduroy", "knee-patch", "riding", "pinstripe", "joggers", "shorts", "bermudas", "skirt", "long-skirt", "kilt", "leggings", "wide-leg", "harem", "rolled"],
    boots: ["work-boots", "ranger", "steel-toe", "canvas-boots", "buckle", "brogue", "waders", "sandals", "sneakers", "clogs", "riding-boots", "fur-boots", "slippers", "hiking", "moccasins"],
  };
  // How a piece is earned. A piece not listed is free from the start: the starter outfit, the first
  // seven faces, skin and freckles. coins: bought once in the creator; level: reached; mission: claimed;
  // mural: finished; rarity: the first find of that rarity or rarer; expedition: a Guild Expedition finished;
  // mould: turned up by a strike in the mine (the tier follows the amount of cloth: more cloth, rarer mould).
  // The five largest tops stay in the shop: they are the shop skins.
  const unlocks = {
    hair: { "pigtails": { level: 10 }, "twin-braids": { level: 12 }, "undercut": { level: 13 }, "spiky": { level: 15 }, "dreads": { level: 17 }, "wavy-bob": { level: 3 }, "ponytail": { level: 4 }, "bowl": { level: 6 }, "bun": { level: 7 }, "long-straight": { level: 9 } },
    face: { "goatee": { level: 11 }, "sideburns": { level: 14 }, "long-beard": { level: 19 }, "Beard": { level: 5 }, "moustache": { level: 8 } },
    hat: { "cowboy": { coins: 130 }, "bucket": { coins: 180 }, "fedora": { coins: 180 }, "bandana": { coins: 250 }, "headband": { mould: "Common" }, "kepi": { coins: 350 }, "nightcap": { coins: 350 }, "watch-cap": { coins: 40 }, "baker": { coins: 40 }, "hood": { mould: "Uncommon" }, "trail": { coins: 60 }, "trapper": { coins: 60 }, "peaked": { coins: 90 }, "bowler": { coins: 90 }, "goggles": { mission: "first-pigment" }, "hard-hat": { mission: "routes" }, "pith-helmet": { expedition: true }, "beret": { mural: "community" }, "crown": { rarity: "Artifact" }, "straw": { rarity: "Exceptional" }, "turban": { rarity: "Mythic" } },
    jacket: { "hoodie": { coins: 130 }, "tank": { mould: "Common" }, "polo": { mould: "Uncommon" }, "flannel": { mould: "Rare" }, "turtleneck": { mould: "Rare" }, "cardigan": { mould: "Rare" }, "raincoat": { coins: 250 }, "tunic": { mould: "Uncommon" }, "wrap": { mould: "Rare" }, "denim": { coins: 350 }, "puffer-vest": { mould: "Uncommon" }, "Survey coat": { coins: 40 }, "waistcoat": { mould: "Common" }, "capelet": { mould: "Common" }, "striped": { mould: "Uncommon" }, "duster": { coins: 500 }, "lace-shirt": { mould: "Rare" }, "henley": { mould: "Rare" }, "sailor": { mould: "Uncommon" }, "cable-knit": { mould: "Rare" }, "quilted": { mould: "Rare" }, "lab-coat": { mission: "polish" }, "apron": { mission: "first-pixel" }, "poncho": { mural: "personal" }, "leather": { rarity: "Legendary" } },
    trousers: { "bermudas": { mould: "Common" }, "skirt": { mould: "Uncommon" }, "long-skirt": { mould: "Uncommon" }, "kilt": { mould: "Common" }, "leggings": { mould: "Common" }, "wide-leg": { mould: "Uncommon" }, "harem": { mould: "Uncommon" }, "cargo": { mould: "Common" }, "corduroy": { mould: "Common" }, "rolled": { mould: "Common" }, "knee-patch": { mould: "Common" }, "riding": { mould: "Common" }, "pinstripe": { mould: "Common" }, "joggers": { mould: "Common" } },
    boots: { "waders": { coins: 130 }, "sandals": { coins: 180 }, "sneakers": { coins: 180 }, "clogs": { coins: 250 }, "slippers": { coins: 350 }, "hiking": { coins: 350 }, "ranger": { coins: 40 }, "steel-toe": { coins: 40 }, "moccasins": { coins: 500 }, "canvas-boots": { coins: 60 }, "buckle": { coins: 90 }, "brogue": { coins: 90 }, "riding-boots": { rarity: "Rare" }, "fur-boots": { rarity: "Very Rare" } },
    head: { "wink": { level: 2 }, "scar": { level: 16 }, "stern": { level: 18 }, "elder": { level: 20 }, "grin": { coins: 60 }, "sleepy": { coins: 90 }, "surprised": { coins: 130 }, "rosy": { coins: 180 }, "smirk": { coins: 250 }, "big-nose": { coins: 250 }, "lashes": { coins: 350 }, "tired": { coins: 350 } },
  };
  const rarities = ["Common", "Uncommon", "Rare", "Very Rare", "Exceptional", "Legendary", "Mythic", "Artifact"];
  const pieceKey = (slot, piece) => slot + ":" + piece;
  // Moulds: every strike has a small chance of one, on top of the mineral; after `pity` strikes without, the next gives one.
  // A mould the player already has is sold on the spot.
  const mouldChance = 0.015, mouldPity = 100;
  const mouldWeights = { Common: 55, Uncommon: 30, Rare: 15 }, spareMouldCoins = { Common: 25, Uncommon: 50, Rare: 75 };
  const moulds = Object.entries(unlocks).flatMap(([slot, pieces]) => Object.entries(pieces).filter(([, rule]) => rule.mould)
    .map(([piece, rule]) => ({ slot, piece, tier: rule.mould })));
  for (const mould of moulds) mould.weight = mouldWeights[mould.tier] / moulds.filter(other => other.tier === mould.tier).length;
  // Painted pieces. A design is the pixels a player painted on a piece, as runs along the rows of the 144 × 192 figure:
  // { runs: { pigment: [start, length, ...] }, paid: { pigment: units already spent } }.
  // The 64 colours of the base palette (Resurrect 64, by Kerrie Lake) paint for free; any other colour costs one unit of its pigment for every 16 pixels.
  const figurePixels = 144 * 192, pixelsPerUnit = 16;
  const paintSlots = ["jacket", "trousers", "hat", "scarf"];
  const freeColours = new Set(("2e222f 3e3546 625565 966c6c ab947a 694f62 7f708a 9babb2 c7dcd0 ffffff 6e2727 b33831 ea4f36 f57d4a ae2334 e83b3b " +
    "fb6b1d f79617 f9c22b 7a3045 9e4539 cd683d e6904e fbb954 4c3e24 676633 a2a947 d5e04b fbff86 165a4c 239063 1ebc73 " +
    "91db69 cddf6c 313638 374e4a 547e64 92a984 b2ba90 0b5e65 0b8a8f 0eaf9b 30e1b9 8ff8e2 323353 484a77 4d65b4 4d9be6 " +
    "8fd3ff 45293f 6b3e75 905ea9 a884f3 eaaded 753c54 a24b6f cf657f ed8099 831c5d c32454 f04f78 f68181 fca790 fdcbb0").split(" "));
  // Two bags. Finds land in the general one; the special pouch is smaller and keeps a specimen out of
  // sales, crushing and pickaxe tips (the save marks those pieces `protected`). A save from before the
  // limits may hold more: nothing is taken away, but mining waits until the general bag has room.
  const bags = { general: 20, special: 6 };
  const inBag = (state, special) => state.items.filter(item => Boolean(item.protected) === special).length;
  const undyed = "undyed";
  const fittedSlots = ["head", "trousers", "boots"];
  // Hats are drawn in their own colours, together with the hair under them; the hair is what the player dyes.
  const dyeableHats = [];
  const dyeableTrousers = styles.trousers.filter(id => id !== "work-pants");
  const validPigment = (id, data) => typeof id === "string" && known(data.pigments, id);
  // The local crew only exchanges the four pigments used by its starter mural.
  const crewOffers = {
    "iron-red": "limestone-cream", "limestone-cream": "iron-black",
    "iron-black": "yellow-ochre", "yellow-ochre": "iron-red",
  };
  const copperwingNeeds = {
    "chalk-white": 6, "malachite-green": 8, "azurite-blue": 2,
    "iron-red": 6, mintwash: 4, "slate-shadow": 4,
  };
  const personalIds = /^personal-([1-9]\d*)-(.+)$/;
  const personalSeedPattern = /^[0-9a-f]{16}$/;
  const validSeed = (seed) => typeof seed === "string" && personalSeedPattern.test(seed);
  const hexWord = (value) => value.toString(16).padStart(8, "0");
  const defaultWeightRange = [35, 105];
  const doubleYieldWeight = 220;
  const diamondPowder = "diamond-powder";
  const highGloss = "high-gloss";

  const freePaint = (data, id) => freeColours.has(data.pigments[id]?.color?.slice(1).toLowerCase());
  // A colour can be painted with once the player has met it: found its mineral, holds or held its pigment, or knows its recipe.
  function colourFound(state, data, id) {
    return count(state.pigments, id) > 0 || state.scarfDyes.includes(id) || state.recipeBook.includes(id) ||
      Object.keys(state.records).some(mineral => data.minerals[mineral]?.pigment === id);
  }
  // The pixels each pigment covers in a set of runs, or null when the runs are not a valid drawing.
  function paintedPixels(runs, data) {
    if (!record(runs)) return null;
    const seen = new Uint8Array(figurePixels), totals = {};
    for (const [id, list] of Object.entries(runs)) {
      if (!validPigment(id, data) || !Array.isArray(list) || !list.length || list.length % 2) return null;
      totals[id] = 0;
      for (let at = 0; at < list.length; at += 2) {
        const start = list[at], length = list[at + 1];
        if (!integer(start, 0, figurePixels - 1) || !integer(length, 1, figurePixels - start)) return null;
        for (let pixel = start; pixel < start + length; pixel++) { if (seen[pixel]) return null; seen[pixel] = 1; }
        totals[id] += length;
      }
    }
    return totals;
  }
  // What saving these runs on a piece would cost now: units of each special pigment beyond what the piece already paid for.
  function paintCost(state, data, key, runs) {
    const totals = paintedPixels(runs, data);
    if (!totals) return null;
    const paid = state.designs?.[key]?.paid ?? {};
    return Object.fromEntries(Object.entries(totals).filter(([id]) => !freePaint(data, id))
      .map(([id, pixels]) => [id, Math.max(0, Math.ceil(pixels / pixelsPerUnit) - count(paid, id))]).filter(([, units]) => units));
  }
  // The lowest rarity among the minerals that give a pigment; a mixed colour has none.
  function pigmentRarity(data, id) {
    const found = Object.values(data.minerals).filter(mineral => mineral.pigment === id).map(mineral => rarities.indexOf(mineral.rarity));
    return found.length ? rarities[Math.min(...found)] : null;
  }
  // The grade of a painted piece: the highest rarity that at least a tenth of its cloth reaches. Free colours never raise it.
  function designGrade(data, runs, cloth) {
    const totals = paintedPixels(runs, data) ?? {}, reach = rarities.map(() => 0);
    for (const [id, pixels] of Object.entries(totals)) {
      const tier = freePaint(data, id) ? -1 : rarities.indexOf(pigmentRarity(data, id));
      for (let at = 0; at <= tier; at++) reach[at] += pixels;
    }
    for (let at = rarities.length - 1; at >= 0; at--) if (cloth > 0 && reach[at] >= cloth / 10) return rarities[at];
    return null;
  }
  function ownsPiece(state, data, slot, piece) {
    return slot === "scarf" ? piece === "scarf" : paintSlots.includes(slot) && styles[slot].includes(piece) && !pieceLock(state, data, slot, piece);
  }

  function newOutfitDyes(state, look) {
    const colours = [look.cloth, look.scarf, look.hairDye];
    if (dyeableHats.includes(look.hat)) colours.push(look.hatDye);
    if (dyeableTrousers.includes(look.trousers ?? state.character?.trousers)) colours.push(look.trouserDye);
    return [...new Set(colours.filter(id =>
      typeof id === "string" && id !== undyed && id !== "none" && !state.scarfDyes.includes(id)))];
  }

  function garmentDyes(owned, saved, items) {
    return Object.fromEntries(items.filter(item => owned.includes(saved?.[item])).map(item => [item, saved[item]]));
  }

  function outfitDyeMaps(owned, saved) {
    return {
      clothDyes: { "Field jacket": undyed, "Survey coat": undyed, ...garmentDyes(owned, saved?.clothDyes, styles.jacket) },
      hatDyes: garmentDyes(owned, saved?.hatDyes, dyeableHats),
      trouserDyes: garmentDyes(owned, saved?.trouserDyes, dyeableTrousers),
      hairDye: owned.includes(saved?.hairDye) ? saved.hairDye : undyed,
    };
  }

  function fittedDefaults(look, previous) {
    if (!record(look)) return null;
    const defaults = Object.fromEntries(fittedSlots.map(slot => [slot, previous?.[slot] ?? styles[slot][0]]));
    return { ...defaults, ...look };
  }

  function validLook(look, data) {
    return look && typeof look.name === "string" && look.name.trim().length > 0 && look.name.length <= 24 &&
      Object.entries(styles).every(([slot, options]) => options.includes(look[slot])) &&
      (look.scarf === undyed || look.scarf === "none" || validPigment(look.scarf, data));
  }

  function create(data, { seed } = {}) {
    const state = {
      version: 3, coins: 0, equipped: "starter", owned: ["starter"], nextId: 1,
      tips: {}, tip: null,
      route: data.mine.id, mineReadyAt: 0, mining: null, expedition: null, trip: null,
      items: [], latest: null, records: {}, visits: {}, pigments: {}, materials: {}, painted: {}, claimed: [], contracts: [],
      muralId: data.mural.id, filledPixels: {},
      contests: { taken: [], wins: 0 }, personalHistory: {}, personalSeed: validSeed(seed) ? seed : newPersonalSeed(), recipeBook: [], lessonUnlocks: [],
      character: null, scarfDyes: [], background: "plain", wardrobe: [], designs: {}, mouldDry: 0,
      stats: Object.fromEntries(metrics.map((metric) => [metric, 0])),
    };
    state.personal = assignPersonalMural(state, data);
    return state;
  }

  function restore(raw, data, fallback) {
    try {
      let saved = JSON.parse(raw);
      if (saved?.version === 1) {
        const { trip, ...previous } = saved;
        saved = { ...previous, version: 2, mineReadyAt: 0, mining: trip, expedition: null };
      }
      if (saved?.version === 2 || saved?.version === 3) {
        if (!Object.hasOwn(saved, "mineReadyAt")) saved.mineReadyAt = 0;
        if (!Object.hasOwn(saved, "contracts")) saved.contracts = [];
        if (!Object.hasOwn(saved, "materials")) saved.materials = {};
      }
      if (record(saved?.stats) && !integer(saved.stats.strikes) && integer(saved.stats.mined)) saved.stats.strikes = saved.stats.mined;   // before empty strikes, every strike was a find
      const validItem = (item) => item && known(data.minerals, item.mineral) &&
        integer(item.purity, 0, 10000) && integer(item.weight, 1) && typeof item.polished === "boolean";
      const validCounts = (map, keys) => record(map) && Object.entries(map).every(([key, value]) => known(keys, key) && integer(value));
      const mineHistory = Object.fromEntries([data.mine.id, ...data.mine.legacyRoutes].map(id => [id, true]));
      // An id the data no longer knows (a renamed mineral, a removed pickaxe) drops that entry; the rest of the save is kept.
      if (record(saved)) {
        if (Array.isArray(saved.items)) {
          // A piece with a bad or repeated id is dropped, and the id counter moves past the rest: one bad piece never costs the save.
          const seen = new Set();
          saved.items = saved.items.filter((item) => validItem(item) && integer(item.id, 1) && !seen.has(item.id) && seen.add(item.id));
          if (integer(saved.nextId, 1)) saved.nextId = Math.max(saved.nextId, ...saved.items.map((item) => item.id + 1));
        }
        if (Array.isArray(saved.owned)) {
          saved.owned = saved.owned.filter((id) => known(data.tools, id));
          if (!saved.owned.includes("starter")) saved.owned.unshift("starter");
          if (!saved.owned.includes(saved.equipped)) saved.equipped = saved.owned.at(-1);
        }
        if (Array.isArray(saved.claimed)) saved.claimed = saved.claimed.filter((id) => known(data.missions, id));
        if (Array.isArray(saved.contracts)) saved.contracts = saved.contracts.filter((id) => known(data.contracts, id));
        for (const [map, keys] of [["pigments", data.pigments], ["materials", data.materials ?? {}], ["records", data.minerals], ["visits", mineHistory]]) {
          if (record(saved[map])) for (const id of Object.keys(saved[map])) if (!known(keys, id)) delete saved[map][id];
        }
        if (saved.mining && !validItem(saved.mining.find)) saved.mining = null;
      }
      if (!saved || ![2, 3].includes(saved.version) || !integer(saved.coins) || !integer(saved.nextId, 1) || !integer(saved.mineReadyAt) ||
          !Array.isArray(saved.owned) || !saved.owned.includes("starter") ||
          !saved.owned.every((id) => known(data.tools, id)) || !saved.owned.includes(saved.equipped) ||
          !known(mineHistory, saved.route) || !Array.isArray(saved.items) ||
          !saved.items.every((item) => validItem(item) && integer(item.id, 1, saved.nextId - 1)) ||
          new Set(saved.items.map((item) => item.id)).size !== saved.items.length ||
          !validCounts(saved.visits, mineHistory) || !validCounts(saved.pigments, data.pigments) ||
          !validCounts(saved.materials, data.materials ?? {}) ||
          !metrics.every((metric) => integer(saved.stats?.[metric])) ||
          !Array.isArray(saved.claimed) || !saved.claimed.every((id) => known(data.missions, id)) ||
          !Array.isArray(saved.contracts) || new Set(saved.contracts).size !== saved.contracts.length ||
          !saved.contracts.every((id) => known(data.contracts, id)) ||
          !record(saved.records) ||
          !Object.entries(saved.records).every(([key, item]) =>
            known(data.minerals, key) && item && integer(item.purity, 0, 10000) && integer(item.weight, 1)) ||
          (saved.mining !== null && !(saved.mining && known(mineHistory, saved.mining.route) &&
            integer(saved.mining.endsAt) && validItem(saved.mining.find)))) return fallback ?? create(data);
      restoreTrip(saved, data);
      saved.contests = { taken: Array.isArray(saved.contests?.taken) ? saved.contests.taken.filter(id => typeof id === "string").slice(-50) : [],
        wins: integer(saved.contests?.wins) ? saved.contests.wins : 0 };
      saved.route = data.mine.id;
      // Tips are newer than the save format: an older save simply has none, and a tip the data dropped is forgotten.
      saved.tips = Object.fromEntries(Object.entries(record(saved.tips) ? saved.tips : {})
        .filter(([id, left]) => known(data.tips ?? {}, id) && integer(left, 1)));
      if (!known(saved.tips, saved.tip)) saved.tip = null;
      saved.recipeBook = Array.isArray(saved.recipeBook)
        ? [...new Set(saved.recipeBook.filter(id => typeof id === "string" && known(data.recipes, id)))] : [];
      for (const item of saved.items) {
        if (item.protected !== true) delete item.protected;
        if (!item.polished || item.finish !== highGloss) delete item.finish;
        const entry = saved.records[item.mineral] ??= { purity: item.purity, weight: item.weight };
        if (item.polished) entry.polished = true;
      }
      if (!Array.isArray(saved.scarfDyes)) saved.scarfDyes = [];
      saved.scarfDyes = [...new Set(saved.scarfDyes.filter((id) => validPigment(id, data)))];
      saved.character = fittedDefaults(saved.character);
      // A piece the wardrobe no longer offers falls back to the plain choice; the character is kept.
      if (record(saved.character)) {
        const plain = { hat: "Bareheaded" };
        for (const [slot, options] of Object.entries(styles)) {
          if (typeof saved.character[slot] === "string" && !options.includes(saved.character[slot])) saved.character[slot] = plain[slot] ?? options[0];
        }
      }
      if (!validLook(saved.character, data)) saved.character = null;
      // A save from before the wardrobe was earned keeps what it wears.
      const earlier = !Array.isArray(saved.wardrobe);
      saved.wardrobe = earlier ? [] : [...new Set(saved.wardrobe.filter(key => typeof key === "string" && unlocks[key.split(":")[0]]?.[key.slice(key.indexOf(":") + 1)]))];
      if (earlier && saved.character) for (const slot of Object.keys(unlocks)) if (unlocks[slot][saved.character[slot]]) saved.wardrobe.push(pieceKey(slot, saved.character[slot]));
      // Moulds and painted pieces are newer than the save format: an older save has none, and a design that no longer reads is dropped.
      if (!integer(saved.mouldDry, 0, mouldPity)) saved.mouldDry = 0;
      saved.designs = Object.fromEntries(Object.entries(record(saved.designs) ? saved.designs : {}).filter(([key, design]) =>
        paintSlots.includes(key.split(":")[0]) && record(design) && paintedPixels(design.runs, data) && record(design.paid) &&
        Object.entries(design.paid).every(([id, units]) => validPigment(id, data) && integer(units, 1)) &&
        (design.grade === undefined || rarities.includes(design.grade))));
      if (saved.character) {
        if (saved.character.scarf !== "none" && !saved.scarfDyes.includes(saved.character.scarf)) saved.character.scarf = undyed;
        Object.assign(saved.character, outfitDyeMaps(saved.scarfDyes, saved.character));
      }
      if (saved.version === 2 && record(saved.painted)) {
        for (const [id, spent] of Object.entries(saved.painted)) {
          if (known(copperwingNeeds, id) && known(data.pigments, id) && integer(spent, 1, copperwingNeeds[id])) {
            saved.pigments[id] = Math.min(Number.MAX_SAFE_INTEGER, count(saved.pigments, id) + spent);
          }
        }
      }
      const board = restoreBoard(data.mural, saved.version === 3 && saved.muralId === data.mural.id ? saved.filledPixels : null);
      saved.version = 3;
      saved.muralId = data.mural.id;
      saved.filledPixels = board.filledPixels;
      saved.painted = board.painted;
      if (!validSeed(saved.personalSeed)) saved.personalSeed = legacyPersonalSeed(saved);
      saved.personalHistory = restorePersonalHistory(saved.personalHistory, data);
      saved.personal = restorePersonalMural(saved.personal, data) ?? assignPersonalMural(saved, data);
      globalThis.StrideCommunity?.restore(saved, data, restoreBoard);
      saved.background = backgroundMural(saved, data)?.id ?? "plain";
      saved.lessonUnlocks = Array.isArray(saved.lessonUnlocks)
        ? [...new Set(saved.lessonUnlocks.filter(key => ["pigment", "recipe", "affordable"].includes(key)))] : [];
      updateLessons(saved, data);
      grantEarned(saved, data);
      return saved;
    } catch {
      return fallback ?? create(data);
    }
  }

  // Expeditions live in `trip`. `expedition` is the slot of the first survey: a finished one still counts for what it unlocked,
  // and it stays readable for a tab that runs the earlier version of the game.
  function restoreTrip(saved, data) {
    const places = data.expedition?.destinations ?? {}, old = saved.expedition, trip = saved.trip;
    const valid = trip && known(places, trip.place) && known(data.expedition.roles, trip.role) && known(data.expedition.conditions, trip.condition) &&
      ["lobby", "active", "claimed"].includes(trip.phase) && integer(trip.readyAt) && integer(trip.leg, 1) && integer(trip.day) &&
      (trip.route === null || known(data.expedition.routes, trip.route)) && Number.isFinite(trip.luck) &&
      (trip.phase !== "claimed" || (integer(trip.haul?.item) && Object.entries(trip.haul.cargo ?? {}).every(([id, units]) => known(data.pigments, id) && integer(units))));
    if (!valid) saved.trip = null;
    if (old?.phase === "complete" && !saved.trip && known(places, "silver-fault")) {
      saved.trip = { place: "silver-fault", role: "scout", phase: "active", readyAt: 0, leg: 1, condition: "steady", route: "safe", luck: 1, day: 0 };
    }
    if (old?.phase !== "claimed") saved.expedition = null;
  }

  // Every destination has a condition, the same for everyone, which turns every six hours.
  const conditionSpan = 6 * 3600 * 1000, dayMs = 24 * 3600 * 1000;
  function tripCondition(data, place, now) {
    const conditions = Object.keys(data.expedition.conditions), turn = Math.floor(now / conditionSpan);
    return { id: conditions[(turn * 3 + Object.keys(data.expedition.destinations).indexOf(place)) % conditions.length], until: (turn + 1) * conditionSpan };
  }

  // What a route offers, worked out in one place for the screen and for the reward.
  function tripOffer(data, { place, role, condition }, route) {
    const way = data.expedition.routes[route], air = data.expedition.conditions[condition];
    return {
      cargo: way.cargo + air.cargo + (role === "hauler" ? 1 : 0),
      hazard: Math.min(1, data.expedition.destinations[place].hazard * way.hazard * air.hazard * (role === "bracer" ? 0.5 : 1)),
    };
  }

  // Where a trip stands now. The crew keeps walking with the game closed, so everything comes from the clock.
  function tripStatus(state, data, now) {
    const trip = state.trip;
    if (!trip || trip.phase === "claimed") return { phase: "none", next: trip && trip.day === Math.floor(now / dayMs) ? (trip.day + 1) * dayMs : 0 };
    if (trip.phase === "lobby") return { phase: "lobby", left: Math.max(0, trip.readyAt - now) };
    const span = trip.leg * 1000, leg = Math.min(3, Math.floor(Math.max(0, now - trip.readyAt) / span)), route = trip.route ?? (leg >= 2 ? "safe" : null);
    return {
      phase: leg === 3 ? "back" : "active", leg, route, left: Math.max(0, trip.readyAt + 3 * span - now), forkLeft: Math.max(0, trip.readyAt + 2 * span - now),
      done: Math.min(1, Math.max(0, now - trip.readyAt) / (3 * span)),
      rockfall: leg >= 2 && trip.luck < tripOffer(data, trip, route).hazard,
    };
  }

  // The colours a place yields, and how many units of each the channel's mural still asks for beyond the player's stock.
  function tripColours(state, data, place) {
    const board = muralBoard(state, data, "community");
    return data.expedition.destinations[place].minerals.map((mineral) => {
      const pigment = data.minerals[mineral].pigment, needs = board && known(board.mural.needs, pigment) ? board.mural.needs[pigment].length : 0;
      return { pigment, mineral, needed: Math.max(0, needs - count(board?.painted ?? {}, pigment) - count(state.pigments, pigment)) };
    });
  }

  function tripCargo(state, data, place, units, random) {
    const colours = tripColours(state, data, place), cargo = {};
    const plain = colours.filter(({ mineral }) => data.minerals[mineral].rarity === "Common");
    for (let unit = 0; unit < units; unit++) {
      const wanted = colours.filter((colour) => colour.needed > 0).sort((a, b) => b.needed - a.needed)[0];
      const colour = wanted ?? plain[Math.floor(random() * plain.length)] ?? colours[0];
      if (wanted) wanted.needed--;
      cargo[colour.pigment] = (cargo[colour.pigment] ?? 0) + 1;
    }
    return cargo;
  }

  function tripMineral(data, place, route, random) {
    const odds = data.expedition.routes[route].odds, members = data.expedition.destinations[place].minerals;
    const tiers = Object.keys(odds).filter((tier) => members.some((id) => data.minerals[id].rarity === tier));
    let pick = random() * tiers.reduce((sum, tier) => sum + odds[tier], 0), found = tiers.at(-1);
    for (const tier of tiers) { pick -= odds[tier]; if (pick < 0) { found = tier; break; } }
    const pool = members.filter((id) => data.minerals[id].rarity === found);
    return pool[Math.floor(random() * pool.length)];
  }

  function rawSalePrice(item, data) {
    const mineral = data.minerals[item.mineral];
    const rarityAnchor = data.specimenPrices[mineral.rarity].raw;
    const speciesFactor = 0.8 + mineral.base / 10;
    const purityFactor = 0.42 + 1.18 * (item.purity / 10000) ** 2;
    // Above 99.00%, fewer possible rolls can match or beat this specimen.
    const matchingOrBetterRolls = 10001 - item.purity;
    const collectorPremium = Math.sqrt(101 / Math.min(101, matchingOrBetterRolls));
    return Math.max(2, Math.round(rarityAnchor * speciesFactor * purityFactor * collectorPremium));
  }

  function polishFee(item, data) {
    const rawValue = rawSalePrice(item, data);
    const rarityPercent = data.specimenPrices[data.minerals[item.mineral].rarity].polishPercent;
    const purityPercent = 8 * item.purity / 10000;
    const grams = item.weight / 10;
    const weightPercent = 24 * grams / (grams + 15);
    const quote = Math.round(rawValue * (rarityPercent + purityPercent + weightPercent) / 100);
    if (rarityPercent > 100) return Math.max(rawValue + 1, quote);
    return Math.max(1, Math.min(Math.floor(rawValue / 2), quote));
  }

  function salePrice(item, data) {
    const raw = rawSalePrice(item, data);
    return item.polished ? raw + Math.floor(polishFee(item, data) / 2) : raw;
  }

  function yieldFrom(item) {
    return item.weight >= doubleYieldWeight ? 2 : 1;
  }

  function crushOutput(item, data) {
    const mineral = data.minerals[item.mineral];
    if (mineral.collectibleOnly) return null;
    const id = mineral.material ?? mineral.pigment;
    const material = Boolean(mineral.material);
    const stock = material ? data.materials : data.pigments;
    return { id, name: stock[id].name, amount: material ? 1 : yieldFrom(item), material };
  }

  function contractSpecimens(state, contract) {
    return state.items.filter((item) => item.mineral === contract.mineral &&
      !(contract.consume && item.protected) &&
      item.polished === (contract.finish === "polished") &&
      item.weight >= (contract.minWeight ?? 0) && item.purity >= (contract.minPurity ?? 0));
  }

  const pixelIndex = ([x, y], mural) => y * mural.gridSize + x;

  function restoreBoard(mural, saved) {
    const filledPixels = {};
    const painted = {};
    if (record(saved)) {
      for (const [id, pixels] of Object.entries(mural.needs)) {
        for (const point of pixels) {
          const index = pixelIndex(point, mural);
          if (saved[index] !== id) continue;
          filledPixels[index] = id;
          painted[id] = count(painted, id) + 1;
        }
      }
    }
    return { mural, filledPixels, painted };
  }

  function expectedPigmentYield(mineral) {
    const [min, max] = mineral.weight ?? defaultWeightRange;
    const heavier = Math.max(0, max - Math.max(min, doubleYieldWeight) + 1);
    return 1 + heavier / (max - min + 1);
  }

  // A tip changes the wheel in one of two ways, and the total stays 100.
  // Colour tip: the minerals it favours come up `factor` times as often, inside their own rarity. Each rarity
  // keeps its share, so the tip changes which mineral is found, never how rare the find is.
  // Rarity tip: one rarity gets `factor` times its share, taken from the rarities below it. Rarer ones do not move.
  const tippedOdds = new WeakMap();
  function miningOdds(data, toolId, tipId) {
    const base = data.mine.odds[toolId];
    const tip = data.tips?.[tipId];
    if (!tip) return base;
    if (!tippedOdds.has(data)) tippedOdds.set(data, new Map());
    const cached = tippedOdds.get(data), key = toolId + " " + tipId;
    if (!cached.has(key)) {
      const rarityOf = id => data.minerals[id].rarity, share = {};
      for (const [id, chance] of Object.entries(base)) share[rarityOf(id)] = (share[rarityOf(id)] ?? 0) + chance;
      let scale;
      if (tip.rarity) {
        const below = rarities.slice(0, rarities.indexOf(tip.rarity)).reduce((sum, rarity) => sum + (share[rarity] ?? 0), 0);
        const lower = (below - (share[tip.rarity] ?? 0) * (tip.factor - 1)) / below;
        scale = id => rarityOf(id) === tip.rarity ? tip.factor : rarities.indexOf(rarityOf(id)) < rarities.indexOf(tip.rarity) ? lower : 1;
      } else {
        const favoured = new Set(tip.minerals), after = {};
        for (const [id, chance] of Object.entries(base)) after[rarityOf(id)] = (after[rarityOf(id)] ?? 0) + chance * (favoured.has(id) ? tip.factor : 1);
        scale = id => after[rarityOf(id)] === share[rarityOf(id)] ? 1 : (favoured.has(id) ? tip.factor : 1) * share[rarityOf(id)] / after[rarityOf(id)];
      }
      // A mineral the tip does not reach keeps its number exactly as it is.
      cached.set(key, Object.fromEntries(Object.entries(base).map(([id, chance]) => [id, scale(id) === 1 ? chance : chance * scale(id)])));
    }
    return cached.get(key);
  }

  // The tip that works on the next strike: fitted, in stock, and the pickaxe in hand is good enough to hold it.
  function activeTip(state, data) {
    const tip = data.tips?.[state.tip];
    return tip && state.tips[state.tip] > 0 && data.tools[state.equipped].tier >= tip.tier ? state.tip : null;
  }

  function rollMineral(data, toolId, random, tipId) {
    const draw = random() * 100;
    const chances = Object.entries(miningOdds(data, toolId, tipId));
    let boundary = 0;
    for (const [id, chance] of chances) {
      boundary += chance;
      if (draw < boundary) return id;
    }
    return chances.at(-1)[0];
  }

  const pigmentCostsByCatalogue = new WeakMap();
  function reachablePigmentCosts(data, toolId) {
    if (!pigmentCostsByCatalogue.has(data)) pigmentCostsByCatalogue.set(data, new Map());
    const cached = pigmentCostsByCatalogue.get(data);
    if (cached.has(toolId)) return cached.get(toolId);
    const yields = new Map();
    for (const [id, chance] of Object.entries(miningOdds(data, toolId))) {
      const mineral = data.minerals[id];
      const pigment = mineral.pigment;
      if (!pigment) continue;
      yields.set(pigment, (yields.get(pigment) ?? 0) + chance * expectedPigmentYield(mineral));
    }
    const miningCosts = new Map([...yields].map(([pigment, total]) => [pigment, data.mine.seconds * 100 / total]));
    const requirements = new Map([...miningCosts.keys()].map((pigment) => [pigment, new Map([[pigment, 1]])]));
    const recipes = Object.entries(data.recipes);
    for (let round = 0; round < recipes.length; round++) {
      let changed = false;
      for (const [id, recipe] of recipes) {
        const ingredients = Object.entries(recipe.ingredients);
        if (requirements.has(id) || ingredients.some(([ingredient]) => !requirements.has(ingredient))) continue;
        const inputs = new Map();
        for (const [ingredient, units] of ingredients) {
          for (const [pigment, quantity] of requirements.get(ingredient)) {
            inputs.set(pigment, (inputs.get(pigment) ?? 0) + units * quantity);
          }
        }
        requirements.set(id, inputs);
        changed = true;
      }
      if (!changed) break;
    }
    const costs = { miningCosts, requirements };
    cached.set(toolId, costs);
    return costs;
  }

  function newPersonalSeed() {
    return Array.from(globalThis.crypto.getRandomValues(new Uint32Array(2)), hexWord).join("");
  }

  function hashWord(text) {
    let value = 2166136261;
    for (const character of text) value = Math.imul(value ^ character.codePointAt(0), 16777619);
    return value >>> 0;
  }

  function legacyPersonalSeed(state) {
    const stable = JSON.stringify([state.character?.name, state.nextId, state.stats, state.records]);
    return hexWord(hashWord(stable)) + hexWord(hashWord(`personal:${stable}`));
  }

  function personalRandom(seed, ordinal) {
    let value = hashWord(`${seed}:${ordinal}`);
    return () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function personalPalette(colors, slots, data, random) {
    const swatches = colors.map((id) => {
      const rgb = /^#[0-9a-f]{6}$/i.test(data.pigments[id].color) ? data.pigments[id].color : "#000000";
      const r = parseInt(rgb.slice(1, 3), 16) / 255;
      const g = parseInt(rgb.slice(3, 5), 16) / 255;
      const b = parseInt(rgb.slice(5, 7), 16) / 255;
      return { id, r, g, b, light: 0.2126 * r + 0.7152 * g + 0.0722 * b };
    });
    const distance = (a, b) => Math.hypot(a.light - b.light, (a.r - b.r) / 2, (a.g - b.g) / 2, (a.b - b.b) / 2);
    const chosen = [swatches.splice(Math.floor(random() * swatches.length), 1)[0]];
    while (chosen.length < slots) {
      const ranked = swatches.map((swatch, index) => ({ index, contrast: Math.min(...chosen.map((color) => distance(color, swatch))) }));
      const best = Math.max(...ranked.map((entry) => entry.contrast));
      const alternatives = ranked.filter((entry) => entry.contrast >= 0.8 * best);
      const pick = alternatives[Math.floor(random() * alternatives.length)];
      chosen.push(swatches.splice(pick.index, 1)[0]);
    }
    return chosen.sort((a, b) => a.light - b.light).map((swatch) => swatch.id);
  }

  function affordablePersonalPalette(pattern, { miningCosts, requirements }, data, stock, random) {
    // Personal murals keep to the base palette, like the guild murals; other colours only fill in when the base ones are too few.
    const reachable = [...requirements.keys()].sort(), base = reachable.filter((id) => freePaint(data, id));
    const colors = base.length >= pattern.slots ? base : reachable;
    const unitCost = new Map(colors.map((id) => [id, [...requirements.get(id)].reduce((total, [pigment, quantity]) =>
      total + quantity * miningCosts.get(pigment), 0)]));
    const byCost = colors.slice().sort((a, b) => unitCost.get(a) - unitCost.get(b));
    const budget = byCost.slice(0, Math.max(pattern.slots * 3, 16));
    const pools = [budget, ...[0, 1, 2, 3].map((extra) => byCost.slice(0, pattern.slots + extra))];
    // A stockpile can make an unusual contrast practical on the next board.
    const held = colors.filter(id => stock[id] > 0);
    if (held.length) pools.push([...new Set([...held, ...byCost.slice(0, pattern.slots)])]);
    const coverage = Array(pattern.slots).fill(0);
    for (const row of pattern.rows) {
      for (const slot of row) coverage[parseInt(slot, 16)]++;
    }

    const sampled = [];
    const tried = new Set();
    for (const pool of pools) {
      const palette = personalPalette(pool, pattern.slots, data, random);
      // Abstract patterns support rotating their shade sequence. This lets a
      // large field use a plentiful paint and reserves scarce colours for accents.
      for (let order = 0; order < palette.length * 2; order++) {
        const offset = order % palette.length;
        const candidate = palette.slice(offset).concat(palette.slice(0, offset));
        if (order >= palette.length) candidate.reverse();
        const key = candidate.join(",");
        if (tried.has(key)) continue;
        tried.add(key);
        const totals = new Map();
        candidate.forEach((color, slot) => {
          const needed = miningCosts.has(color) ? coverage[slot] : Math.max(0, coverage[slot] - count(stock, color));
          for (const [pigment, quantity] of requirements.get(color)) {
            totals.set(pigment, (totals.get(pigment) ?? 0) + needed * quantity);
          }
        });
        // Strikes supply multiple colours over time, so the slowest shared input governs the estimate.
        const cost = Math.max(...[...totals].map(([pigment, quantity]) =>
          Math.max(0, quantity - count(stock, pigment)) * miningCosts.get(pigment)));
        sampled.push({ palette: candidate, cost });
      }
    }
    const bestCost = Math.min(...sampled.map(({ cost }) => cost));
    const viable = sampled.filter(({ cost }) => cost <= bestCost * 1.1);
    return viable[Math.floor(random() * viable.length)].palette;
  }

  function assignPersonalMural(state, data) {
    if (!data.personalPatterns?.length) return null;
    const bestTool = state.owned.reduce((best, id) => data.tools[id].tier > data.tools[best].tier ? id : best, "starter");
    const costs = reachablePigmentCosts(data, bestTool);
    const tier = data.tools[bestTool].tier;
    // The mural grows with the pickaxe: 8 cells a side at first, so a first mural fits in a session, then 12, then 16.
    const [size, minSlots, maxSlots] = tier === 1 ? [8, 3, 4] : tier <= 3 ? [12, 3, 10] : tier <= 6 ? [16, 8, 10] : [16, 11, 16];
    const sized = data.personalPatterns.filter((pattern) => pattern.gridSize === size);
    const eligible = (sized.length ? sized : data.personalPatterns).filter((pattern) => pattern.slots <= Math.min(costs.requirements.size, maxSlots));
    if (!eligible.length) return null;
    const preferred = eligible.filter((pattern) => pattern.slots >= minSlots);
    const last = Object.keys(state.personalHistory).map((id) => id.match(personalIds))
      .reduce((latest, match) => Number(match[1]) > Number(latest?.[1] ?? 0) ? match : latest, null);
    const ordinal = Number(last?.[1] ?? 0) + 1;
    const stageAlternatives = preferred.filter((pattern) => pattern.id !== last?.[2]);
    const alternatives = eligible.filter((pattern) => pattern.id !== last?.[2]);
    const candidates = stageAlternatives.length ? stageAlternatives : alternatives.length ? alternatives : eligible;
    const random = personalRandom(state.personalSeed, ordinal);
    const pattern = candidates[Math.floor(random() * candidates.length)];
    const palette = affordablePersonalPalette(pattern, costs, data, state.pigments, random);
    const needs = Object.fromEntries(palette.map((id) => [id, []]));
    pattern.rows.forEach((row, y) => {
      Array.from(row).forEach((slot, x) => needs[palette[parseInt(slot, 16)]].push([x, y]));
    });
    const mural = { id: `personal-${ordinal}-${pattern.id}`, name: pattern.name, gridSize: pattern.gridSize, needs };
    return { mural, filledPixels: {}, painted: {} };
  }

  function restorePersonalMural(saved, data) {
    const mural = saved?.mural;
    if (!record(mural) || typeof mural.id !== "string" || !personalIds.test(mural.id) || typeof mural.name !== "string" ||
        !integer(mural.gridSize, 1, 32) || !record(mural.needs)) return null;
    const cells = new Set();
    for (const [id, points] of Object.entries(mural.needs)) {
      if (!validPigment(id, data) || !Array.isArray(points) || !points.length) return null;
      for (const point of points) {
        if (!Array.isArray(point) || point.length !== 2 || !point.every((value) => integer(value, 0, mural.gridSize - 1))) return null;
        cells.add(pixelIndex(point, mural));
      }
    }
    const count = Object.values(mural.needs).reduce((total, points) => total + points.length, 0);
    return cells.size === mural.gridSize ** 2 && count === cells.size ? restoreBoard(mural, saved.filledPixels) : null;
  }

  function restorePersonalHistory(saved, data) {
    const history = {};
    if (!record(saved)) return history;
    for (const [id, entry] of Object.entries(saved)) {
      const board = restorePersonalMural(entry, data);
      if (board?.mural.id === id && personalComplete(board)) history[id] = board;
    }
    return history;
  }

  function personalComplete(board) {
    return board && Object.keys(board.filledPixels).length === board.mural.gridSize ** 2;
  }

  function personalBackground(state, id) {
    if (id === "personal" || id === state.personal?.mural.id) return state.personal;
    return known(state.personalHistory, id) ? state.personalHistory[id] : null;
  }

  function backgroundMural(state, data, background = state.background) {
    const communities = globalThis.StrideCommunity;
    if (communities) {
      const entry = communities.allBoards(state, data).find(board => board.mural.id === background);
      if (communities.credited(entry)) return entry.mural;
    } else if (background === data.mural.id && muralComplete(state, data)) return data.mural;
    const personal = personalBackground(state, background);
    return personalComplete(personal) ? personal.mural : null;
  }

  function checkedBackground(state, data, background) {
    if (background === "plain") return "plain";
    const community = globalThis.StrideCommunity?.allBoards(state, data).some(board => board.mural.id === background);
    if (typeof background !== "string" || (!community && background !== data.mural.id && background !== "personal" && !personalBackground(state, background))) {
      fail("Unknown background.");
    }
    const mural = backgroundMural(state, data, background);
    if (!mural) fail("Complete the mural to use this background.");
    return mural.id;
  }

  function muralBoard(state, data, scope = "community") {
    if (scope === "personal") return state.personal ?? null;
    // With communities, the guild board is the event's mural: none until the streamer opens one.
    if (scope === "community") return globalThis.StrideCommunity ? globalThis.StrideCommunity.board(state, data)
      : { mural: data.mural, filledPixels: state.filledPixels, painted: state.painted };
    return null;
  }

  function nextMuralPixel(state, data, pigment, scope = "community") {
    const board = muralBoard(state, data, scope);
    if (!board || typeof pigment !== "string" || !known(board.mural.needs, pigment)) return null;
    let result = null;
    for (const point of board.mural.needs[pigment]) {
      const index = pixelIndex(point, board.mural);
      if (!known(board.filledPixels, index) && (result === null || index < result)) result = index;
    }
    return result;
  }

  function brushStroke(board, pigment, pixel) {
    const width = board?.mural.gridSize;
    if (!width || !integer(pixel, 0, width * width - 1)) return [];
    const cells = board.mural.needs[pigment];
    if (!Array.isArray(cells)) return [];
    const stroke = [];
    const end = Math.min(pixel + 3, (Math.floor(pixel / width) + 1) * width);
    for (let at = pixel; at < end; at++) {
      if (known(board.filledPixels, at) || !cells.some(point => pixelIndex(point, board.mural) === at)) break;
      stroke.push(at);
    }
    return stroke;
  }

  function muralProgress(state, data, scope = "community") {
    const board = muralBoard(state, data, scope);
    const needed = board ? Object.values(board.mural.needs).reduce((total, pixels) => total + pixels.length, 0) : 0;
    const filled = board ? Object.keys(board.filledPixels).length : 0;
    return {
      needed, filled, left: needed - filled,
      percent: needed ? Math.round(100 * filled / needed) : 0,
    };
  }

  function muralComplete(state, data, scope = "community") {
    const { needed, left } = muralProgress(state, data, scope);
    return needed > 0 && left === 0;
  }

  function missionProgress(state, data, id) {
    const mission = data.missions[id];
    if (mission.metric === "pigment-stocked") return Number(state.lessonUnlocks.includes("pigment"));
    if (mission.metric === "first-stroke") return Math.min(state.stats.painted, mission.goal);
    if (mission.metric === "discovered") return Math.min(mission.goal, Object.keys(state.records).length);
    if (mission.metric === "polish-variety") return Math.min(mission.goal, Object.values(state.records).filter(r => r.polished === true).length);
    if (mission.metric === "recipe-variety") return Math.min(mission.goal, state.recipeBook.length);
    const community = globalThis.StrideCommunity;
    const progress = mission.metric !== "painted" ? state.stats[mission.metric] : community
      ? Math.max(...Object.keys(community.directory(state).groups).map(id => Object.keys(community.board(state, data, id, "fox").filledPixels).length))
      : muralProgress(state, data).filled;
    return Math.min(mission.goal, progress);
  }

  function updateLessons(state, data) {
    const unlocks = state.lessonUnlocks;
    if (!unlocks.includes("pigment") && (state.stats.painted || state.stats.mixed ||
        state.scarfDyes.length || Object.values(state.pigments).some(units => units > 0))) unlocks.push("pigment");
    if (!unlocks.includes("recipe") && (state.stats.mixed ||
        Object.values(data.recipes).some(recipe => hasStock(state, recipe.ingredients)))) unlocks.push("recipe");
    if (!unlocks.includes("affordable") && (state.stats.polished ||
        state.items.some(item => !item.polished && state.coins >= polishFee(item, data)))) unlocks.push("affordable");
  }

  function missionAvailable(state, data, id) {
    const mission = data.missions[id];
    if (state.claimed.includes(id)) return true;
    if (mission.lesson === "first") return true;
    if (mission.lesson === "discovery") return state.stats.mined > 0;
    if (mission.lesson) return state.lessonUnlocks.includes(mission.lesson);
    return stage(state) >= (mission.level ?? 1);
  }

  // Twenty levels; level n starts at 10 × (n − 1)² experience. One point per strike, polish, mix and painted pixel.
  const levelNames = ["Prospector", "Seamworker", "Guild Miner", "Master Prospector"];
  function rank(state) {
    const xp = (state.stats.strikes ?? state.stats.mined) + state.stats.polished + state.stats.mixed + state.stats.painted;
    const level = Math.min(20, Math.floor(Math.sqrt(xp / 10)) + 1);
    return { name: levelNames[Math.min(3, Math.floor((level - 1) / 5))], level, xp, start: 10 * (level - 1) ** 2, next: level < 20 ? 10 * level ** 2 : undefined };
  }

  // Missions and contracts open on their own short scale (4, 9 and 16 experience for stages 2, 3 and 4),
  // so the first session stays as it was; the twenty levels above are the long road.
  const stageStarts = [0, 4, 9, 16];
  const stage = state => stageStarts.findLastIndex(start => rank(state).xp >= start) + 1;
  const stageStart = number => stageStarts[Math.min(stageStarts.length, Math.max(1, number)) - 1];

  // The chance that a strike finds nothing: 25% with the first pickaxe, falling evenly to 10% with the last.
  // The rest between strikes: the mine's, unless the pickaxe in hand shortens it.
  const mineSeconds = (data, toolId) => data.tools[toolId]?.seconds ?? data.mine.seconds;
  function emptyChance(data, toolId) {
    const tools = Object.keys(data.tools).sort((a, b) => data.tools[a].tier - data.tools[b].tier);
    return Math.round((0.25 - 0.15 * tools.indexOf(toolId) / Math.max(1, tools.length - 1)) * 1000) / 1000;
  }

  function earned(state, data, rule) {
    if (rule.level) return rank(state).level >= rule.level;
    if (rule.mission) return state.claimed.includes(rule.mission);
    if (rule.expedition) return state.expedition?.phase === "claimed" || state.trip?.phase === "claimed";
    if (rule.mural === "community") return globalThis.StrideCommunity ? globalThis.StrideCommunity.allBoards(state, data).some(globalThis.StrideCommunity.credited)
      : muralComplete(state, data, "community");
    if (rule.mural === "personal") return Object.keys(state.personalHistory ?? {}).length > 0 || (state.personal ? personalComplete(state.personal) : false);
    if (rule.rarity) return Object.keys(state.records).some(id => rarities.indexOf(data.minerals[id]?.rarity) >= rarities.indexOf(rule.rarity));
    return false;                                      // a shop piece is only ever bought
  }

  // Earned pieces are written into the save, so they are kept whatever happens later. Returns the new ones.
  function grantEarned(state, data) {
    const fresh = [];
    for (const [slot, pieces] of Object.entries(unlocks)) for (const [piece, rule] of Object.entries(pieces)) {
      if (!state.wardrobe.includes(pieceKey(slot, piece)) && earned(state, data, rule)) { state.wardrobe.push(pieceKey(slot, piece)); fresh.push({ slot, piece }); }
    }
    return fresh;
  }

  // What still locks a piece for this player (the rule), or null when it can be worn.
  function pieceLock(state, data, slot, piece) {
    const rule = unlocks[slot]?.[piece];
    return !rule || state.wardrobe?.includes(pieceKey(slot, piece)) || earned(state, data, rule) ? null : rule;
  }

  // The specimen a pickaxe's tip would be made from: the least pure matching piece the player has not protected.
  function giveSpecimen(state, find) {
    const item = { ...find, id: state.nextId++ };
    const previous = state.records[item.mineral] ?? { purity: 0, weight: 0 };
    const record = known(state.records, item.mineral) && item.purity > previous.purity;
    state.items.unshift(item);
    state.latest = item.id;
    state.records[item.mineral] = {
      ...previous,
      purity: Math.max(previous.purity, item.purity), weight: Math.max(previous.weight, item.weight),
    };
    return { item, record };
  }

  function rollMould(state, random) {
    state.mouldDry = (state.mouldDry ?? 0) + 1;
    if (state.mouldDry < mouldPity && !(random() < mouldChance)) return;
    state.mouldDry = 0;
    let pick = random() * moulds.reduce((sum, mould) => sum + mould.weight, 0), found = moulds[0];
    for (const mould of moulds) { pick -= mould.weight; if (pick < 0) { found = mould; break; } }
    const key = pieceKey(found.slot, found.piece), spare = state.wardrobe.includes(key);
    if (spare) state.coins += spareMouldCoins[found.tier]; else state.wardrobe.push(key);
    state.mould = { slot: found.slot, piece: found.piece, tier: found.tier, coins: spare ? spareMouldCoins[found.tier] : 0 };
  }

  function recordMine(state, data, route, find) {
    const { item, record } = giveSpecimen(state, find);
    state.visits[route] = count(state.visits, route) + 1;
    state.stats.mined++;
    return t`${data.minerals[item.mineral].name} discovered.` + (record ? t(" New purity record!") : "");
  }

  const actions = {
    "toggle-protection"(state, _data, { id }) {
      const item = state.items.find(piece => piece.id === id);
      if (!item) fail("This specimen is no longer in the collection.");
      if (item.protected) {
        if (inBag(state, false) >= bags.general) fail("Your bag is full. Sell or crush a specimen first.");
        delete item.protected;
        return "Moved to the general bag.";
      }
      if (inBag(state, true) >= bags.special) fail("The special pouch is full.");
      item.protected = true;
      return "Stored in the special pouch.";
    },
    // The general bag only; the special pouch is never touched. Rare and better pieces stay unless
    // the player asks for everything, so one tap cannot sell a prize by accident.
    "sell-all"(state, data, { everything = false }) {
      const selling = state.items.filter(item => !item.protected && !item.polished && (everything || rarities.indexOf(data.minerals[item.mineral].rarity) < rarities.indexOf("Rare")));
      if (!selling.length) fail("There is nothing to sell in the general bag.");
      const coins = selling.reduce((total, item) => total + salePrice(item, data), 0);
      state.coins += coins;
      state.stats.sold += selling.length;
      state.items = state.items.filter(item => !selling.includes(item));
      if (!state.items.some(item => item.id === state.latest)) state.latest = state.items[0]?.id ?? null;
      return t`${selling.length} specimens sold for ${coins} coins.`;
    },
    barter(state, data, { pigment }) {
      if (!known(crewOffers, pigment) || !validPigment(pigment, data)) fail("Choose a guild exchange offer.");
      const received = crewOffers[pigment];
      if (!validPigment(received, data) || count(state.pigments, pigment) < 2) fail("This offer needs two pigment units.");
      state.pigments[pigment] -= 2;
      state.pigments[received] = count(state.pigments, received) + 1;
      return t`Exchange complete. Received ${data.pigments[received].name}.`;
    },
    background(state, data, { background }) {
      state.background = checkedBackground(state, data, background);
      return "Background equipped.";
    },
    "new-personal-mural"(state, data) {
      if (!personalComplete(state.personal)) fail("Complete the personal mural first.");
      state.personalHistory[state.personal.mural.id] = state.personal;
      state.personal = assignPersonalMural(state, data);
      if (!state.personal) fail("No personal mural is available.");
      return "New personal mural assigned.";
    },
    "buy-piece"(state, data, { slot, piece }) {
      const rule = unlocks[slot]?.[piece];
      if (!rule || !styles[slot].includes(piece)) fail("Unknown piece.");
      if (!pieceLock(state, data, slot, piece)) fail("You already have this piece.");
      if (!rule.coins) fail("This piece is not for sale.");
      if (state.coins < rule.coins) fail("You need more coins.");
      state.coins -= rule.coins;
      state.wardrobe.push(pieceKey(slot, piece));
      return "Piece bought.";
    },
    // Saves the painting of one piece. Runs replace the piece's design; pigment already spent on it is not returned.
    // `cloth` is the number of pixels of cloth on the piece, which only the art knows: it sets the grade kept with the design.
    "paint-piece"(state, data, { slot, piece, runs, cloth }) {
      if (!ownsPiece(state, data, slot, piece)) fail("You do not own this piece.");
      const key = pieceKey(slot, piece), cost = paintCost(state, data, key, runs);
      if (!cost) fail("This painting cannot be saved.");
      if (Object.keys(runs).some(id => !colourFound(state, data, id))) fail("You have not found this colour yet.");
      if (Object.entries(cost).some(([id, units]) => count(state.pigments, id) < units)) fail("You need more of this pigment.");
      const paid = { ...state.designs[key]?.paid };
      for (const [id, units] of Object.entries(cost)) { state.pigments[id] -= units; paid[id] = count(paid, id) + units; }
      state.designs[key] = { runs, paid };
      const grade = integer(cloth, 1, figurePixels) ? designGrade(data, runs, cloth) : null;
      if (grade) state.designs[key].grade = grade;
      return "Painting saved.";
    },
    wardrobe(state, data, { look, background }) {
      look = fittedDefaults(look, state.character);
      if (record(look) && Object.keys(unlocks).some(slot => pieceLock(state, data, slot, look[slot]))) fail("This piece is still locked.");
      const validDye = (id, dyeable) => id === undefined || id === undyed || (dyeable && validPigment(id, data));
      if (!validLook(look, data) ||
          !validDye(look.cloth, true) || !validDye(look.hairDye, true) || !validDye(look.hatDye, dyeableHats.includes(look.hat)) ||
          !validDye(look.trouserDye, dyeableTrousers.includes(look.trousers))) {
        fail("Choose a name and valid outfit.");
      }
      const dyes = newOutfitDyes(state, look);
      if (dyes.some((id) => count(state.pigments, id) < 1)) fail("You need more of this pigment.");
      if (background !== undefined) state.background = checkedBackground(state, data, background);
      for (const id of dyes) state.pigments[id]--;
      state.scarfDyes.push(...dyes);
      const previous = state.character;
      const colours = {
        clothDyes: { ...previous?.clothDyes, [look.jacket]: look.cloth ?? undyed },
        hatDyes: { ...previous?.hatDyes },
        trouserDyes: { ...previous?.trouserDyes },
        hairDye: look.hairDye ?? previous?.hairDye,
      };
      if (look.hatDye !== undefined) colours.hatDyes[look.hat] = look.hatDye;
      if (look.trouserDye !== undefined) colours.trouserDyes[look.trousers] = look.trouserDye;
      state.character = Object.fromEntries(Object.keys(styles).map((slot) => [slot, look[slot]]));
      state.character.name = look.name.trim();
      state.character.scarf = look.scarf;
      Object.assign(state.character, outfitDyeMaps(state.scarfDyes, colours));
      return "Character saved.";
    },
    mine(state, data, _action, now, random) {
      if (state.mining) fail("Collect the current mining result first.");
      if (now < state.mineReadyAt) fail("Your miner is not ready to strike again yet.");
      if (inBag(state, false) >= bags.general) fail("Your bag is full. Sell or crush a specimen first.");   // refused before the wait starts
      const tip = activeTip(state, data);
      const mineral = rollMineral(data, state.equipped, random, tip);
      const [minWeight, maxWeight] = data.minerals[mineral].weight ?? defaultWeightRange;
      const purity = Math.floor(random() * 10001);
      const weight = minWeight + Math.floor(random() * (maxWeight - minWeight + 1));
      state.mineReadyAt = now + 1000 * mineSeconds(data, state.equipped);
      // The empty roll comes last so the find rolls keep their order. The first strike ever never misses.
      const empty = (state.stats.strikes ?? 0) > 0 && random() < emptyChance(data, state.equipped);
      state.stats.strikes = (state.stats.strikes ?? 0) + 1;
      rollMould(state, random);                          // after every other roll, so the finds keep theirs
      if (empty) { state.emptyStrike = true; return "The strike found nothing this time."; }
      // A find uses up one tip; an empty strike does not. The last one leaves the pickaxe bare.
      if (tip && --state.tips[tip] === 0) { delete state.tips[tip]; state.tip = null; }
      return recordMine(state, data, data.mine.id, { mineral, purity, weight, polished: false });
    },
    collect(state, data, _action, now) {
      const mining = state.mining;
      if (!mining) fail("There is no mining result to collect.");
      if (now < mining.endsAt) fail("The mining result is not ready yet.");
      state.mining = null;
      return recordMine(state, data, mining.route, mining.find);
    },
    // `quick` is the test address: short legs and no daily limit.
    "expedition-join"(state, data, { place, quick = false }, now) {
      const trips = data.expedition, status = tripStatus(state, data, now);
      if (!known(trips.destinations, place)) fail("Unknown destination.");
      if (status.phase !== "none") fail("You are already on an expedition.");
      if (state.stats.mined < trips.minFinds) fail("Collect your first mining find to join the crew.");
      if (status.next && !quick) fail("One expedition a day. The crew rests until tomorrow.");
      if (data.tools[state.equipped].tier < data.tools[trips.destinations[place].tool].tier) fail("This destination needs a better pickaxe.");
      state.trip = { place, role: "scout", phase: "lobby", readyAt: now + trips.lobbySeconds * 1000, leg: quick ? 8 : trips.legSeconds,
        condition: tripCondition(data, place, now).id, route: null, luck: 1, day: Math.floor(now / dayMs) };
      return "You joined the crew. Choose your role.";
    },
    "expedition-role"(state, data, { role }) {
      if (state.trip?.phase !== "lobby") fail("Roles are set before departure.");
      if (!known(data.expedition.roles, role)) fail("Unknown role.");
      state.trip.role = role;
      return "Role chosen.";
    },
    "expedition-leave"(state) {
      if (state.trip?.phase !== "lobby") fail("You can leave the crew before departure.");
      state.trip = null;
      return "You left the crew before departure.";
    },
    "expedition-depart"(state, data, _action, now, random) {
      const trip = state.trip;
      if (trip?.phase !== "lobby" || now < trip.readyAt) fail("Wait for the full crew before departure.");
      Object.assign(trip, { phase: "active", readyAt: now, luck: random() });
      return "The crew is on its way.";
    },
    "expedition-route"(state, data, { route }, now) {
      const status = tripStatus(state, data, now);
      if (!known(data.expedition.routes, route)) fail("Unknown route.");
      if (status.phase !== "active" || status.route) fail("The crew has already taken its way.");
      state.trip.route = route;
      return "The crew takes the way you chose.";
    },
    "expedition-claim"(state, data, _action, now, random) {
      const trip = state.trip, status = tripStatus(state, data, now);
      if (trip?.phase === "claimed") fail("The expedition reward was already claimed.");
      if (status.phase !== "back") fail("The crew is not back yet.");
      const units = tripOffer(data, trip, status.route).cargo;
      const cargo = tripCargo(state, data, trip.place, status.rockfall ? Math.ceil(units / 2) : units, random);
      for (const [pigment, amount] of Object.entries(cargo)) state.pigments[pigment] = count(state.pigments, pigment) + amount;
      const mineral = tripMineral(data, trip.place, status.route, random);
      const [minWeight, maxWeight] = data.minerals[mineral].weight ?? defaultWeightRange;
      const looks = trip.role === "scout" ? [random(), random()] : [random()];
      const { item } = giveSpecimen(state, { mineral, purity: Math.floor(Math.max(...looks) * 10001),
        weight: minWeight + Math.floor(random() * (maxWeight - minWeight + 1)), polished: false, origin: data.expedition.destinations[trip.place].name });
      Object.assign(trip, { phase: "claimed", route: status.route, haul: { item: item.id, cargo, rockfall: status.rockfall } });
      return "The crew is home.";
    },
    // The finds of a contest that ended, as the server split them. The save remembers the contest, so they arrive once.
    "contest-collect"(state, data, action) {
      if (typeof action.id !== "string" || !Array.isArray(action.finds)) fail("Unknown action.");
      if (state.contests.taken.includes(action.id)) fail("These finds are already in your bag.");
      for (const { mineral, purity, weight } of action.finds) {
        if (known(data.minerals, mineral) && integer(purity, 0, 10000) && integer(weight, 1)) giveSpecimen(state, { mineral, purity, weight, polished: false });
      }
      state.contests.taken = [...state.contests.taken, action.id].slice(-50);
      if (action.place === 1) state.contests.wins++;
      return "";
    },
    buy(state, data, action) {
      if (!known(data.tools, action.tool)) fail("Unknown pickaxe.");
      const tool = data.tools[action.tool];
      if (state.owned.includes(action.tool)) fail("You already own this pickaxe.");
      if (tool.requires && !state.owned.includes(tool.requires)) fail("Buy the previous pickaxe first.");
      if (state.coins < tool.cost) fail("You need more coins.");
      state.coins -= tool.cost;
      state.owned.push(action.tool);
      state.equipped = action.tool;
      return t`${t(tool.name)} purchased and equipped.`;
    },
    equip(state, data, action) {
      if (!state.owned.includes(action.tool)) fail("You need to own this pickaxe.");
      state.equipped = action.tool;
      if (state.tip && data.tools[action.tool].tier < (data.tips?.[state.tip]?.tier ?? 0)) state.tip = null;   // the tip stays in the bag
      return t`${t(data.tools[action.tool].name)} equipped.`;
    },
    // Tips are consumables, bought one at a time. One is fitted on the pickaxe; each find uses one up.
    "buy-tip"(state, data, action) {
      if (!known(data.tips ?? {}, action.tip)) fail("Unknown tip.");
      const tip = data.tips[action.tip];
      if (!state.owned.some(id => data.tools[id].tier >= tip.tier)) fail("None of your pickaxes can hold this tip.");
      if (state.coins < tip.cost) fail("You need more coins.");
      state.coins -= tip.cost;
      state.tips[action.tip] = count(state.tips, action.tip) + 1;
      if (!activeTip(state, data) && data.tools[state.equipped].tier >= tip.tier) state.tip = action.tip;   // a bare pickaxe takes it at once
      return t`${t(tip.name)} bought.`;
    },
    "fit-tip"(state, data, action) {
      if (action.tip == null) { state.tip = null; return "Tip removed. It stays in your bag."; }
      if (!known(data.tips ?? {}, action.tip) || !count(state.tips, action.tip)) fail("You do not have this tip.");
      if (data.tools[state.equipped].tier < data.tips[action.tip].tier) fail("This pickaxe cannot hold this tip.");
      state.tip = action.tip;
      return t`${t(data.tips[action.tip].name)} fitted.`;
    },
    claim(state, data, action) {
      if (!known(data.missions, action.mission)) fail("Unknown mission.");
      const mission = data.missions[action.mission];
      if (state.claimed.includes(action.mission)) fail("This reward has already been claimed.");
      if (!missionAvailable(state, data, action.mission)) fail("This mission is still locked.");
      if (missionProgress(state, data, action.mission) < mission.goal) fail("Complete the mission first.");
      state.claimed.push(action.mission);
      state.coins += mission.coins;
      return t`Mission reward received. +${mission.coins} coins.`;
    },
    "claim-contract"(state, data, action) {
      const key = action.contract;
      if (!known(data.contracts, key)) fail("Unknown contract.");
      if (stage(state) < (data.contracts[key].level ?? 1)) fail("This contract is still locked.");
      if (state.contracts.includes(key)) fail("This contract has already been claimed.");
      const contract = data.contracts[key];
      if (contract.pigment) {
        if (count(state.pigments, contract.pigment) < contract.quantity) fail("You need more of this pigment.");
        state.pigments[contract.pigment] -= contract.quantity;
      } else {
        if (!contractSpecimens(state, contract).some((item) => item.id === action.id)) {
          fail("Select a specimen that meets the contract requirements.");
        }
        if (contract.consume) state.items = state.items.filter((item) => item.id !== action.id);
      }
      state.contracts.push(key);
      state.coins += contract.coins;
      return t`${t(contract.name)} complete. +${contract.coins} coins.`;
    },
    mix(state, data, action) {
      if (!known(data.recipes, action.recipe)) fail("Unknown recipe.");
      const recipe = data.recipes[action.recipe];
      if (!hasStock(state, recipe.ingredients)) fail("You need the listed base pigments.");
      for (const [id, parts] of Object.entries(recipe.ingredients)) state.pigments[id] -= parts;
      state.pigments[action.recipe] = count(state.pigments, action.recipe) + 1;
      state.stats.mixed++;
      if (!state.recipeBook.includes(action.recipe)) state.recipeBook.push(action.recipe);
      return t`${recipe.name} mixed.`;
    },
    "wash-brush"(state, data, { pigment, pixel, scope, boardId, units }) {
      const board = muralBoard(state, data, scope);
      const stroke = brushStroke(board, pigment, pixel);
      if (board?.mural.id !== boardId || units < 2 || units !== stroke.length) fail("Select the brush stroke again.");
      if (count(state.pigments, pigment) < units) fail("You need more of this pigment.");
      for (const at of stroke) actions.paint(state, data, { pigment, pixel: at, scope });
      return t`Painted ${units} pixels with ${data.pigments[pigment].name}.`;
    },
    paint(state, data, { pigment: id, pixel, scope = "community", boardId }) {
      const board = muralBoard(state, data, scope);
      if (!board) fail("Unknown mural.");
      if (boardId !== undefined && boardId !== board.mural.id) fail("Select the pixel again.");
      if (typeof id !== "string" || !known(board.mural.needs, id)) fail("This color is outside the mural palette.");
      const size = board.mural.gridSize;
      if (pixel === undefined) {
        pixel = nextMuralPixel(state, data, id, scope);
        if (pixel === null) fail("This color is complete.");
      } else {
        if (!integer(pixel, 0, size * size - 1)) fail("Choose a pixel within the mural.");
        if (known(board.filledPixels, pixel)) fail("This pixel is already painted.");
        if (!board.mural.needs[id].some((point) => pixelIndex(point, board.mural) === pixel)) fail("This color does not match that pixel.");
      }
      if (!count(state.pigments, id)) fail("You need more of this pigment.");
      state.pigments[id]--;
      board.filledPixels[pixel] = id;
      board.painted[id] = count(board.painted, id) + 1;
      state.stats.painted++;
      return muralComplete(state, data, scope) ? "The mural is complete." : t`One pixel painted with ${data.pigments[id].name}.`;
    },
  };

  function processItem(state, data, action) {
    const index = state.items.findIndex((item) => item.id === action.id);
    if (index < 0) fail("This specimen is no longer in the collection.");
    const item = state.items[index];
    if (item.protected && (action.type === "crush" || action.type === "sell")) fail("Move this specimen to the general bag first.");
    const mineral = data.minerals[item.mineral];
    if (action.type === "polish") {
      if (item.polished) fail("This specimen is already polished.");
      const fee = polishFee(item, data);
      if (state.coins < fee) fail("You need more coins.");
      state.coins -= fee;
      item.polished = true;
      state.stats.polished++;
      state.records[item.mineral].polished = true;
      return fee === 1 ? t`${mineral.name} polished for 1 coin.` : t`${mineral.name} polished for ${fee} coins.`;
    }
    if (action.type === "finish") {
      if (!item.polished) fail("Polish this specimen first.");
      if (item.finish === highGloss) fail("This specimen already has a high-gloss finish.");
      if (!count(state.materials, diamondPowder)) fail("You need one unit of Diamond Powder.");
      state.materials[diamondPowder]--;
      item.finish = highGloss;
      return t`High-gloss finish applied to ${mineral.name}.`;
    }
    if (action.type === "crush") {
      const output = crushOutput(item, data);
      if (!output) fail("This collector’s specimen stays intact.");
      if (item.polished) fail("Keep polished specimens for display or sale.");
      const { id, name, amount, material } = output;
      const stock = material ? state.materials : state.pigments;
      stock[id] = count(stock, id) + amount;
      state.items.splice(index, 1);
      return t`${amount} × ${name} added to stock.`;
    }
    if (item.polished) fail("Polished specimens wait for the player market, which is not open yet: they are not sold for coins.");
    const price = salePrice(item, data);
    state.coins += price;
    state.stats.sold++;
    state.items.splice(index, 1);
    return t`${mineral.name} sold for ${price} coins.`;
  }

  function apply(state, data, action, { now = Date.now(), random = Math.random } = {}) {
    const draft = structuredClone(state);
    let message = "";
    if (action.type === "paint" && action.muralId && muralBoard(state, data, action.scope)?.mural.id !== action.muralId) {
      throw Error(globalThis.StrideCommunity?.text("The active mural changed. Try again.", "O mural ativo mudou. Tenta novamente.") ?? "The active mural changed. Try again.");
    }
    if (globalThis.StrideCommunity && action.type.startsWith("community-")) {
      globalThis.StrideCommunity.act(draft, data, action);
    } else if (["polish", "finish", "crush", "sell"].includes(action.type)) {
      message = processItem(draft, data, action);
    } else {
      if (!known(actions, action.type)) fail("Unknown action.");
      message = actions[action.type](draft, data, action, now, random);
    }
    updateLessons(draft, data);
    const empty = draft.emptyStrike === true; delete draft.emptyStrike;
    const mould = draft.mould ?? null; delete draft.mould;
    return { state: draft, message, empty, mould, unlocked: grantEarned(draft, data) };
  }

  return {
    create, restore, apply, salePrice, polishFee, yieldFrom, muralBoard, muralProgress, nextMuralPixel, missionProgress, backgroundMural, brushStroke,
    tripCondition, tripOffer, tripStatus, tripColours,
    rank, missionAvailable, hasStock, emptyChance, bags, stage, stageStart, pieceLock, activeTip, unlocks, contractSpecimens, styles, newOutfitDyes, crushOutput, miningOdds, crewOffers, expectedPigmentYield, mineSeconds,
    moulds, mouldChance, mouldPity, paintCost, colourFound, freePaint, pigmentRarity, designGrade, ownsPiece, pixelsPerUnit, rarities,
  };
})();
