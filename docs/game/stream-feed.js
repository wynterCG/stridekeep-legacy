"use strict";

// The stream feed: what the game tells the streamer's overlay. Nothing here ever writes to Twitch chat:
// a player's feedback is the card in their own game, and the shared feedback is the overlay.
// Two carriers today: a BroadcastChannel (an overlay window in the same browser) and the local server's
// relay (an OBS browser source keeps its own storage, so it reads from the server). A hosted game server
// takes the relay's place later, with the same messages.
globalThis.StrideFeed = (() => {
  const channel = "BroadcastChannel" in globalThis ? new BroadcastChannel("stridekeep-overlay") : null;
  // One message at a time: a server without the relay (a static host, an older local server) answers the first
  // with an error, and nothing more is sent to it. The feed then stays in this browser.
  let relay = Promise.resolve(["localhost", "127.0.0.1"].includes(location.hostname));
  let last = "";

  function send(message) {
    channel?.postMessage(message);
    relay = relay.then(open => open && fetch("api/overlay/feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message), keepalive: true })
      .then(response => response.ok, () => false));
  }
  // An overlay opened after the game asks for the picture it missed.
  channel?.addEventListener("message", ({ data }) => { if (data?.hello && last) channel.postMessage({ snapshot: JSON.parse(last) }); });

  return {
    event(card) {
      card = { ...card, id: crypto.randomUUID() };                    // one card can reach an overlay by more than one carrier
      send({ event: card });
      if (card.find?.item) globalThis.StrideCloud?.show(card.id, card.find.item);   // carrier 3: the overlay of the channel the player is watching
    },
    snapshot(snapshot) {
      const text = JSON.stringify(snapshot);
      if (text === last) return;
      last = text;
      send({ snapshot });
    },
  };
})();
