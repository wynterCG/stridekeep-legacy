"use strict";

// The wardrobe stacks pixel-art layers that were all drawn on one 144 × 192 body, so they line up
// to the pixel. Each piece is an atlas: the art above, the mask of its dyeable cloth below.
// The layers come from projects/stridekeep/art/character-pixel/layers.py.
globalThis.drawStrideCharacter = (() => {
  const width = 640, height = 880;      // the frame the rest of the game lays the figure out in
  const W = 144, H = 192, scale = 4;
  // A piece's file is its id in lower case with hyphens (see art/character-pixel/wardrobe).
  const file = id => id === "Miner’s cap" ? "cap" : id.toLowerCase().replaceAll(" ", "-");
  const skins = { Porcelain: [246, 205, 178], Umber: [165, 102, 60], Ebony: [110, 68, 41] };
  const linen = "#b9ae98", workBrown = "#7a5c3e", hairBrown = "#6b4a2b";
  // Hats that close over the head are drawn together with the hair under them, one picture per
  // pair (art/character-pixel/wardrobe/combos.py), so every hat sits properly on every hair.
  // A band, goggles or a crown sits on any hair as it is; a hood covers the hair completely.
  const drawnWithHair = new Set(["cap", "watch-cap", "pith-helmet", "beret", "baker", "trail", "trapper",
    "peaked", "bowler", "cowboy", "bucket", "fedora", "bandana", "kepi", "turban", "nightcap", "hard-hat", "straw"]);
  const onHair = new Set(["headband", "goggles", "crown"]);
  const images = new Map();
  const requests = new WeakMap();

  function load(name) {
    if (!images.has(name)) {
      const image = new Image();
      image.src = "game/character/pixel/" + name + ".png";
      const ready = image.decode().then(() => {
        const canvas = surface(image.width, image.height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, image.width, image.height).data;
      }).catch(error => {
        if (images.get(name) === ready) images.delete(name);
        throw error;
      });
      images.set(name, ready);
    }
    return images.get(name);
  }

  function surface(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }

  const rgb = colour => [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16));
  const light = (data, at) => (data[at] * .299 + data[at + 1] * .587 + data[at + 2] * .114) / 255;

  // A dyed colour at one step of the grey shading. A plain multiply keeps one hue in every step,
  // which reads flat; painted ramps shift hue as they change value. Below the base shade the hue
  // turns toward blue-violet and the colour gets a little richer; above it the hue turns toward
  // yellow and the colour pales, as the body's own skin ramp does (32° in the light, 28° at the
  // base, 12° in deep shadow). The value is the plain multiply's, so light and dark stay put.
  function tint(colour, shade) {
    const [r, g, b] = colour.map(value => Math.min(255, value * shade) / 255);
    const max = Math.max(r, g, b), chroma = max - Math.min(r, g, b);
    if (!chroma) return [r * 255, g * 255, b * 255];
    let hue = 60 * (max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4);
    let saturation = chroma / max;
    const turn = (target, degrees) => {
      const gap = (target - hue + 540) % 360 - 180;
      hue = (hue + Math.sign(gap) * Math.min(Math.abs(gap), degrees) + 360) % 360;
    };
    if (shade < 1) {
      turn(265, 35 * (1 - shade));
      saturation = Math.min(1, saturation * (1 + .25 * (1 - shade)));
    } else {
      turn(55, 30 * (shade - 1));
      saturation *= 1 - .3 * (shade - 1);       // more, and light cloth turns chalky
    }
    const channel = n => {
      const k = (n + hue / 60) % 6;
      return 255 * max * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)));
    };
    return [channel(5), channel(3), channel(1)];
  }

  // The body's own orange tones, as layers.py finds them.
  function isSkin(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return max > 0 && (max - min) / max > .3 && max / 255 > .45 && r > g && g > b;
  }

  // `finishes` notes, for each pixel left showing, the finish of the paint on it (see `shine`).
  function paint(figure, pixels, finishes) {
    for (let at = 0; at < W * H * 4; at += 4) {
      if (pixels[at + 3] < 128) continue;
      figure[at] = pixels[at]; figure[at + 1] = pixels[at + 1]; figure[at + 2] = pixels[at + 2]; figure[at + 3] = 255;
      if (finishes) finishes[at / 4] = pixels.finish?.[at / 4] ?? 0;
    }
  }

  // The finish of a rare pigment, as light added to a painted pixel at one moment (seconds):
  // 1 sparkle, glints three pixels across, each at its own moment; 2 metallic, a band of light that crosses the piece;
  // 3 radiant, the colour pulses.
  const noise = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  function shine(finish, x, y, t) {
    if (finish === 2) { const band = (((x + y) - t * 26) % 120 + 120) % 120; return band < 9 ? .55 * (1 - Math.abs(band - 4.5) / 4.5) : 0; }
    if (finish === 3) return .16 + .3 * (.5 + .5 * Math.sin(t * 2.6 + (x + y) * .12));
    const gx = Math.floor(x / 3), gy = Math.floor(y / 3), glint = Math.sin(t * 1.9 + noise(gx, gy) * 60);
    return glint > .94 && noise(gy, gx) > .55 ? (glint - .94) * 14 : 0;
  }
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Dye the grey cloth: its shading stays, its colour becomes the pigment.
  // Hair atlases carry a third tile marking the part that hangs behind the body: `behind` picks
  // that part (true) or the rest (false); leave it out for the whole piece.
  // `painted` holds what the player painted on the cloth: for each pixel 0, or a colour as 0x1000000 + rgb,
  // plus its finish (0 to 3) times 0x2000000. The result carries the finishes it used as `finish`.
  function piece(atlas, colour, hidden, behind, painted) {
    const out = new Uint8ClampedArray(W * H * 4), mask = W * H * 4, back = W * H * 8;
    const dye = colour && rgb(colour);
    for (let at = 0; at < W * H * 4; at += 4) {
      if (atlas[at + 3] < 128 || hidden?.[at / 4]) continue;
      if (behind !== undefined && Boolean(atlas[back + at + 3]) !== behind) continue;
      out[at + 3] = 255;
      const own = atlas[mask + at + 3] && painted?.[at / 4];
      if (own) {
        if (own >>> 25) (out.finish ??= new Uint8Array(W * H))[at / 4] = own >>> 25;
        out.set(tint([own >> 16 & 255, own >> 8 & 255, own & 255], Math.min(1.35, light(atlas, at) / .62)), at);
      } else if (dye && atlas[mask + at + 3]) {
        out.set(tint(dye, Math.min(1.35, light(atlas, at) / .62)), at);
      } else for (let channel = 0; channel < 3; channel++) out[at + channel] = atlas[at + channel];
    }
    return out;
  }

  // Under a hat only the hair that falls below the hat shows: on the neck, shoulders and back.
  // Hats are drawn for a bare head, so hair level with the crown or the brim would bulge out
  // around them. The line is the hat's brim (its widest row, never lower than the brows), or
  // the hat's own lower edge where that hangs lower, as ear flaps do.
  function underHatLine(hat) {
    let brim = 0, widest = 0;
    for (let y = 0; y < 31; y++) {
      let width = 0;
      for (let x = 0; x < W; x++) if (hat[(y * W + x) * 4 + 3] >= 128) width++;
      if (width >= widest && width) { widest = width; brim = y; }
    }
    const hidden = new Uint8Array(W * H);
    for (let x = 0; x < W; x++) {
      let line = brim;
      for (let y = H - 1; y > brim; y--) if (hat[(y * W + x) * 4 + 3] >= 128) { line = y; break; }
      for (let y = 0; y <= line; y++) hidden[y * W + x] = 1;
    }
    return hidden;
  }

  function drawExhibitedLook(ctx, frame, mural) {
    const w = width, h = height;
    const x = 24, y = 122;
    const size = 224;
    ctx.save();
    ctx.scale(ctx.canvas.width / w, ctx.canvas.height / h);

    // Keep the finished mural legible beside the miner's silhouette.
    // Use a soft pool of gallery light so the wall blends into the wardrobe stage.
    const light = ctx.createRadialGradient(x + size / 2, y + size / 2, size / 3,
      x + size / 2, y + size / 2, size * 1.65);
    light.addColorStop(0, "rgba(190, 153, 107, .24)");
    light.addColorStop(1, "rgba(190, 153, 107, 0)");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#202124";
    ctx.fillRect(x - 7, y - 6, size + 16, size + 17);
    ctx.fillStyle = "#9a7855";
    ctx.fillRect(x - 6, y - 6, size + 12, size + 12);
    ctx.fillStyle = "#433b36";
    ctx.fillRect(x - 3, y - 3, size + 6, size + 6);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mural, x, y, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(frame, 111, 60, width * .88, height * .88);
    ctx.restore();
  }

  const draw = async function draw(canvas, look, scarf, equipped, portrait = false, garmentDye, mural = null,
      hairColour, trouserColour, painted = null) {
    const top = file(look.jacket || "Field jacket");
    const trousers = look.trousers || "work-pants";
    const boots = look.boots || "work-boots";
    const face = look.head || "base";
    const hat = !look.hat || look.hat === "Bareheaded" ? null : file(look.hat);
    const hair = file(look.hair || "Crop");
    const pair = hat && drawnWithHair.has(hat) ? "combos/" + hair + "+" + hat : null;
    const whiskers = !look.face || look.face === "Clean-shaven" || look.face === "Freckles" ? null : file(look.face);
    const key = [top, garmentDye, trousers, trouserColour, boots, face, hair, hat, hairColour,
      look.face, look.skin, scarf, equipped, portrait && canvas.width, painted?.key].join("|");
    const previous = requests.get(canvas);
    if (previous?.key === key && previous.mural === mural) return;
    const request = { key, mural };
    requests.set(canvas, request);
    canvas.dataset.art = "loading";
    canvas.setAttribute("aria-busy", "true");
    try {
      // A pair that failed its checks has no picture: fall back to the separate hair and hat.
      const drawn = pair && await load(pair).catch(() => null);
      const names = { body: "body", face, pick: "pick-" + equipped, trousers, boots, top,
        hair: drawn || hat === "hood" ? null : hair, hat: drawn ? null : hat,
        freckles: look.face === "Freckles" && "freckles", beard: whiskers, scarf: scarf && "scarf" };
      const entries = await Promise.all(Object.entries(names).map(async ([slot, name]) => [slot, name ? await load(name) : null]));
      if (requests.get(canvas) !== request) return;
      const parts = Object.fromEntries(entries);
      if (drawn) parts.hair = drawn;          // hair and hat in one piece; only the hair is dyed
      const hairTint = hairColour || hairBrown;

      const figure = new Uint8ClampedArray(W * H * 4);
      paint(figure, parts.body);
      paint(figure, parts.face);
      if (parts.freckles) paint(figure, parts.freckles);
      const tone = skins[look.skin];
      if (tone) for (let at = 0; at < figure.length; at += 4) {
        if (!figure[at + 3] || !isSkin(figure[at], figure[at + 1], figure[at + 2])) continue;
        figure.set(tint(tone, Math.min(1.3, light(figure, at) / .66)), at);
      }
      const stack = new Uint8ClampedArray(W * H * 4), finishes = new Uint8Array(W * H);
      paint(stack, parts.pick);                      // the pickaxe only shows around the body
      paint(stack, figure);
      // Long hair falls behind the body: under every garment.
      // The hair is never cut for a hat: the hat is simply drawn on top of it.
      const tucked = parts.hat && !drawn && !onHair.has(hat) ? underHatLine(parts.hat) : null;
      if (parts.hair) paint(stack, piece(parts.hair, hairTint, tucked, true), finishes);
      // Trouser legs are wider than a boot, so their hems would show beside it: tuck them in.
      let bootTop = 0;
      while (bootTop < H && !parts.boots.subarray(bootTop * W * 4, (bootTop + 1) * W * 4).some((value, at) => at % 4 === 3 && value >= 128)) bootTop++;
      const legs = piece(parts.trousers, trousers === "work-pants" ? workBrown : trouserColour || linen, null, undefined, painted?.trousers);
      legs.fill(0, Math.min(H, bootTop + 5) * W * 4);
      paint(stack, legs, finishes);
      paint(stack, piece(parts.boots), finishes);
      paint(stack, piece(parts.top, garmentDye || linen, null, undefined, painted?.jacket), finishes);
      if (parts.scarf) paint(stack, piece(parts.scarf, scarf, null, undefined, painted?.scarf), finishes);
      if (parts.hair) paint(stack, piece(parts.hair, hairTint, tucked, false), finishes);
      if (parts.hat) {
        const worn = piece(parts.hat, hat === "cap" ? null : linen, null, undefined, painted?.hat);
        // A crown rests on top of the hair, a little higher than on a bare head.
        if (hat === "crown") worn.copyWithin(0, W * 4 * 2);
        paint(stack, worn, finishes);
      }
      // A beard lies over everything: scarf, collar, hood and hat straps.
      if (parts.beard) paint(stack, piece(parts.beard, hairTint), finishes);

      const small = surface(W, H), frame = surface(width, height);
      const show = pixels => {
        small.getContext("2d").putImageData(new ImageData(pixels, W, H), 0, 0);
        const ctx = frame.getContext("2d");
        ctx.clearRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(small, (width - W * scale) / 2, 20, W * scale, H * scale);
        const target = canvas.getContext("2d");
        target.clearRect(0, 0, canvas.width, canvas.height);
        target.imageSmoothingEnabled = false;
        if (portrait) {
          // The face and its hat, about 60 art pixels across, at a whole number of canvas pixels for each art pixel.
          const step = Math.max(1, Math.floor(canvas.width / 56)), across = canvas.width / step;
          target.drawImage(small, Math.round((W - across) / 2), Math.max(0, Math.round((64 - across) * .4)), across, across, 0, 0, canvas.width, canvas.height);
        } else if (mural) drawExhibitedLook(target, frame, mural);
        else target.drawImage(frame, 0, 0, canvas.width, canvas.height);
      };
      show(stack);
      // Paint with a finish moves: about ten pictures a second, for as long as this look stays on a canvas in the page.
      const lit = [...finishes.keys()].filter(at => finishes[at]);
      if (lit.length && !still) {
        const moving = new Uint8ClampedArray(stack);
        let last = 0;
        const tick = now => {
          if (requests.get(canvas) !== request || !canvas.isConnected) return;
          requestAnimationFrame(tick);
          if (now - last < 100 || !canvas.offsetParent) return;
          last = now;
          for (const at of lit) {
            const lift = shine(finishes[at], at % W, Math.floor(at / W), now / 1000);
            for (let c = 0; c < 3; c++) moving[at * 4 + c] = stack[at * 4 + c] + (255 - stack[at * 4 + c]) * lift;
          }
          show(moving);
        };
        requestAnimationFrame(tick);
      }
      canvas.dataset.art = "ready";
      canvas.setAttribute("aria-busy", "false");
    } catch (error) {
      if (requests.get(canvas) !== request) return;
      requests.delete(canvas);
      canvas.dataset.art = "unavailable";
      canvas.setAttribute("aria-busy", "false");
      throw error;
    }
  };
  draw.tint = tint;      // for the tests
  // For the paint editor: a piece's atlas, the piece drawn alone, and the file of a piece.
  Object.assign(draw, { atlas: load, piece, file, W, H, linen, workBrown, shine });
  return draw;
})();
