"use strict";

// The Purity Contest screen: the channel's contest, the player's three strikes and the live ranking.
// The server opens the contest, rolls each strike and splits the finds (server/migrations). This page only shows it and
// puts the finds in the bag once the contest is over.
// Classic script: `state`, `data`, `run`, `sprite` and the element helpers come from play.js.
globalThis.StrideContest = (() => {
  const text = StrideCommunity.text, cloud = globalThis.StrideCloud;
  const total = 3, rest = 20000;
  const root = () => byId("contest-view");
  let watched, stop = null, contest = null, loaded = false, busy = false, problem = "", owed = true, collecting = false, announced = null, account = null;

  const problems = {
    "sign-in": ["Sign in with Twitch to enter.", "Entra com a Twitch para participar."],
    closed: ["This contest is over.", "Este concurso já acabou."],
    spent: ["You used your three strikes.", "Já usaste as tuas três batidas."],
    wait: ["Wait a moment before the next strike.", "Espera um momento antes da próxima batida."],
    rest: ["You already entered another channel's contest this hour.", "Já entraste no concurso de outro canal nesta hora."],
    running: ["A contest is already open.", "Já há um concurso aberto."],
    hour: ["You can open one contest an hour.", "Podes abrir um concurso por hora."],
    offline: ["Could not reach the server. Try again.", "Não foi possível contactar o servidor. Tenta outra vez."],
  };
  const left = () => contest ? Math.max(0, contest.endsAt - Date.now()) : 0;
  const clock = ms => { const seconds = Math.ceil(ms / 1000); return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"); };
  const ready = () => { const last = contest?.mine.at(-1); return last ? Math.max(0, contest.shift + Date.parse(last.at) + rest - Date.now()) : 0; };
  const box = (className, ...children) => { const node = element("div", className); node.append(...children.filter(Boolean)); return node; };
  const picture = mineral => Object.assign(element("img"), { src: sprite({ mineral }), alt: "" });

  function follow() {
    const channel = document.documentElement.dataset.watching || cloud?.channel() || null, player = cloud?.channel() ?? null;
    if (player !== account) { account = player; watched = undefined; owed = true; }
    if (channel === watched) return;
    stop?.();
    watched = channel; contest = null; loaded = !channel; problem = "";
    stop = channel ? cloud.contest(channel, next => {
      if (channel !== watched) return;
      contest = next; loaded = true;
      if (contest && left() && announced !== contest.id) {
        announced = contest.id;
        if (!contest.mine.length) StrideNotify({ title: text("Purity Contest", "Concurso de Pureza"), tag: channel,
          lines: [text("The contest is open. You have three strikes, in Tournaments.", "O concurso está aberto. Tens três batidas, em Torneios.")] });
      }
      render();
    }) : null;
    render();
  }

  async function act(call) {
    if (busy) return;
    busy = true; problem = ""; render();
    const answer = await call();
    busy = false;
    problem = answer?.error ?? "";
    render();
  }

  function ranking() {
    const list = element("ol", "contest-board");
    contest.board.forEach((entry, index) => {
      const row = element("li"), mineral = data.minerals[entry.mineral];
      if (!mineral) return;
      row.dataset.rarity = mineral.rarity;
      if (entry.player === account) row.dataset.mine = "";
      row.append(element("b", "", String(index + 1)), picture(entry.mineral),
        box("", element("strong", "", entry.player), element("small", "", t(mineral.name) + " · " + grams(entry.weight))), element("span", "contest-purity", percent(entry.purity)));
      list.append(row);
    });
    return list;
  }

  function strikes(open) {
    const list = element("ul", "contest-strikes"), best = contest.mine.reduce((top, find) => !top || find.purity > top.purity || find.purity === top.purity && find.weight > top.weight ? find : top, null);
    for (let n = 0; n < total; n++) {
      const find = contest.mine[n], row = element("li"), mineral = find && data.minerals[find.mineral];
      if (mineral) {
        row.dataset.rarity = mineral.rarity;
        if (find === best) row.dataset.best = "";
        row.append(picture(find.mineral), element("strong", "", t(mineral.name)), element("span", "contest-purity", percent(find.purity)),
          element("small", "", find === best ? text("Your best: you keep it", "O teu melhor: fica contigo") : text("In the pot", "No pote")));
      } else row.append(element("small", "", open ? text("Strike " + (n + 1), "Batida " + (n + 1)) : text("Not used", "Não usada")));
      list.append(row);
    }
    return list;
  }

  function strikeButton() {
    const node = button("");
    node.id = "contest-strike"; node.className = "primary";
    node.addEventListener("click", () => act(() => cloud.contestStrike()));
    return node;
  }

  function render() {
    const view = root();
    if (!view || byId("tournament").hidden) return;
    const open = left() > 0, focused = document.activeElement?.id, nodes = [];
    const streamer = account && account === watched;
    if (!loaded) nodes.push(element("p", "", text("Looking for the channel's contest…", "A procurar o concurso do canal…")));
    else if (!watched) nodes.push(element("p", "", text("Watch a Twitch channel in the game to see its contests.", "Vê um canal da Twitch no jogo para veres os concursos dele.")));
    if (contest) {
      const heading = box("contest-head", box("", element("small", "", text("Channel", "Canal") + " · " + watched),
        element("h3", "", open ? text("Contest open", "Concurso aberto") : text("Last contest", "Último concurso"))),
        element("strong", "contest-clock"), element("span", "", text(contest.players + (contest.players === 1 ? " player" : " players"), contest.players + (contest.players === 1 ? " jogador" : " jogadores"))));
      heading.querySelector(".contest-clock").id = "contest-clock";
      const own = box("trip-panel", element("h4", "", text("Your strikes", "As tuas batidas")), strikes(open));
      if (open && contest.mine.length < total) own.append(account ? strikeButton() : element("p", "", text(...problems["sign-in"])));
      if (contest.place) own.append(element("p", "contest-place", open ? text("You are in place " + contest.place + ".", "Estás em " + contest.place + ".º lugar.") : text("You finished in place " + contest.place + ".", "Ficaste em " + contest.place + ".º lugar.")));
      nodes.push(heading, box("contest-columns", own, box("trip-panel", element("h4", "", text("Ranking", "Classificação")),
        contest.board.length ? ranking() : element("p", "", open ? text("Nobody has struck yet.", "Ainda ninguém bateu.") : text("Nobody took part.", "Ninguém participou.")))));
    } else if (loaded && watched) nodes.push(element("p", "", text("No contest in this channel yet. The streamer opens it.", "Ainda não houve concurso neste canal. É o streamer que abre.")));
    if (streamer && !open) {
      const start = button(text("Open a Purity Contest", "Abrir Concurso de Pureza"), busy);
      start.id = "contest-open"; start.className = "primary";
      start.addEventListener("click", () => act(async () => { const answer = await cloud.openContest(); return answer === "opened" ? null : { error: answer === "wait" ? "hour" : answer }; }));
      nodes.push(start);
    }
    if (problem) { const line = element("p", "contest-problem", text(...(problems[problem] ?? problems.offline))); line.setAttribute("role", "status"); nodes.push(line); }
    const wins = state.contests.wins;
    if (wins) nodes.push(element("p", "contest-seal", text("Contests won: " + wins, "Concursos ganhos: " + wins)));
    view.replaceChildren(...nodes);
    tick();
    if (focused?.startsWith("contest-")) byId(focused)?.focus({ preventScroll: true });
  }

  function tick() {
    const time = byId("contest-clock"), strike = byId("contest-strike");
    if (time) time.textContent = left() ? clock(left()) : text("Finished", "Terminado");
    if (!strike) return;
    const wait = ready();
    strike.disabled = busy || wait > 0;
    strike.textContent = busy ? text("Striking…", "A bater…") : wait ? text("Next strike in " + Math.ceil(wait / 1000) + " s", "Próxima batida em " + Math.ceil(wait / 1000) + " s") : text("Strike", "Bater");
  }

  // The finds go into the save first and the save to the account; only then is the server told. Asked twice, the save knows the contest.
  async function collect() {
    if (collecting || !owed || !account) return;
    collecting = true;
    try {
      if (!await cloud.flush()) return;                                // the account's own save must be loaded before anything is added to it
      const prizes = await cloud.contestPrizes();
      if (!prizes) return;
      for (const prize of prizes) {
        if (!state.contests.taken.includes(prize.id)) {
          if (!await run({ type: "contest-collect", ...prize })) return;
          const taken = prize.finds.filter(find => find.player !== account).length;
          StrideNotify({ title: text("Purity Contest", "Concurso de Pureza"), tag: text("Place " + prize.place, prize.place + ".º lugar"), lines: [
            text(prize.finds.length + " specimens in your bag.", prize.finds.length + " espécimes no teu saco."),
            ...(taken ? [text(taken + " came from the pot.", taken + (taken === 1 ? " veio" : " vieram") + " do pote.")] : [])] });
        }
        if (!await cloud.flush()) return;
        if (!await cloud.contestReceived(prize.id)) return;
      }
      owed = false;
    } finally { collecting = false; }
  }

  function start() {
    let running = false;
    new MutationObserver(follow).observe(document.documentElement, { attributes: true, attributeFilter: ["data-watching"] });
    follow();
    setInterval(() => {
      follow();                                                        // the account can sign in or out at any moment
      const open = left() > 0;
      if (running && !open) { owed = true; setTimeout(() => cloud.contestRefresh(), 1000 + Math.random() * 3000); render(); }   // spread out, so the whole channel does not ask at once
      running = open;
      tick();
    }, 500);
    setInterval(collect, 5000);
  }

  const waiting = () => left() > 0 && contest.mine.length < total;   // open, with strikes to use
  return { render, start, waiting };
})();
