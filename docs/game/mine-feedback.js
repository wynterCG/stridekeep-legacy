"use strict";

// Local presentation preferences never enter the player's save or cloud sync.
globalThis.StrideFeedback = (() => {
  const pt = StrideLocale.language === "pt-PT";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const stage = document.getElementById("panorama-stage");
  const drawer = document.getElementById("panorama-drawer");
  const scene = document.querySelector(".overlook-scene");

  function preference(id, label, initial, changed) {
    const key = "stridekeep." + id;
    const button = document.getElementById(id);
    let active = initial;
    try { active = (localStorage.getItem(key) ?? String(initial)) === "true"; } catch {}
    function render() {
      button.hidden = false;
      button.setAttribute("aria-pressed", String(active));
      button.textContent = label + (pt ? (active ? " · sim" : " · não") : (active ? " · on" : " · off"));
    }
    render();
    button.addEventListener("click", () => {
      active = !active;
      try { localStorage.setItem(key, String(active)); } catch {}
      render();
      changed();
    });
    return () => active;
  }
  const motion = preference("mine-motion", pt ? "Animações da mina" : "Mine animations", true, sync);
  const sound = preference("mine-sound", pt ? "Sons da mina" : "Mine sounds", false, audio);

  function layer(parent, name) {
    const node = document.createElement("canvas");
    node.className = name;
    node.setAttribute("aria-hidden", "true");
    parent.append(node);
    return node;
  }

  // Work in the illustration's 1672 x 941 space. A two-pixel step matches the background art.
  const air = layer(scene, "mine-ambience");
  air.width = 836;
  air.height = 470;
  const ctx = air.getContext("2d");
  const lights = [[335,187,38], [597,161,80], [743,190,43], [813,307,47], [528,482,47], [697,457,56], [1406,348,112]];
  const sparks = [[981,177], [1027,203], [1196,188], [1255,469], [1284,446], [1166,605]];

  function glint(c, x, y, radius) {
    c.fillStyle = "#fff8d8";
    c.fillRect(x - radius, y - 1, radius * 2, 2);
    c.fillRect(x - 1, y - radius, 2, radius * 2);
    c.fillRect(x - 2, y - 2, 4, 4);
  }

  let step = 0, timer;
  function paint() {
    const t = step++ / 12;
    ctx.setTransform(.5,0,0,.5,0,0);
    ctx.clearRect(0,0,1672,940);
    ctx.globalAlpha = 1;
    for (const [x,y,r] of lights) {
      ctx.globalAlpha = .27 + .12 * Math.sin(t*4+x) + .08 * Math.sin(t*7+y);
      const halo = ctx.createRadialGradient(x,y,0,x,y,r);
      halo.addColorStop(0,"#fff8bc"); halo.addColorStop(.38,"#ffb04a"); halo.addColorStop(1,"#e35e1800");
      ctx.fillStyle = halo;
      ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    for (let i=0; i<42; i++) {
      const p = (t*(.64 + (i%7)*.043) + i*.381) % 1;
      const small = i >= 32;
      const x = small ? 240+((i*17)%30)+p*16 : 133+(i*19)%58+p*7;
      const y = small ? 512+42*p : 343+147*p;
      ctx.fillStyle = "#acfdff";
      ctx.globalAlpha = .52 * Math.sin(p*Math.PI);
      ctx.fillRect(x,y,2,small?5:6+(i%6)*3);
    }
    for (let i=0; i<54; i++) {
      const p = (t*.42 + i*.72) % 1;
      const x = 228+(i*53)%331, y = 583+(i*29)%55;
      if (x>308 && x<462 && y>589) continue; // rock in the pool
      ctx.fillStyle = x>496 ? "#ffdc77" : "#6ae7ec";
      ctx.globalAlpha = .54 * Math.sin(p*Math.PI);
      ctx.fillRect(x-p*18,y,4+12*Math.sin(p*Math.PI),2);
    }
    for (let i=0; i<28; i++) {
      const p = (t*.123 + i*.17) % 1;
      ctx.globalAlpha = .68 * Math.sin(p*Math.PI);
      ctx.fillStyle = "#ffd684";
      ctx.fillRect(150+(i*251)%1360+8*Math.sin(t+i),355+(i*197)%369-p*85,3,3);
    }
    sparks.forEach(([x,y], i) => {
      const p = (t+i*3.43)%10;
      if (p>.82) return;
      ctx.globalAlpha = .85*Math.sin(p/.82*Math.PI);
      glint(ctx,x,y,10*ctx.globalAlpha);
    });
  }

  let context;
  function audio() {
    if (!sound()) { context?.close(); context = null; return; }
    if (!window.AudioContext) return;
    context ??= new AudioContext();
    if (context.state === "suspended") context.resume().catch(() => {});
  }
  function chime(tier) {
    if (!sound()) return;
    audio();
    if (!context) return;
    const when = context.currentTime + (moving() ? .17 : 0);
    function note(hz, endHz, delay, duration, level) {
      const wave = context.createOscillator(), envelope = context.createGain();
      const start = when + delay;
      wave.type = "triangle";
      wave.frequency.setValueAtTime(hz,start);
      wave.frequency.exponentialRampToValueAtTime(endHz,start+duration);
      envelope.gain.setValueAtTime(0,start);
      envelope.gain.linearRampToValueAtTime(level,start+.005);
      envelope.gain.exponentialRampToValueAtTime(.0001,start+duration);
      wave.connect(envelope).connect(context.destination);
      wave.start(start); wave.stop(start+duration);
    }
    note(196,55,0,.18,.1);
    note(1890,680,.008,.075,.035);
    if (tier<0) return;
    const root = 440 * 2**(tier/12);
    for (const [i,ratio] of [1,1.5,2,2.5].entries()) {
      if (2*i>tier) break;
      note(root*ratio, root*ratio, .09 + .078*i, .53, .042);
    }
  }

  const moving = () => motion() && !reduced.matches && !document.hidden;
  let impact, frame, revealAnimation;
  function clearImpact() {
    cancelAnimationFrame(frame);
    impact?.remove();
    revealAnimation?.cancel();
    impact = null;
  }
  function sync() {
    clearImpact();
    clearInterval(timer);
    air.hidden = !moving() || stage.dataset.homeMode !== "play" || drawer.dataset.height === "full";
    if (!air.hidden && ctx) { paint(); timer = setInterval(paint,1000/12); }
  }
  // Rendering re-assigns the current height. A redundant attribute write must not cancel a strike.
  const observer = new MutationObserver(changes => {
    if (changes.some(change => change.target.getAttribute(change.attributeName) !== change.oldValue)) sync();
  });
  observer.observe(stage,{attributes:true, attributeOldValue:true, attributeFilter:["data-home-mode","data-view"]});
  observer.observe(drawer,{attributes:true, attributeOldValue:true, attributeFilter:["data-height"]});
  reduced.addEventListener("change",sync);
  document.addEventListener("visibilitychange",sync);
  sync();

  const mine = document.getElementById("mine-button");
  function strike(pickaxe, rarity) {
    if (document.hidden) return;
    const tier = StrideRules.rarities.indexOf(rarity);
    // Outside Inventory (and on a miss), show the result in place of the newly disabled
    // button's countdown for a moment. The full card stays in the live region for AT.
    if (stage.dataset.homeMode === "watch" && (tier < 0 || stage.dataset.view !== "home")) {
      const notices = stage.querySelectorAll(".action-toast[data-strike] strong");
      if (notices.length) {
        mine.dataset.strikeLabel = notices[notices.length - 1].textContent;
        setTimeout(() => delete mine.dataset.strikeLabel, 3200);
      }
    }
    try { chime(tier); } catch { /* Audio may be disabled in an embedded browser. */ }
    if (!moving()) return;
    clearImpact();
    const tool = new Image();
    tool.src = pickaxe;
    frame = requestAnimationFrame(() => reveal(tool, tier));
  }
  function reveal(tool, tier) {
    const bounds = drawer.getBoundingClientRect();
    const art = tier >= 0 && stage.dataset.view === "home" &&
      [...drawer.querySelectorAll(".panq-specimen-face > img, #find-sprite, #panorama-summary img")]
        .find(node => node.checkVisibility() && node.getBoundingClientRect().top >= bounds.top &&
          node.getBoundingClientRect().bottom <= bounds.bottom);
    const target = (art || mine).getBoundingClientRect();
    const scale = drawer.offsetWidth / bounds.width;
    const x = (target.left - bounds.left + target.width * (art ? .5 : .16)) * scale;
    const y = (target.top - bounds.top + target.height / 2) * scale;
    const radius = Math.max(19, Math.min(93, target.height*scale*.49, target.width*scale*.49));
    const color = ["#f1dab9","#9fe3a8","#8fc7ff","#d2b7ff","#ffbd81","#f7a6d6","#b7f1ff","#ffe2a1"][tier] ?? "#ba9f99";
    const duration = 490 + 62 * tier;
    if (art) revealAnimation = art.animate([
      { scale: ".62", opacity: .48 },
      { scale: ".78", opacity: .74, offset: .36 },
      { scale: "1.045", opacity: 1, offset: .65 },
      { scale: "1", opacity: 1 }
    ], { duration: 470, easing: "steps(16)" });
    revealAnimation?.pause();
    impact = layer(drawer, "mine-impact");
    impact.width = Math.ceil(drawer.clientWidth / 2);
    impact.height = Math.ceil(drawer.clientHeight / 2);
    const c = impact.getContext("2d");
    if (!c) return clearImpact();
    c.imageSmoothingEnabled = false;
    // A cold inventory render may drop a frame. Keep the pick and specimen on the
    // same timeline so the whole swing cannot disappear during that first paint.
    let elapsed = 0, last;
    function tick(now) {
      elapsed += Math.min(42, now - (last ?? now));
      last = now;
      if (revealAnimation) revealAnimation.currentTime = Math.min(470, elapsed);
      if (elapsed >= duration+170) return clearImpact();
      c.clearRect(0,0,impact.width,impact.height);
      c.save();
      c.scale(.5,.5);
      c.translate(x,y);
      if (elapsed < 270 && tool.naturalWidth) {
        c.save();
        c.translate(-radius*.52, radius*.5);
        c.rotate(-1.06 + Math.min(1,elapsed/170)**2 * 1.48);
        c.globalAlpha = Math.min(1,(270-elapsed)/100);
        c.drawImage(tool,0,-radius*1.2,radius*1.2,radius*1.2);
        c.restore();
      }
      if (elapsed>=170) {
        const p = (elapsed-170)/duration;
        c.globalAlpha = 1-p;
        for (let i=0; i<10+tier*2; i++) {
          const angle = i*2.4;
          const distance = radius*(.15+(1.15+.16*(i%3))*Math.sqrt(p));
          const dx = Math.cos(angle)*distance, dy = Math.sin(angle)*distance + radius*p*(p-.7);
          c.fillStyle = i%2 ? color : "#ffda8b";
          c.fillRect(dx,dy,2+(i%3),2+(i%3));
          if (tier>=2 && i%4===0) glint(c,dx,dy,Math.min(11,radius*.14)*(1-p));
        }
        if (tier>=5) {
          // A constellation of facets follows the legendary, mythic and artifact tiers.
          for (let i=0; i<2*tier; i++) {
            const a = i*Math.PI/tier + p*.36;
            glint(c,Math.cos(a)*radius*.93,Math.sin(a)*radius*.93,8*Math.sin(p*Math.PI));
          }
        }
      }
      c.restore();
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  return { strike };
})();
