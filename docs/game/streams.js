"use strict";

(() => {
  const { language, t } = globalThis.StrideLocale;
  const byId = (id) => document.getElementById(id);
  const channelName = (value) => typeof value === "string" && /^[a-z0-9_]{1,25}$/i.test(value) ? value.toLowerCase() : null;
  const requestedChannel = channelName(new URL(location.href).searchParams.get("channel"));

  // Old stream bookmarks and the Workspace card now enter the same game screen.
  const legacyLink = byId("watch-home-link");
  if (legacyLink) {
    const target = new URL(legacyLink.href);
    target.searchParams.set("lang", language);
    if (requestedChannel) target.searchParams.set("channel", requestedChannel);
    legacyLink.href = target;
    location.replace(target.href);
    return;
  }

  const panel = byId("watch-stream");
  if (!panel) return;
  panel.innerHTML = `
    <div class="watch-heading">
      <h2 id="video-title">Twitch</h2>
      <a id="stream-placeholder" class="stream-placeholder" target="_blank" rel="noopener" data-stream-text hidden>Open video on Twitch</a>
      <button type="button" id="stop-stream" hidden data-stream-text>Close player</button>
    </div>
    <div id="stream-bridge" class="watch-bridge" hidden>
      <p id="bridge-message"></p>
      <a id="stream-preview" class="stream-preview" target="_blank" rel="noopener" data-stream-text>Open Watch and play</a>
    </div>
    <details id="stream-chooser" class="watch-chooser" open>
      <summary id="choose-channel-label" data-stream-text>Choose a channel</summary>
      <div class="channel-controls">
        <form id="stream-direct" class="stream-form">
          <label for="direct-channel" data-stream-text>Twitch channel name or link</label>
          <div class="stream-form-row">
            <input type="text" id="direct-channel" name="channel" maxlength="300" autocomplete="off" spellcheck="false" required>
            <button type="submit" id="watch-channel" data-stream-text>Open channel</button>
          </div>
          <p id="stream-feedback" class="stream-notice" role="status"></p>
        </form>
        <details id="channel-directory" hidden>
          <summary data-stream-text>Live channels</summary>
          <form id="stream-search" class="stream-form">
            <label for="stream-query" data-stream-text>Channel or category</label>
            <div class="stream-form-row">
              <input type="search" id="stream-query" name="query" maxlength="100" required disabled>
              <button type="submit" id="search-channels" data-stream-text disabled>Search</button>
            </div>
          </form>
          <p id="search-feedback" class="stream-notice" role="status"></p>
          <ul id="stream-results" class="stream-results"></ul>
        </details>
      </div>
    </details>
    <div id="stream-player" class="stream-player"></div>`;
  for (const node of panel.querySelectorAll("[data-stream-text]")) node.textContent = t(node.textContent);
  const chooser = byId("stream-chooser");
  const player = byId("stream-player");
  const chat = byId("stream-chat");
  const chatActions = byId("stream-chat-actions");
  const expandChat = byId("expand-stream-chat");
  const standaloneChat = byId("standalone-chat");
  const chatPlaceholder = byId("stream-chat-placeholder");
  const placeholder = byId("stream-placeholder");
  const results = byId("stream-results");
  const search = byId("search-channels");
  const query = byId("stream-query");
  const direct = byId("direct-channel");
  if (requestedChannel) direct.value = requestedChannel;
  direct.placeholder = "twitch.tv/…";
  results.setAttribute("aria-label", t("Live channels"));

  // Reserve exactly the exposed stage during height changes, including pointer drags.
  // offsetHeight is in layout pixels; a measured box would count the large-monitor zoom twice.
  const backdrop = byId("panorama-backdrop");
  const drawer = byId("panorama-drawer");
  const fitAboveDrawer = () => backdrop.style.setProperty("--watch-rail-height", drawer.offsetHeight + "px");
  new ResizeObserver(fitAboveDrawer).observe(drawer);
  fitAboveDrawer();

  const mobileReport = location.pathname.startsWith("/mobile/view/");
  const localReport = !location.hostname || /^(\/mobile)?\/view\//.test(location.pathname);
  if (localReport || window !== window.top) {
    chooser.hidden = true;
    chatPlaceholder.textContent = t("Open the standalone site to use stream chat.");
    byId("stream-bridge").hidden = false;
    const link = byId("stream-preview");
    const message = localReport && !mobileReport
      ? "Run the local preview on this computer, then open it to watch while playing."
      : "To watch on this device, open the standalone Stridekeep site in a browser.";
    byId("bridge-message").textContent = t(message);
    if (mobileReport) {
      // The desktop launcher only listens on loopback; a phone's localhost is the phone itself.
      link.hidden = true;
    } else {
      const target = localReport ? new URL("http://localhost:8788/") : new URL(location.href);
      target.hash = "watch";
      target.searchParams.set("lang", language);
      if (requestedChannel) target.searchParams.set("channel", requestedChannel);
      link.href = target;
    }
    return;
  }

  let current = null;
  let checkedSearch = false;
  const directory = byId("channel-directory");
  const recentKey = "stridekeep.recent-channels.v1";
  let recent = [];
  try {
    const stored = JSON.parse(localStorage.getItem(recentKey));
    if (Array.isArray(stored)) recent = stored.map(channelName).filter(Boolean).slice(0, 3);
  } catch { /* Channel selection also works in private browsing. */ }
  const suggestions = document.createElement("section");
  suggestions.className = "watch-channel-suggestions";
  chatPlaceholder.after(suggestions);
  const publicChannels = {
    twitch: { name: "Twitch", detail: "Official Twitch channel" },
    gamesdonequick: { name: "Games Done Quick", detail: "Speedrunning marathons" },
  };

  function showChannels(label, choices) {
    if (!choices.length) return;
    const heading = document.createElement("h3");
    heading.textContent = t(label);
    const list = document.createElement("div");
    for (const login of choices) {
      const button = document.createElement("button");
      button.type = "button";
      const info = Object.hasOwn(publicChannels, login) ? publicChannels[login] : null;
      const monogram = document.createElement("span");
      monogram.className = "channel-monogram";
      monogram.setAttribute("aria-hidden", "true");
      monogram.textContent = (info?.name ?? login).slice(0, 1).toUpperCase();
      const title = document.createElement("strong");
      title.textContent = info?.name ?? login;
      button.append(monogram, title);
      if (info) {
        const detail = document.createElement("small");
        detail.textContent = t(info.detail);
        button.append(detail);
      }
      button.addEventListener("click", () => watch(login, info?.name ?? login));
      list.append(button);
    }
    suggestions.append(heading, list);
  }

  function renderSuggestions() {
    suggestions.replaceChildren();
    if (requestedChannel && !recent.includes(requestedChannel)) showChannels("Shared channel", [requestedChannel]);
    showChannels("Recently opened", recent);
    if (!recent.length) {
      showChannels("Channels to explore", ["twitch", "gamesdonequick"].filter(login => login !== requestedChannel));
    }
  }
  renderSuggestions();

  let restoreThird = false;
  function setChatExpanded(expanded) {
    chat.toggleAttribute("data-expanded", expanded);
    expandChat.setAttribute("aria-expanded", String(expanded));
    expandChat.textContent = t(expanded ? "Reduce chat" : "Expand chat");
    if (expanded && panel.hasAttribute("data-chat-first") && drawer.dataset.height === "third") {
      restoreThird = true;
      StridePanorama.setHeight("bar");
    } else if (!expanded && restoreThird) {
      restoreThird = false;
      if (drawer.dataset.height === "bar") StridePanorama.setHeight("third");
    }
    if (current) renderPlayer();
  }

  expandChat.addEventListener("click", () => setChatExpanded(!chat.hasAttribute("data-expanded")));
  setChatExpanded(false);

  function directLogin(value) {
    const input = value.trim().replace(/^@/, "");
    const login = channelName(input);
    if (login) return login;
    const address = /^(www\.|m\.)?twitch\.tv\//i.test(input) ? `https://${input}` : input;
    try {
      const url = new URL(address);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port ||
          !["twitch.tv", "www.twitch.tv", "m.twitch.tv"].includes(url.hostname)) return null;
      return channelName(url.pathname.replace(/^\/|\/$/g, ""));
    } catch {
      return null;
    }
  }

  function renderPlayer() {
    // A covered or transitioning stage need not reload the active player.
    if (!panel.hidden && current && (backdrop.inert || player.clientWidth === 0)) return;
    const portrait = matchMedia("(max-width: 760px) and (orientation: portrait)").matches;
    // A stacked Twitch player needs 300 px plus its controls and a readable chat below.
    const roomForBoth = !portrait || (backdrop.clientHeight >= 680 && !chat.hasAttribute("data-expanded"));
    const fits = player.clientWidth >= 400 && roomForBoth;
    const display = !panel.hidden && current && fits;
    const chatFirst = !panel.hidden && current && !fits;
    panel.toggleAttribute("data-chat-first", Boolean(chatFirst));
    placeholder.hidden = !chatFirst;
    if (chatFirst) placeholder.href = `https://www.twitch.tv/${current.login}`;
    else placeholder.removeAttribute("href");
    if (display && player.firstElementChild?.dataset.channel === current.login) return;
    if (!display) {
      if (player.firstChild) player.replaceChildren();
      return;
    }
    const url = new URL("https://player.twitch.tv/");
    url.search = new URLSearchParams({ channel: current.login, parent: location.hostname, autoplay: "false" });
    const frame = document.createElement("iframe");
    frame.title = `${t("Twitch live video")} · ${current.name}`;
    frame.dataset.channel = current.login;
    frame.width = "400";
    frame.height = "300";
    frame.allowFullscreen = true;
    frame.src = url;
    player.replaceChildren(frame);
  }

  function renderEmbeds() {
    renderPlayer();
    const channel = !panel.hidden && current;
    panel.toggleAttribute("data-channel-selected", Boolean(current));
    chatPlaceholder.hidden = Boolean(channel);
    suggestions.hidden = Boolean(channel);
    chatActions.hidden = !channel;
    if (!channel) {
      if (chat.firstChild) chat.replaceChildren();
      standaloneChat.removeAttribute("href");
      return;
    }
    if (chat.firstElementChild?.dataset.channel === channel.login) return;
    standaloneChat.href = `https://www.twitch.tv/popout/${channel.login}/chat`;
    const url = new URL(`https://www.twitch.tv/embed/${channel.login}/chat`);
    url.searchParams.set("parent", location.hostname);
    url.searchParams.set("darkpopout", "");
    const frame = document.createElement("iframe");
    frame.title = `${t("Stream chat")} · ${channel.name}`;
    frame.dataset.channel = channel.login;
    frame.setAttribute("sandbox", "allow-storage-access-by-user-activation allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-modals");
    frame.src = url;
    chat.replaceChildren(frame);
  }

  function watch(login, name) {
    if (current?.login !== login && chat.hasAttribute("data-expanded")) setChatExpanded(false);
    current = login ? { login, name } : null;
    document.documentElement.dataset.watching = login ?? "";          // the stream feed sends this channel's overlay the finds
    byId("video-title").textContent = current ? current.name : "Twitch";
    byId("stop-stream").hidden = !current;
    byId("choose-channel-label").textContent = t(current ? "Change channel" : "Choose a channel");
    chooser.open = !current;
    byId("stream-feedback").textContent = "";
    for (const button of results.querySelectorAll("button")) {
      if (button.dataset.channel === login) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    if (current) {
      direct.value = login;
      recent = [login, ...recent.filter(previous => previous !== login)].slice(0, 3);
      try { localStorage.setItem(recentKey, JSON.stringify(recent)); } catch { /* Memory still works. */ }
      renderSuggestions();
    }
    renderEmbeds();
    if (current) byId("choose-channel-label").focus({ preventScroll: true });
    else direct.focus({ preventScroll: true });
  }

  byId("stop-stream").addEventListener("click", () => watch(null));
  byId("stream-direct").addEventListener("submit", (event) => {
    event.preventDefault();
    const login = directLogin(direct.value);
    if (login) watch(login, Object.hasOwn(publicChannels, login) ? publicChannels[login].name : login);
    else byId("stream-feedback").textContent = t("Enter a Twitch channel name or a link to its channel page.");
  });

  const feedback = (message) => { byId("search-feedback").textContent = t(message); };
  const errors = {
    twitch_not_configured: "Search is unavailable here. Open a channel by its Twitch name or link.",
    invalid_query: "Enter a channel name or category.",
    twitch_rate_limited: "Twitch is limiting searches. Try again shortly.",
  };
  const unavailable = "Search is temporarily unavailable. You can still open a channel by name or link.";
  async function enableSearch() {
    if (panel.hidden || checkedSearch) return;
    checkedSearch = true;
    try {
      const response = await fetch("api/twitch/status", { signal: AbortSignal.timeout(3000) });
      if (response.ok && (await response.json()).configured === true) {
        query.disabled = search.disabled = false;
        directory.hidden = false;
        return;
      }
    } catch {
      // Opening a known channel works without the search service.
      // A launcher that was still starting gets another try when the player comes back to Watch.
      checkedSearch = false;
    }
  }

  byId("stream-search").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (search.disabled) return;
    const term = query.value.trim();
    if (!term) return feedback(errors.invalid_query);
    search.disabled = true;
    results.replaceChildren();
    feedback("Searching live channels…");
    try {
      const url = new URL("api/twitch/search", location.href);
      url.searchParams.set("q", term);
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const payload = await response.json();
      if (!response.ok) return feedback(errors[payload.error] ?? unavailable);
      for (const result of payload.channels) {
        const login = channelName(result.login);
        if (!login) continue;
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.channel = login;
        button.className = "stream-result";
        const name = document.createElement("strong");
        name.textContent = result.name;
        const title = document.createElement("span");
        title.textContent = result.title;
        const category = document.createElement("small");
        category.textContent = result.category;
        button.append(name, title, category);
        button.addEventListener("click", () => watch(login, result.name));
        if (current?.login === login) button.setAttribute("aria-current", "true");
        row.append(button);
        results.append(row);
      }
      feedback(results.children.length ? "" : "No live channels found.");
    } catch {
      feedback(unavailable);
    } finally {
      search.disabled = false;
    }
  });

  // Resizing the video never disconnects the chat. Leaving Watch mode releases both embeds.
  const watchSize = new ResizeObserver(renderPlayer);
  watchSize.observe(player);
  watchSize.observe(backdrop);
  new MutationObserver(() => {
    renderEmbeds();
    enableSearch();
  }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  enableSearch();
})();
