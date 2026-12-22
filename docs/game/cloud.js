"use strict";

// Sign-in with Twitch and the save kept on the server (Supabase). Signed out, the game plays from this browser as before.
globalThis.StrideCloud = (() => {
  // Both values are public by design: the database only lets a signed-in player read and write their own row.
  const address = "https://zzosfxfagkrrflyxzlfz.supabase.co", publicKey = "sb_publishable_y2FX-f8eWHH21Xs9Eu7Tmw_kh9hnC5X";
  const saveKey = "stridekeep.expedition-playtest.v1", stampKey = "stridekeep.cloud.synced";

  // What to do with the server's row on sign-in. `stamp` records the account and server time of this browser's last sync.
  function plan(row, stamp, userId) {
    if (!row) return "upload";                                       // a new account takes this browser's progress
    return stamp === userId + "|" + row.updated_at ? "upload" : "adopt";  // unchanged on the server since our last sync, or played elsewhere
  }

  if (typeof document === "undefined") return { plan };              // tests read the rule alone

  // The overlay of a Twitch channel listens on a private broadcast channel of that name. Only the server sends there
  // (show_find), for a signed-in player and with their Twitch name: a browser cannot put its own text on a stream.
  const login = value => /^[a-z0-9_]{1,25}$/.test(value ?? "") ? value : null;
  function show(id, find) {
    const channel = login(document.documentElement.dataset.watching);
    if (!client || !user || !channel) return;
    client.rpc("show_find", { channel, card: id, ...find }).then(() => {}, () => {});
  }
  function listen(channel, handler) {
    if (!client || !login(channel)) return false;
    client.channel("overlay:" + channel, { config: { private: true } }).on("broadcast", { event: "card" }, ({ payload }) => handler(payload)).subscribe();
    return true;
  }

  // Shared murals: the server keeps one mural event for each Twitch channel. This browser asks for the murals of the
  // channels the player follows, listens to the one they are watching, and sends each pixel they paint.
  let room = null;
  const mine = () => login(user?.user_metadata?.name?.toLowerCase());   // shown only: the server reads the login from the Twitch identity
  async function murals() {
    if (!client || typeof run !== "function") return;
    const followed = Object.values(StrideCommunity.directory(state).groups).filter(group => group.shared).map(group => group.name);
    const channels = [...new Set([...followed, login(document.documentElement.dataset.watching), mine()].filter(Boolean))];
    if (!channels.length) return;
    const { data: list, error } = await client.rpc("mural_state", { channels });
    if (!error && Array.isArray(list) && list.length) run({ type: "community-sync", murals: list });
  }
  function follow() {
    const channel = login(document.documentElement.dataset.watching);
    if (!client || room?.channel === channel) return;
    if (room) client.removeChannel(room.live);
    room = channel && { channel, live: client.channel("mural:" + channel, { config: { private: true } })
      .on("broadcast", { event: "pixel" }, ({ payload }) => {
        if (typeof run === "function") run({ type: "community-sync", murals: [{ channel, key: payload?.key, pixels: { [payload?.pixel]: payload?.pigment } }] });
      })
      .on("broadcast", { event: "event" }, murals).subscribe() };
    murals();
  }
  async function paint(channel, key, pixels, pigment) {
    const account = user?.id;
    // The stroke holds the save lock, so a slow server must not hold the game for long.
    const saved = client && account && await Promise.race([flush(), new Promise(resolve => setTimeout(resolve, 5000, false))]);
    if (!saved || user?.id !== account) return null;
    // Each cell has its own winner, even in a single brush stroke. A broadcast
    // alone does not identify that winner. Only the RPC can grant credit.
    const results = await Promise.all(pixels.map(async pixel => {
      try {
        const { data, error } = await client.rpc("paint_pixel", { channel, key, pixel, pigment })
          .abortSignal(AbortSignal.timeout(5000));
        if (!error && typeof data === "boolean") return data;
      } catch {
        // The reply may have been lost. Refresh the board without charging for this cell.
      }
      return null;
    }));
    if (user?.id !== account) return null;
    if (results.some(result => !result)) void murals();
    return results;
  }
  // The streamer opens the next mural on their own channel; the game picks it, as in the design.
  async function openEvent() {
    const channel = mine();
    if (!client || !channel) return "sign-in";
    const { data: list, error } = await client.rpc("mural_state", { channels: [channel] });
    if (error) return "offline";
    const now = list?.[0];
    if (now && !now.done) return "running";
    const key = StrideCommunity.order(data).find(id => !(now?.finished ?? []).includes(id));
    if (!key) return "finished";
    const picture = StrideCommunity.target(data, key);
    const { data: answer, error: failed } = await client.rpc("open_mural_event", { key, grid: picture.grid, target: picture.cells });
    if (failed) return "offline";
    await murals();
    return answer;
  }

  // The Purity Contest of a channel, kept up to date: the server's state first, then each strike as it is announced.
  // `handler` gets null when the channel never had one. One contest is followed at a time.
  const better = (a, b) => b.purity - a.purity || b.weight - a.weight;
  let following = null;
  function contest(channel, handler) {
    if (!client || !login(channel)) { handler(null); return () => {}; }
    const here = { channel, now: null, handler, asked: 0 };
    here.refresh = async () => {
      const asked = ++here.asked;
      const { data: found, error } = await client.rpc("contest_state", { channel });
      if (here.stopped || asked !== here.asked) return;
      if (error) { if (!here.now) handler(null); return; }
      // Times come from the server's clock; `shift` turns them into this computer's.
      const shift = found && Date.now() - Date.parse(found.now);
      here.now = found && { ...found, shift, endsAt: Date.parse(found.ends_at) + shift };
      handler(here.now);
    };
    const live = client.channel("contest:" + channel, { config: { private: true } })
      .on("broadcast", { event: "open" }, here.refresh)
      .on("broadcast", { event: "strike" }, ({ payload: strike }) => {
        const now = here.now;
        if (!now || strike?.id !== now.id || !login(strike.player) || !(strike.purity >= 0 && strike.purity <= 10000) || !(strike.weight > 0)) return;
        if (strike.n === 1) now.players++;
        const board = [...now.board, strike].sort(better);               // stable: of two equal finds the earlier stays ahead
        now.board = board.filter((entry, at) => board.findIndex(other => other.player === entry.player) === at).slice(0, 10);
        const at = now.board.findIndex(entry => entry.player === mine());
        if (at >= 0) now.place = at + 1;
        handler(now);
      })
      // Joined, or joined again after a lost connection: ask for what was missed.
      .subscribe(status => { if (status === "SUBSCRIBED") here.refresh(); });
    here.refresh();
    following = here;
    return () => { here.stopped = true; if (following === here) following = null; client.removeChannel(live); };
  }
  async function contestStrike() {
    const here = following;
    if (!here?.now) return { error: "closed" };
    const { data: found, error } = await client.rpc("contest_strike", { match: here.now.id });
    await here.refresh();                                               // also after a lost answer: the strike may have counted
    return error ? { error: "offline" } : found;
  }
  async function openContest() {
    const { data: answer, error } = await client.rpc("open_contest");
    if (!error) await following?.refresh();
    return error ? "offline" : answer;
  }
  async function contestPrizes() {
    const { data: prizes, error } = await client.rpc("contest_prizes");
    return error || !Array.isArray(prizes) ? null : prizes;
  }
  const contestReceived = async id => !(await client.rpc("contest_received", { match: id })).error;

  const t = (text, ...values) => globalThis.StrideLocale?.t(text, ...values) ?? text;
  let client = null, user = null, session = null, timer = 0;
  const button = () => document.getElementById("cloud-account"), status = () => document.getElementById("cloud-status");
  const say = text => { const line = status(); if (line) { line.textContent = text; line.hidden = !text; } };
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };
  const baselineKey = saveKey + ".last-upload";
  const offline = () => say(t("Could not reach the server. Progress stays in this browser."));
  const unreadable = () => say(t("Could not read the save. Sync paused to protect your progress."));

  function usable(raw) {
    if (!raw) return false;
    if (!globalThis.StrideRules || !globalThis.StrideData) return true;
    return StrideRules.restore(raw, StrideData, false) !== false;
  }

  // This script runs before play.js can replace missing progress with a fresh game.
  // An old stamp must never authorize that replacement as an offline edit.
  if (button() && read(stampKey) && !usable(read(saveKey))) write(stampKey, "");

  // Postgres jsonb can return keys in a different order from the original browser save.
  function sameSave(raw, row) {
    if (!raw) return false;
    const canonical = (_, value) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value;
    try {
      return raw === JSON.stringify(row) || JSON.stringify(JSON.parse(raw), canonical) === JSON.stringify(row, canonical);
    } catch { return false; }
  }

  let asked = false;                                                   // whether the browser has told us if there is an account
  function render() {
    const control = button(), enter = document.getElementById("cloud-signin");
    if (enter) enter.hidden = !client || !asked || Boolean(user);
    if (!control) return;
    control.hidden = !client;
    control.textContent = user ? t("Sign out · {0}", user.user_metadata?.nickname ?? user.user_metadata?.name ?? "Twitch") : t("Sign in with Twitch");
  }

  // Tabs of one browser share the save, its stamp and its baseline: only one of them talks to the server at a time.
  function hold() {
    const locks = globalThis.navigator?.locks;
    if (!locks) return Promise.resolve(() => {});
    return new Promise(resolve => {
      locks.request(saveKey + ".cloud", () => new Promise(release => resolve(release))).catch(() => resolve(() => {}));
    });
  }

  // Another tab may have saved since: the shared progress already includes that revision.
  function catchUp(s) {
    const stamp = read(stampKey), revision = stamp?.startsWith(s.id + "|") ? stamp.slice(s.id.length + 1) : null;
    if (!revision || revision === s.version) return;
    s.version = revision;
    s.last = read(baselineKey);
  }

  // Capture the exact row revision that was read. Never retry a failed write with a newer revision.
  async function push(s, checkRevision = false) {
    if (s !== session || !s.ready || s.busy) return;
    let raw = read(saveKey);
    if (!raw || (!checkRevision && raw === s.last)) return;
    let done;
    s.busy = new Promise(resolve => { done = resolve; });
    const release = await hold();
    try {
      if (s !== session) return;
      catchUp(s);
      raw = read(saveKey);
      if (!usable(raw)) { unreadable(); return; }
      const table = client.from("saves");
      let query;
      if (s.version === null) {
        query = table.insert({ user_id: s.id, state: JSON.parse(raw) }).select("updated_at");
      } else {
        // A preflight for an unchanged save only reads its revision. Touching
        // the row here would create conflicts even for a rejected stroke.
        query = raw === s.last ? table.select("updated_at") : table.update({ state: JSON.parse(raw) }).select("updated_at");
        query = query.eq("user_id", s.id).eq("updated_at", s.version);
      }
      const { data, error } = await query.abortSignal(AbortSignal.timeout(12000)).maybeSingle();
      if (s !== session) return;
      if (error && error.code !== "23505") throw error;
      if (!data || error) {
        s.ready = false;
        s.conflicted = true;
        return;
      }
      s.version = data.updated_at;
      s.last = raw;
      remember(s);
      say(t("Progress saved to your account."));
    } catch {
      if (s === session) offline();
      return;
    } finally {
      release();
      s.busy = false;
      done();
      if (s === session && s.conflicted) void sync(s);
    }
    if (s === session && raw !== read(saveKey)) changed();
    return true;
  }

  function remember(s) {
    // Invalidate the previous baseline before replacing it, including on storage quota failure.
    if (write(stampKey, "") && write(baselineKey, s.last)) write(stampKey, s.id + "|" + s.version);
  }

  function adopt(s, row) {
    const raw = read(saveKey);
    if (raw && s.conflicted && !write(saveKey + ".before-cloud." + s.id + "." + Date.now(), raw) && raw !== s.downloaded) {
      offerRecovery(s);
      say(t("Could not keep a backup in this browser. Download your progress before continuing."));
      return;
    }
    const next = JSON.stringify(row.state);
    if (!write(saveKey, next)) { offline(); return; }
    s.last = next;
    s.version = row.updated_at;
    remember(s);
    location.reload();
  }

  function offerRecovery(s) {
    s.conflicted = true;
    s.ready = false;
    say(t("Another save exists on this account. Keep playing locally or load the account progress."));
    if (!s.controls) globalThis.notify?.({ title: "Save conflict. Click your portrait to choose your progress.", error: true });
    s.controls?.remove();
    const controls = document.createElement("span");
    s.controls = controls;
    const action = (label, click) => {
      const control = document.createElement("button");
      control.type = "button";
      control.textContent = t(label);
      control.addEventListener("click", click);
      controls.append(control);
    };
    action("Download local progress", () => {
      const raw = read(saveKey);
      if (!raw) return;
      const link = document.createElement("a");
      link.download = "stridekeep-local-save.json";
      link.href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      s.downloaded = raw;
    });
    action("Load account progress", () => {
      if (session === s) void sync(s, true);    // refresh before replacing, in case the other device kept playing
    });
    status()?.after(controls);
  }

  async function sync(s, accept = false) {
    if (!s || s !== session || s.busy) return;
    s.ready = false;
    let done;
    s.busy = new Promise(resolve => { done = resolve; });
    let loaded = false;
    const release = await hold();
    try {
      if (s !== session) return;
      const { data: row, error } = await client.from("saves").select("state, updated_at").eq("user_id", s.id).abortSignal(AbortSignal.timeout(12000)).maybeSingle();
      if (s !== session) return;
      if (error) throw error;
      if (row && !usable(JSON.stringify(row.state))) { unreadable(); return; }
      const raw = read(saveKey);
      const stamp = read(stampKey);
      const matches = row && sameSave(raw, row.state);
      if (row && !matches && (accept || plan(row, stamp, s.id) === "adopt")) {
        const previous = stamp?.startsWith(s.id + "|") ? read(baselineKey) : null;
        if (!accept && raw && (s.conflicted || raw !== previous)) {
          offerRecovery(s);
          return;
        }
        adopt(s, row);
        return;
      }
      s.conflicted = false;
      s.controls?.remove();
      s.controls = null;
      s.version = row?.updated_at ?? null;
      if (!row) write(stampKey, "");
      s.last = matches ? raw : null;
      if (!matches && row && stamp === s.id + "|" + row.updated_at) s.last = read(baselineKey);
      if (row && s.last === raw) remember(s);
      s.ready = true;
      loaded = true;
    } catch { if (s === session) offline(); }
    finally { release(); s.busy = false; done(); }
    if (loaded) void push(s);
  }

  async function flush() {
    const s = session;
    if (!s || s.conflicted) return false;
    while (s.busy) await s.busy;
    if (s !== session || !s.ready || s.conflicted) return false;
    const saved = await push(s, true);
    return saved === true && s === session && s.ready && s.last === read(saveKey);
  }

  function changed(immediate = false) {
    const s = session;
    if (!s || s.controls) return;
    if (immediate === true && s.ready) {
      clearTimeout(timer);
      timer = 0;
      void push(s);
      return;
    }
    if (timer) return;                                                // steady play must not keep putting the upload off
    timer = setTimeout(() => { timer = 0; if (s.ready) void push(s); else void sync(s); }, 4000);
  }

  // Pixels from the server are not progress of this account. Move the baseline with them, so they neither cause
  // an upload nor make an idle device look changed.
  function received(before) {
    const s = session, raw = read(saveKey);
    if (!s || !before || read(baselineKey) !== before || !write(baselineKey, raw)) return;
    if (s.last === before) s.last = raw;
  }

  try {
    client = globalThis.supabase.createClient(address, publicKey, { auth: { flowType: "pkce" } });
    client.auth.onAuthStateChange((event, authSession) => {
      const before = user?.id;
      user = authSession?.user ?? null;
      asked = true;
      render();
      if (user?.id === before) return;
      clearTimeout(timer);
      timer = 0;
      session?.controls?.remove();
      say("");
      session = user && button() ? { id: user.id, ready: false, busy: false, conflicted: false } : null;
      const current = session;
      if (current) setTimeout(() => sync(current), 0);                   // outside the callback: the client must not be called from inside it
      if (current) setTimeout(murals, 0);                  // a streamer sees their own channel's mural
    });
  } catch { client = null; }

  addEventListener("DOMContentLoaded", () => {
    render();
    const failed = new URLSearchParams(location.search).get("error_description");
    if (failed) say(t("Twitch sign-in did not finish. Try again."));
    document.getElementById("cloud-signin")?.addEventListener("click", () => button().click());
    button()?.addEventListener("click", async () => {
      if (user) { await client.auth.signOut(); say(""); return; }
      const { error } = await client.auth.signInWithOAuth({ provider: "twitch", options: { redirectTo: location.origin + location.pathname } });
      if (error) say(t("Twitch sign-in did not finish. Try again."));
    });
  });
  addEventListener("online", changed);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && timer && session?.ready) { clearTimeout(timer); timer = 0; void push(session); }
  });

  if (client && document.getElementById("mural")) {                   // the game page, not the overlay
    new MutationObserver(follow).observe(document.documentElement, { attributes: true, attributeFilter: ["data-watching"] });
    addEventListener("load", () => { follow(); murals(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") murals(); });
  }
  return { plan, changed, received, flush, show, listen, paint, openEvent, contest, contestStrike, openContest, contestPrizes, contestReceived, contestRefresh: () => following?.refresh(), channel: mine, name: () => user?.user_metadata?.nickname ?? user?.user_metadata?.name ?? null };
})();
