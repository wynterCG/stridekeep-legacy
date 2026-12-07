"use strict";

// Chat commands: turns one chat message into one game action and one line of result.
// The result is never posted to chat (decision D14): the caller shows it as the card in that player's
// own game, and sends the stream-worthy ones (`rare`) to the streamer's overlay through StrideFeed.
// It holds no state and talks to no service, so the same code can run in a Twitch bot on a server
// and in the browser. The caller owns the save: it passes a state in and stores the one returned.
// A refused command (cooldown, nothing to sell) returns the same state object, untouched.
globalThis.StrideChat = (() => {
  const rules = () => globalThis.StrideRules;
  // Every spelling of a command, Portuguese first. Add an alias here and nowhere else.
  const names = {
    mine: ["minar", "mine"], sell: ["vender", "sell"], crush: ["triturar", "crush"],
    coins: ["moedas", "coins", "saldo"], help: ["ajuda", "help", "comandos"],
  };
  const commandOf = Object.fromEntries(Object.entries(names).flatMap(([command, words]) => words.map(word => [word, command])));
  const quiet = new Set(["Common", "Uncommon"]);     // finds a busy chat does not need announced

  const text = {
    "pt-PT": {
      rarity: { Common: "Comum", Uncommon: "Incomum", Rare: "Raro", "Very Rare": "Muito raro", Exceptional: "Excecional",
        Legendary: "Lendário", Mythic: "Mítico", Artifact: "Artefacto" },
      find: (name, rarity, purity, weight) => `${name} (${rarity}) · Pureza ${purity}% · ${weight} g`,
      wait: time => `Faltam ${time} para voltares a minar.`,
      empty: "Desta vez não saiu nada.",
      unlocked: "Peça nova desbloqueada no guarda-roupa.",
      none: "Ainda não tens nenhum exemplar. Escreve !minar.",
      sold: (name, price, coins) => `${name} vendido por ${price} moedas. Tens ${coins} moedas.`,
      crushed: name => `${name} triturado.`,
      coins: coins => `Tens ${coins} moedas.`,
      help: "Comandos: !minar · !vender · !triturar · !moedas",
      refused: "Não foi possível fazer isso agora.",
    },
    en: {
      rarity: {},
      find: (name, rarity, purity, weight) => `${name} (${rarity}) · Purity ${purity}% · ${weight} g`,
      wait: time => `${time} until you can mine again.`,
      empty: "Nothing this time.",
      unlocked: "New wardrobe piece unlocked.",
      none: "You have no specimen yet. Type !mine.",
      sold: (name, price, coins) => `${name} sold for ${price} coins. You have ${coins} coins.`,
      crushed: name => `${name} crushed.`,
      coins: coins => `You have ${coins} coins.`,
      help: "Commands: !mine · !sell · !crush · !coins",
      refused: "That cannot be done right now.",
    },
  };

  function parse(message) {
    const words = String(message).trim().split(/\s+/);
    if (!words[0].startsWith("!")) return null;
    const command = commandOf[words[0].slice(1).toLowerCase()];
    return command ? { command, args: words.slice(1) } : null;
  }

  // The newest specimen still in the bag: the one a viewer means by "sell it".
  const latest = state => state.items.find(item => item.id === state.latest) ?? state.items.at(-1);

  function run(state, data, message, { now = Date.now(), random = Math.random, lang = "pt-PT" } = {}) {
    const parsed = parse(message);
    if (!parsed) return { state, reply: null, rare: false };
    const say = text[lang] ?? text.en;
    const decimal = (value, digits) => value.toFixed(digits).replace(".", lang === "pt-PT" ? "," : ".");
    const refuse = reply => ({ state, reply, rare: false });
    const { command } = parsed;
    if (command === "help") return refuse(say.help);
    if (command === "coins") return refuse(say.coins(state.coins));
    if (command === "mine") {
      const left = Math.ceil((state.mineReadyAt - now) / 1000);
      if (left > 0) return refuse(say.wait(left < 60 ? left + " s" : Math.ceil(left / 60) + " min"));
      let result;
      try { result = rules().apply(state, data, { type: "mine" }, { now, random }); } catch { return refuse(say.refused); }
      const next = result.state;
      if (result.empty) return { state: next, reply: say.empty, rare: false, empty: true };
      const item = latest(next), mineral = data.minerals[item.mineral];
      return { state: next, rare: !quiet.has(mineral.rarity),
        reply: say.find(mineral.name, say.rarity[mineral.rarity] ?? mineral.rarity, decimal(item.purity / 100, 2), decimal(item.weight / 10, 1)) };
    }
    // sell and crush act on the latest find
    const item = latest(state);
    if (!item) return refuse(say.none);
    const name = data.minerals[item.mineral].name;
    try {
      const next = rules().apply(state, data, { type: command, id: item.id }, { now, random }).state;
      return { state: next, rare: false,
        reply: command === "sell" ? say.sold(name, next.coins - state.coins, next.coins) : say.crushed(name) };
    } catch { return refuse(say.refused); }
  }

  return { parse, run, names };
})();
