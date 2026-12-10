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

  const t = (text, ...values) => globalThis.StrideLocale?.t(text, ...values) ?? text;
  let client = null, user = null, ready = false, timer = 0, sending = false, again = false;
  const button = () => document.getElementById("cloud-account"), status = () => document.getElementById("cloud-status");
  const say = text => { const line = status(); if (line) { line.textContent = text; line.hidden = !text; } };
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };

  function render() {
    const control = button();
    if (!control) return;
    control.hidden = !client;
    control.textContent = user ? t("Sign out · {0}", user.user_metadata?.nickname ?? user.user_metadata?.name ?? "Twitch") : t("Sign in with Twitch");
  }

  async function push() {
    if (!ready || !user) return;
    if (sending) { again = true; return; }
    const raw = read(saveKey);
    if (!raw) return;
    sending = true;
    try {
      const { data, error } = await client.from("saves").upsert({ user_id: user.id, state: JSON.parse(raw) }).select("updated_at").single();
      if (error) throw error;
      write(stampKey, user.id + "|" + data.updated_at);
      say(t("Progress saved to your account."));
    } catch {
      say(t("Could not reach the server. Progress stays in this browser."));
    }
    sending = false;
    if (again) { again = false; changed(); }
  }

  async function sync() {
    const { data: row, error } = await client.from("saves").select("state, updated_at").maybeSingle();
    if (error) return say(t("Could not reach the server. Progress stays in this browser."));
    if (!user) return;
    if (plan(row, read(stampKey), user.id) === "adopt") {
      const local = read(saveKey);
      if (local) write(saveKey + ".before-cloud", local);            // the browser's copy is kept aside, never dropped
      if (write(saveKey, JSON.stringify(row.state)) && write(stampKey, user.id + "|" + row.updated_at)) return location.reload();
      return say(t("Could not reach the server. Progress stays in this browser."));
    }
    ready = true;
    push();
  }

  // shortcut: the last write wins when two devices play at once; move to per-action writes on the server when shared murals arrive.
  function changed() {
    if (!ready || !user) return;
    clearTimeout(timer);
    timer = setTimeout(push, 4000);
  }

  try {
    client = globalThis.supabase.createClient(address, publicKey, { auth: { flowType: "pkce" } });
    client.auth.onAuthStateChange((event, session) => {
      const before = user?.id;
      user = session?.user ?? null;
      render();
      if (!user) { ready = false; return; }
      if (user.id !== before) setTimeout(sync, 0);                   // outside the callback: the client must not be called from inside it
    });
  } catch { client = null; }

  addEventListener("DOMContentLoaded", () => {
    render();
    const failed = new URLSearchParams(location.search).get("error_description");
    if (failed) say(t("Twitch sign-in did not finish. Try again."));
    button()?.addEventListener("click", async () => {
      if (user) { await client.auth.signOut(); say(""); return; }
      const { error } = await client.auth.signInWithOAuth({ provider: "twitch", options: { redirectTo: location.origin + location.pathname } });
      if (error) say(t("Twitch sign-in did not finish. Try again."));
    });
  });
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && timer) { clearTimeout(timer); timer = 0; push(); } });

  return { plan, changed };
})();
