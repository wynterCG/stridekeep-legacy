"use strict";

globalThis.StrideCommunity = (() => {
  const HOME = "home";
  const FOX = "fox";
  const sizes = [12, 16, 24, 32];
  const maxGroups = 8;
  const maxWorks = 6;
  const illustratedMuralCreation = false;
  const text = (en, pt) => globalThis.StrideLocale?.language === "pt-PT" ? pt : en;
  const fail = (en, pt) => { throw Error(text(en, pt)); };
  const cleanName = value => typeof value === "string" && value.trim().length > 0 && value.trim().length <= 45;
  const blank = () => ({ painted: {}, filledPixels: {} });
  // `catalogue` holds this community's progress on the game's own murals (data.murals); the art stays in the data.
  // `event` is the mural of the guild's event: null until the streamer opens one, and it stays on the finished mural until the next opens.
  const group = name => ({ name, event: null, works: {}, catalogue: {}, fox: blank() });
  const listed = (data, id) => Object.hasOwn(data.murals ?? {}, id);
  // A shared community is a Twitch channel: its name is the channel's login and its mural lives on the game's server.
  const channelName = value => typeof value === "string" && /^[a-z0-9_]{1,25}$/.test(value);
  // The picture of a guild mural, as the server keeps it: one pigment (or null) for each cell, row by row.
  const picture = (data, key) => key === FOX ? data.mural : listed(data, key) ? data.murals[key] : null;
  function target(data, key) {
    const mural = picture(data, key);
    if (!mural) return null;
    const cells = Array(mural.gridSize ** 2).fill(null);
    for (const [id, points] of Object.entries(mural.needs)) for (const [x, y] of points) cells[y * mural.gridSize + x] = id;
    return { grid: mural.gridSize, cells };
  }
  // On a shared mural the others' pixels are not the player's: their own count is kept, never more than what is painted.
  const ownCount = (saved, all) => Object.fromEntries(Object.entries(all).map(([id, pixels]) =>
    [id, Math.min(pixels, Number.isInteger(saved?.[id]) && saved[id] > 0 ? saved[id] : 0)]).filter(([, pixels]) => pixels > 0));
  const initial = () => ({ active: HOME, groups: { home: group("") } });
  const directory = state => state.communities ?? initial();
  const groupTitle = entry => entry.name || text("Starter guild", "Comunidade inicial");

  function availableColors(state, data) {
    const colors = new Set(Object.keys(data.mural.needs));
    for (const mineral of Object.keys(state.records)) {
      const pigment = data.minerals[mineral]?.pigment;
      if (pigment) colors.add(pigment);
    }
    for (const [id, quantity] of Object.entries(state.pigments)) if (quantity > 0) colors.add(id);
    let previous;
    do {
      previous = colors.size;
      for (const [id, recipe] of Object.entries(data.recipes)) {
        if (Object.keys(recipe.ingredients).every(ingredient => colors.has(ingredient))) colors.add(id);
      }
    } while (previous !== colors.size);
    return [...colors].filter(id => Object.hasOwn(data.pigments, id));
  }

  function board(state, data, groupId = directory(state).active, key) {
    const entry = directory(state).groups[groupId];
    if (!entry) return null;
    const selected = key ?? entry.event;
    if (selected == null) return null;
    if (listed(data, selected) && Object.hasOwn(entry.catalogue ?? {}, selected)) {
      return { ...entry.catalogue[selected], mural: { ...data.murals[selected], id: groupId + "-" + selected } };
    }
    if (selected !== FOX) return Object.hasOwn(entry.works, selected) ? entry.works[selected] : null;
    if (groupId === HOME) return { mural: data.mural, filledPixels: state.filledPixels, painted: state.painted };
    return { ...entry.fox, mural: { ...data.mural, id: groupId + "-fox" } };
  }

  function allBoards(state, data) {
    return Object.entries(directory(state).groups).flatMap(([id, entry]) =>
      [board(state, data, id, FOX), ...Object.keys(entry.catalogue ?? {}).filter(key => listed(data, key)).map(key => board(state, data, id, key)),
        ...Object.values(entry.works)]);
  }

  const complete = entry => entry && Object.keys(entry.filledPixels).length ===
    Object.values(entry.mural.needs).reduce((sum, pixels) => sum + pixels.length, 0);

  // A finished guild mural counts for a player's unlocks (background, beret) only with a few pixels of their own on it:
  // a visitor who paints one pixel does not ride on the others' work.
  const ownShare = 10;
  const credited = entry => Boolean(complete(entry)) && Object.values(entry.painted ?? {}).reduce((sum, pixels) => sum + pixels, 0) >=
    Math.min(ownShare, Object.keys(entry.filledPixels).length);

  // The streamer opens an event and the game picks its mural: the fox first, then the catalogue from the quickest to the slowest.
  const order = data => [FOX, ...Object.keys(data.murals ?? {}).sort((a, b) => data.murals[a].days - data.murals[b].days)];
  function event(state, data, groupId = directory(state).active) {
    const current = board(state, data, groupId);
    return { board: current, active: Boolean(current) && !complete(current),
      next: order(data).find(key => !complete(board(state, data, groupId, key))) ?? null };
  }
  // A guild mural is known to the player once an event of one of their communities has had it.
  const opened = (state, data, key) => Object.entries(directory(state).groups).some(([id, entry]) => entry.event === key ||
    (key === FOX ? Object.keys(board(state, data, id, FOX).filledPixels).length > 0 : Object.hasOwn(entry.catalogue ?? {}, key)));

  function validArtwork(mural, data) {
    if (!mural || !cleanName(mural.name) || !sizes.includes(mural.gridSize) || !mural.needs || Array.isArray(mural.needs)) return false;
    if (mural.backing !== undefined && !Object.values(data.pigments).some(color => color.color === mural.backing)) return false;
    const total = mural.gridSize ** 2;
    const cells = new Set();
    for (const [id, coordinates] of Object.entries(mural.needs)) {
      if (!Object.hasOwn(data.pigments, id) || !Array.isArray(coordinates) || !coordinates.length || coordinates.length > total) return false;
      for (const point of coordinates) {
        if (!Array.isArray(point) || point.length !== 2 || !point.every(n => Number.isInteger(n) && n >= 0 && n < mural.gridSize)) return false;
        const index = point[1] * mural.gridSize + point[0];
        if (cells.has(index)) return false;
        cells.add(index);
      }
    }
    return cells.size > 0;
  }

  function restore(state, data, restoreBoard) {
    const saved = state.communities;
    if (!saved) return;
    const restored = initial();
    for (const [id, entry] of Object.entries(saved.groups ?? {})) {
      if (!(id === HOME || /^guild-[1-7]$/.test(id)) || !entry || (id !== HOME && !cleanName(entry.name))) continue;
      const target = group(id === HOME ? "" : entry.name.trim());
      const shared = id !== HOME && entry.shared === true && channelName(target.name);
      if (shared) target.shared = true;
      if (id !== HOME) {
        const { painted, filledPixels } = restoreBoard(data.mural, entry.fox?.filledPixels);
        target.fox = { painted: shared ? ownCount(entry.fox?.painted, painted) : painted, filledPixels };
      }
      for (const [key, value] of Object.entries(entry.works ?? {})) {
        if (!/^work-[1-6]$/.test(key) || !validArtwork(value?.mural, data)) continue;
        const { name, gridSize, needs, backing } = value.mural;
        target.works[key] = restoreBoard({ id: id + "-" + key, name, gridSize, needs, ...(backing && { backing }) }, value.filledPixels);
      }
      for (const [key, value] of Object.entries(entry.catalogue ?? {})) {
        if (!listed(data, key)) continue;
        const { painted, filledPixels } = restoreBoard(data.murals[key], value?.filledPixels);
        target.catalogue[key] = { painted: shared ? ownCount(value?.painted, painted) : painted, filledPixels };
      }
      // A save from before events: the mural the player had chosen becomes the event; the fox only if it was started.
      const legacy = !Object.hasOwn(entry, "event"), key = legacy ? entry.selected : entry.event;
      const foxStarted = Object.keys((id === HOME ? state.filledPixels : target.fox.filledPixels) ?? {}).length > 0;
      if (Object.hasOwn(target.works, key) || Object.hasOwn(target.catalogue, key) || (key === FOX && !legacy)) target.event = key;
      else if (legacy && foxStarted) target.event = FOX;
      restored.groups[id] = target;
    }
    if (typeof saved.active === "string" && Object.hasOwn(restored.groups, saved.active)) restored.active = saved.active;
    state.communities = restored;
  }

  // What the server says about the murals of the channels this player follows: the channel becomes one of their
  // communities, its event is the server's, and the pixels painted by everyone are filled in. Their own count stays.
  function sync(dir, data, murals) {
    for (const sent of Array.isArray(murals) ? murals.slice(0, 20) : []) {
      const mural = picture(data, sent?.key);
      if (!mural || !channelName(sent.channel)) continue;
      let id = Object.keys(dir.groups).find(key => dir.groups[key].shared && dir.groups[key].name === sent.channel);
      if (!id) {
        id = Array.from({ length: maxGroups - 1 }, (_, i) => "guild-" + (i + 1)).find(key => !Object.hasOwn(dir.groups, key));
        if (!id) continue;                                             // shortcut: seven channels at most in one save; lift with the hosted directory
        dir.groups[id] = { ...group(sent.channel), shared: true };
      }
      const entry = dir.groups[id];
      const board = sent.key === FOX ? entry.fox : (entry.catalogue[sent.key] ??= blank());
      entry.event = sent.key;
      for (const [pigment, points] of Object.entries(mural.needs)) {
        for (const [x, y] of points) {
          const index = y * mural.gridSize + x;
          if (sent.pixels?.[index] === pigment) board.filledPixels[index] = pigment;
        }
      }
    }
  }

  function act(state, data, action) {
    const dir = state.communities ??= initial();
    if (action.type === "community-sync") return sync(dir, data, action.murals);
    const current = dir.groups[dir.active];
    if (dir.active !== action.group) fail("The active community changed. Try again.", "A comunidade ativa mudou. Tenta novamente.");
    if (action.type === "community-select") {
      if (!Object.hasOwn(dir.groups, action.id)) fail("Unknown community.", "Comunidade desconhecida.");
      dir.active = action.id;
    } else if (action.type === "community-create") {
      if (!cleanName(action.name)) fail("Choose a name of up to 45 characters.", "Escolhe um nome com até 45 caracteres.");
      const name = action.name.trim();
      if (Object.values(dir.groups).some(entry => groupTitle(entry).toLowerCase() === name.toLowerCase())) fail("That community already exists.", "Essa comunidade já existe.");
      if (Object.keys(dir.groups).length >= maxGroups) fail("Local community limit reached.", "Atingiste o limite de comunidades locais.");
      const id = Array.from({ length: maxGroups - 1 }, (_, i) => "guild-" + (i + 1)).find(key => !Object.hasOwn(dir.groups, key));
      dir.groups[id] = group(name);
      dir.active = id;
    } else if (action.type === "community-event-open") {
      const { active, next } = event(state, data, dir.active);
      if (active) fail("A guild mural event is already running.", "Já há um evento de mural a decorrer.");
      if (!next) fail("Every guild mural is finished.", "Todos os murais da guilda estão concluídos.");
      if (listed(data, next)) (current.catalogue ??= {})[next] ??= blank();
      current.event = next;
    } else if (action.type === "community-work-create") {
      if (!illustratedMuralCreation) fail("Mural creation is paused.", "A criação de murais está em pausa.");
      if (!validArtwork(action.mural, data)) fail("Check the image, title and grid.", "Verifica a imagem, o título e a grelha.");
      const reachable = new Set(availableColors(state, data));
      if (Object.keys(action.mural.needs).some(color => !reachable.has(color))) fail("Choose colours available to this community.", "Escolhe cores disponíveis para esta comunidade.");
      const key = Array.from({ length: maxWorks }, (_, i) => "work-" + (i + 1)).find(id => !Object.hasOwn(current.works, id));
      if (!key) fail("The local mural shelf is full.", "A galeria local de murais está cheia.");
      const { name, gridSize, needs, backing } = action.mural;
      current.works[key] = { mural: { id: dir.active + "-" + key, name: name.trim(), gridSize, needs: structuredClone(needs), ...(backing && { backing }) }, filledPixels: {}, painted: {} };
      current.event = key;
    } else fail("Unknown action.", "Ação desconhecida.");
  }

  function mapImage(rgba, size, palette, pigments) {
    if (!sizes.includes(size) || rgba.length !== size * size * 4 || !palette.length) return {};
    const swatches = palette.map(id => {
      const color = parseInt(pigments[id].color.slice(1), 16);
      return [id, color >> 16, (color >> 8) & 255, color & 255];
    });
    const needs = {};
    for (let pixel = 0; pixel < size * size; pixel++) {
      const offset = pixel * 4;
      if (rgba[offset + 3] < 128) continue;
      let best, closest = Infinity;
      for (const [id, r, g, b] of swatches) {
        const meanRed = (rgba[offset] + r) / 2;
        const distance = (2 + meanRed / 256) * (rgba[offset] - r) ** 2 +
          4 * (rgba[offset + 1] - g) ** 2 + (2 + (255 - meanRed) / 256) * (rgba[offset + 2] - b) ** 2;
        if (distance < closest) { closest = distance; best = id; }
      }
      (needs[best] ??= []).push([pixel % size, Math.floor(pixel / size)]);
    }
    return needs;
  }

  return { sizes, text, directory, groupTitle, board, allBoards, complete, credited, event, opened, restore, availableColors, act, mapImage, order, target, illustratedMuralCreation };
})();
