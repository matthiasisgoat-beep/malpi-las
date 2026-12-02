// src/world.js
var TAU = Math.PI * 2;
var ARENA_R = 88;
var WATER_Y = -0.9;
var LAKE = { x: -34, z: 26, r: 14 };
var CLEARINGS = [
  { x: 0, z: 0, r: 12 },
  { x: 44, z: -30, r: 10 },
  { x: -48, z: -40, r: 11 },
  { x: 20, z: 55, r: 9 }
];
var sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry32(a) {
  return function() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function groundHeight(x, z) {
  let h = Math.sin(x * 0.045 + 1.3) * 1.7 + Math.sin(z * 0.052 - 0.7) * 1.5 + Math.sin((x + z) * 0.083) * 0.9 + Math.sin(x * 0.13 + z * 0.05) * Math.cos(z * 0.11) * 0.55;
  const d0 = Math.hypot(x, z);
  h *= 0.2 + 0.8 * sm(8, 20, d0);
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (dl < LAKE.r + 11) {
    const t = 1 - sm(LAKE.r - 8, LAKE.r + 11, dl);
    h = h * (1 - t) + -2.9 * t;
  }
  h += sm(ARENA_R - 12, ARENA_R + 3, d0) * 22;
  return h;
}
function generateWorld(seed, colliders) {
  const rnd = mulberry32(seed);
  const R = (a, b) => a + (b - a) * rnd();
  const trees = [], rocks = [], tufts = [], flowers = [];
  const free = (x, z, rad) => {
    const d = Math.hypot(x, z);
    if (d > ARENA_R - 5) return false;
    for (const c of CLEARINGS) if (Math.hypot(x - c.x, z - c.z) < c.r + rad) return false;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 7 + rad) return false;
    return true;
  };
  for (let tries = 0; tries < 4e3 && trees.length < 175; tries++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * (ARENA_R - 6);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, r = R(1.2, 2.7);
    if (!free(x, z, r)) continue;
    let ok = true;
    for (const t of trees) if (Math.hypot(t.x - x, t.z - z) < t.r + r + 5.5) {
      ok = false;
      break;
    }
    if (!ok) continue;
    const h = R(30, 56) * (0.75 + r / 8);
    trees.push({ x, z, y: groundHeight(x, z), r, h, branches: [], blobs: [], hue: rnd() });
  }
  for (const t of trees) {
    let nb = null, nd = 1e9;
    for (const o of trees) if (o !== t) {
      const d = Math.hypot(o.x - t.x, o.z - t.z);
      if (d < nd) {
        nd = d;
        nb = o;
      }
    }
    const n = 4 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const hy = i === 0 ? R(2.8, 3.6) : R(3.5, t.h * 0.7);
      let yaw = rnd() * TAU;
      if (nb && rnd() < 0.5 && nd < 22) yaw = Math.atan2(nb.z - t.z, nb.x - t.x) + R(-0.35, 0.35);
      const len = i === 0 ? R(3.2, 4.5) : R(4, 9.5), w = R(0.9, 1.4), th = R(0.5, 0.8);
      t.branches.push({ y: t.y + hy, yaw, len, w, th });
    }
    const nbBlob = 5 + Math.floor(rnd() * 3);
    for (let i = 0; i < nbBlob; i++) {
      const a = rnd() * TAU, d = i === 0 ? 0 : R(2, 6.5), rr = R(5, 9.5);
      t.blobs.push({ x: t.x + Math.cos(a) * d, y: t.y + t.h * R(0.72, 1), z: t.z + Math.sin(a) * d, r: rr });
    }
    if (colliders) {
      colliders.addCyl(t.x, t.z, t.r, t.y - 3, t.y + t.h);
      for (const b of t.branches) {
        const s0 = t.r * 0.5, e = t.r + b.len;
        const mid = (s0 + e) / 2;
        const cx = t.x + Math.cos(b.yaw) * mid, cz = t.z + Math.sin(b.yaw) * mid;
        colliders.addBox(cx, b.y, cz, (e - s0) / 2, b.w / 2, b.th / 2, b.yaw);
        b.tipx = t.x + Math.cos(b.yaw) * (e - 0.5);
        b.tipz = t.z + Math.sin(b.yaw) * (e - 0.5);
      }
    } else for (const b of t.branches) {
      const e = t.r + b.len;
      b.tipx = t.x + Math.cos(b.yaw) * (e - 0.5);
      b.tipz = t.z + Math.sin(b.yaw) * (e - 0.5);
    }
  }
  const addRock = (x, z, r) => {
    const y = groundHeight(x, z) + r * 0.42;
    rocks.push({ x, y, z, r, sx: R(0.9, 1.3), sy: R(0.7, 1.1), sz: R(0.9, 1.3), rot: rnd() * TAU });
    if (colliders) colliders.addSph(x, y, z, r * 0.95);
  };
  for (let i = 0; i < 90; i++) {
    const a = rnd() * TAU, d = R(14, ARENA_R - 8), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!free(x, z, 2)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 3)) continue;
    addRock(x, z, R(1.1, 4.2));
  }
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU, d = LAKE.r + R(2, 6);
    addRock(LAKE.x + Math.cos(a) * d, LAKE.z + Math.sin(a) * d, R(1.5, 3.2));
  }
  for (let i = 0; i < 4200; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * (ARENA_R - 3), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const g = groundHeight(x, z);
    if (g < WATER_Y + 0.25) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.3)) continue;
    tufts.push({ x, y: g, z, s: R(0.6, 1.5), rot: rnd() * TAU, c: rnd() });
  }
  for (let i = 0; i < 260; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * (ARENA_R - 5), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const g = groundHeight(x, z);
    if (g < WATER_Y + 0.3) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.3)) continue;
    flowers.push({ x, y: g, z, c: Math.floor(rnd() * 4), s: R(0.7, 1.3) });
  }
  return { trees, rocks, tufts, flowers };
}

// src/room.js
var GHOST_TYPES = ["chaser", "stalker", "blinker", "climber", "mirror"];
var LIFE = { chaser: 70, stalker: 80, blinker: 60, climber: 85, mirror: 60 };
var CFG = { roundTime: 90, freeze: 5, endPause: 7, ghostLife: 70, ghostDelayMin: 8, ghostDelayMax: 16, tagDist: 1.15, handTag: 0.8 };
var GHOST_CHANCE = 0.02;
function setGhostChance(x) {
  GHOST_CHANCE = x > 1 ? x / 100 : x;
  return GHOST_CHANCE;
}
function getGhostChance() {
  return GHOST_CHANCE;
}
var BOT_NAMES = ["Kuba", "Zuzia", "Maks", "Hania", "Antek", "Oliwka", "Bananek", "Gorylek", "Frania", "Sta\u015B", "Majka", "Leon"];
var BOT_COLORS = [7031343, 3816004, 9067051, 3104138, 8007498, 4160074, 11569722, 5914506];
var GHOST_BASES = ["Kuba", "Dawid_xX", "Gracz", "Zuzia", "Oliwier", "Mati", "Bananek", "xXGorylXx", "Julka", "Szymon", "Kasia", "Gorila"];
var BLOCKS = "\u2588\u2593\u2592\u2591#@?\xA60";
function glitchText(s, k = 0.35, rnd = Math.random) {
  let o = "";
  for (const ch of s) {
    const r = rnd();
    if (r < k * 0.5) o += BLOCKS[Math.floor(rnd() * BLOCKS.length)];
    else if (r < k) o += ch + String.fromCharCode(768 + Math.floor(rnd() * 60)) + String.fromCharCode(768 + Math.floor(rnd() * 60));
    else o += ch;
  }
  return o;
}
function ghostBaseName(rnd = Math.random) {
  return GHOST_BASES[Math.floor(rnd() * GHOST_BASES.length)] + (rnd() < 0.7 ? "_" + (2008 + Math.floor(rnd() * 16)) : "");
}
var r2 = (v) => Math.round(v * 100) / 100;
var dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
var Room = class {
  // opts: code, bots (bool), hostId (id gracza-hosta, ktory nie moze byc wyrzucony gdy sa inni), emit(toId|null, ev), colliders (opcjonalnie dla botow)
  constructor(opts) {
    this.code = opts.code;
    this.useBots = !!opts.bots;
    this.hostId = opts.hostId || null;
    this.emit = opts.emit || (() => {
    });
    this.coll = opts.colliders || null;
    this.rnd = mulberry32(Math.random() * 1e9 | 0);
    this.players = /* @__PURE__ */ new Map();
    this.state = "wait";
    this.rt = 0;
    this.fr = 0;
    this.endT = 0;
    this.waitT = 0;
    this.time = 0;
    this.ghosts = [];
    this.ghostQ = [];
    this.kickQ = [];
    this.ghostN = 1;
    this.worldKey = opts.worldKey || opts.code;
    this.lastResults = null;
    this.nextBot = 1;
    if (this.useBots) this.fillBots(5);
  }
  fillBots(n) {
    const names = BOT_NAMES.slice().sort(() => this.rnd() - 0.5);
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * 6.28, d = 14 + this.rnd() * 40;
      const p = this.addPlayer("bot" + this.nextBot++, { name: names[i], color: BOT_COLORS[Math.floor(this.rnd() * BOT_COLORS.length)], bot: true });
      p.p = [Math.cos(a) * d, groundHeight(Math.cos(a) * d, Math.sin(a) * d) + 0.6, Math.sin(a) * d];
      p.ph = this.rnd() * 6;
      p.wx = 0;
      p.wz = 0;
      p.wt = 0;
      p.sp = 0;
      p.yawT = 0;
    }
  }
  addPlayer(id, o) {
    const a = this.rnd() * 6.28;
    const p = { id, name: String(o.name || "Gracz").slice(0, 14), color: typeof o.color === "number" && isFinite(o.color) ? o.color & 16777215 : 7031343, bot: !!o.bot, p: [Math.cos(a) * 3, groundHeight(Math.cos(a) * 3, Math.sin(a) * 3) + 0.6, Math.sin(a) * 3], yaw: 0, pitch: 0, h: [0, 0, 0, 0, 0, 0], inf: false, score: 0, seen: this.time };
    this.players.set(id, p);
    return p;
  }
  removePlayer(id) {
    this.players.delete(id);
    for (const g of this.ghosts) if (g.target === id) g.target = null;
    for (const q of this.ghostQ) if (q.target === id) q.target = null;
    if (this.state === "play") {
      this.ensureInfected();
      if (this.players.size < 2) {
        this.state = "wait";
        this.waitT = 0;
        for (const p of this.players.values()) p.inf = false;
      }
    }
  }
  setState(id, s) {
    const p = this.players.get(id);
    if (!p) return;
    p.seen = this.time;
    const okA = (a, n) => Array.isArray(a) && a.length === n && a.every((v) => typeof v === "number" && isFinite(v) && Math.abs(v) < 1e3);
    if (okA(s.p, 3)) p.p = s.p;
    if (typeof s.y === "number" && isFinite(s.y)) p.yaw = s.y;
    if (typeof s.pi === "number" && isFinite(s.pi)) p.pitch = s.pi;
    if (okA(s.h, 6)) p.h = s.h;
    if (!p.bot) {
      const hs = p.hist || (p.hist = []);
      hs.push({ t: this.time, p: p.p.slice(), yaw: p.yaw, pitch: p.pitch, h: p.h.slice() });
      while (hs.length > 90 || hs.length && this.time - hs[0].t > 4) hs.shift();
    }
  }
  humans() {
    const a = [];
    for (const p of this.players.values()) if (!p.bot) a.push(p);
    return a;
  }
  // ---------- GHOSTY (5 typow) ----------
  getTrees() {
    if (!this.trees) this.trees = generateWorld(hashStr(this.worldKey)).trees;
    return this.trees;
  }
  requestGhost(targetId, force = false, type) {
    if (this.ghosts.length + this.ghostQ.length >= 3) return false;
    const used = /* @__PURE__ */ new Set([...this.ghosts.map((g) => g.ty), ...this.ghostQ.map((q) => q.type)]);
    let ty = type;
    if (!ty || !GHOST_TYPES.includes(ty)) {
      const free = GHOST_TYPES.filter((t) => !used.has(t));
      const pool = free.length ? free : GHOST_TYPES;
      ty = pool[Math.floor(this.rnd() * pool.length)];
    }
    this.ghostQ.push({ t: force ? 0.4 : CFG.ghostDelayMin + this.rnd() * (CFG.ghostDelayMax - CFG.ghostDelayMin), target: targetId, type: ty });
    return ty;
  }
  // przy trafieniu 2%: 1 do 3 roznych typow
  requestGhosts(targetId, force = false, n, types) {
    const k = n || 1 + Math.floor(this.rnd() * 3);
    const pool = (types && types.length ? types : GHOST_TYPES).slice().sort(() => this.rnd() - 0.5);
    const out = [];
    for (let i = 0; i < k && i < pool.length; i++) {
      const t = this.requestGhost(targetId, force, pool[i]);
      if (t) {
        out.push(t);
        const q = this.ghostQ[this.ghostQ.length - 1];
        q.t += i * (force ? 1.2 : 5);
      }
    }
    return out;
  }
  eligible() {
    let hs = this.humans();
    if (this.hostId && hs.length > 1) hs = hs.filter((p) => p.id !== this.hostId);
    return hs.filter((p) => !this.kickQ.some((k) => k.id === p.id));
  }
  fwd(p) {
    return [-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)];
  }
  isWatched(tg, x, y, z) {
    const f = this.fwd(tg), vx = x - tg.p[0], vy = y - (tg.p[1] + 0.45), vz = z - tg.p[2], l = Math.hypot(vx, vy, vz) || 1e-3;
    return (vx * f[0] + vy * f[1] + vz * f[2]) / l > 0.62 && l < 75;
  }
  spawnGhost(q) {
    const el = this.eligible();
    if (!el.length) return;
    const tg = el.find((p) => p.id === q.target) || el[Math.floor(this.rnd() * el.length)];
    const ty = q.type;
    const base = ty === "mirror" ? tg.name : ghostBaseName(this.rnd);
    const pick = (dist, ang0, spread) => {
      for (let i = 0; i < 24; i++) {
        const a = ang0 == null ? this.rnd() * 6.28 : ang0 + (this.rnd() - 0.5) * spread;
        const x = tg.p[0] + Math.cos(a) * dist, z = tg.p[2] + Math.sin(a) * dist;
        if (Math.hypot(x, z) < ARENA_R - 8) return [x, z];
      }
      return [-tg.p[0] * 0.8, -tg.p[2] * 0.8];
    };
    const g = { id: "ghost" + this.ghostN++, ty, base, name: base, p: [0, 0, 0], yaw: 0, pitch: 0, h: [0, 0, 0, 0, 0, 0], target: tg.id, age: 0, st: "in", leaveT: 0, surgeT: 0, nextSurge: 6 + this.rnd() * 3, retarget: 0, fade: 0, tpT: 0, jitter: 0, fl: 0, vis: 1, life: LIFE[ty], sub: "", subT: 0, watched: 0, crawl: 0, color: tg.color };
    let pos;
    if (ty === "stalker") {
      const f = this.fwd(tg);
      pos = pick(30, Math.atan2(-f[2], -f[0]) + Math.PI, 1.2);
    } else if (ty === "blinker") pos = pick(22);
    else if (ty === "chaser") pos = pick(36);
    else if (ty === "mirror") {
      const f = this.fwd(tg), hl = Math.hypot(f[0], f[2]) || 1;
      let sx = tg.p[0] + f[0] / hl * 13, sz = tg.p[2] + f[2] / hl * 13;
      if (Math.hypot(sx, sz) > ARENA_R - 8) {
        sx = tg.p[0] - f[0] / hl * 13;
        sz = tg.p[2] - f[2] / hl * 13;
      }
      pos = [sx, sz];
      g.M = [(tg.p[0] + sx) / 2, (tg.p[2] + sz) / 2];
    } else {
      g.tree = this.nearTree(tg.p[0], tg.p[2], 18);
      g.ang = this.rnd() * 6.28;
      g.hy = 9;
      g.sub = "perch";
      pos = g.tree ? [g.tree.x, g.tree.z] : pick(25);
    }
    g.p = [pos[0], groundHeight(pos[0], pos[1]) + 0.75, pos[1]];
    this.ghosts.push(g);
    this.emit(null, { e: "gs", n: base, ty, id: g.id });
  }
  nearTree(x, z, minD) {
    let best = null, bd = 1e9;
    for (const t of this.getTrees()) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d > minD && d < bd) {
        bd = d;
        best = t;
      }
    }
    return best;
  }
  catchTarget(g, tg) {
    this.emit(tg.id, { e: "kick", why: "ghost", n: g.base, ty: g.ty });
    g.st = "leave";
    g.leaveT = 0;
    g.target = null;
    g.vis = 1;
    this.kickQ.push({ id: tg.id, t: 2.5 });
    for (const o of this.ghosts) if (o !== g && o.target === tg.id) o.target = null;
  }
  setHands(g, f) {
    for (let i = 0; i < 2; i++) {
      const v = f(i);
      g.h[i * 3] = v[0];
      g.h[i * 3 + 1] = v[1];
      g.h[i * 3 + 2] = v[2];
    }
  }
  handsHang(g, reach = 0.2, drop = 0.1, wob = 0.3) {
    const fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw), sx = Math.cos(g.yaw), sz = -Math.sin(g.yaw);
    this.setHands(g, (i) => {
      const sd = i ? 1 : -1, w = Math.sin(g.age * 1.7 + i * 2) * wob;
      const x = g.p[0] + sx * sd * 0.7 + fx * (reach + w * 0.3), z = g.p[2] + sz * sd * 0.7 + fz * (reach + w * 0.3);
      return [x, Math.max(groundHeight(x, z) + 0.15, g.p[1] - 0.5 - drop), z];
    });
  }
  groundY(g) {
    return groundHeight(g.p[0], g.p[2]);
  }
  updateGhosts(dt) {
    for (const q of this.ghostQ) q.t -= dt;
    const due = this.ghostQ.filter((q) => q.t <= 0);
    this.ghostQ = this.ghostQ.filter((q) => q.t > 0);
    for (const q of due) this.spawnGhost(q);
    for (const g of this.ghosts) this.updateGhost(g, dt);
    this.ghosts = this.ghosts.filter((g) => !g.dead);
  }
  updateGhost(g, dt) {
    g.age += dt;
    if (g.st === "in") {
      g.fade = Math.min(1, g.age / 2.2);
      if (g.age > 2.2) g.st = "act";
    }
    if (g.st === "act" && g.age > g.life) {
      g.st = "leave";
      g.leaveT = 0;
    }
    if (g.st === "leave") {
      g.leaveT += dt;
      g.fade = Math.max(0, 1 - g.leaveT / 2.5);
      if (g.leaveT >= 2.5) {
        g.dead = true;
        this.emit(null, { e: "go", id: g.id });
      }
      return;
    }
    g.retarget -= dt;
    let tg = g.target && this.players.get(g.target);
    if (!tg || g.retarget <= 0) {
      g.retarget = 3;
      const el = this.eligible();
      let best = null, bd = 1e9;
      for (const p of el) {
        const d = Math.hypot(p.p[0] - g.p[0], p.p[2] - g.p[2]) - (p.id === g.target ? 8 : 0);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      tg = best;
      g.target = best ? best.id : null;
    }
    if (!tg) {
      g.st = "leave";
      g.leaveT = 0;
      return;
    }
    if (g.jitter > 0) g.jitter -= dt;
    this["upd_" + g.ty](g, tg, dt);
  }
  faceTo(g, tg) {
    g.yaw = Math.atan2(-(tg.p[0] - g.p[0]), -(tg.p[2] - g.p[2]));
  }
  // (a) goniacy z zrywami
  upd_chaser(g, tg, dt) {
    const dx = tg.p[0] - g.p[0], dz = tg.p[2] - g.p[2], d = Math.hypot(dx, dz) || 1e-3;
    const high = tg.p[1] - groundHeight(tg.p[0], tg.p[2]) > 4.6;
    g.nextSurge -= dt;
    if (g.surgeT > 0) g.surgeT -= dt;
    if (g.nextSurge <= 0 && g.st === "act") {
      g.surgeT = 1.4;
      g.nextSurge = 6 + this.rnd() * 3;
      this.emit(null, { e: "surge", id: g.id });
    }
    let sp = 4.3 + Math.min(2.5, Math.max(0, (d - 12) * 0.12)) + (g.surgeT > 0 ? 4.8 : 0);
    if (g.st === "in") sp = 2.5;
    if (high && d < 2.2) sp = 0;
    g.tpT += dt;
    if (d > 34 && g.tpT > 5 || high && g.tpT > 4.5) {
      g.tpT = 0;
      const a = this.rnd() * 6.28, rr = high ? 5 : 20;
      let x = tg.p[0] + Math.cos(a) * rr, z = tg.p[2] + Math.sin(a) * rr;
      if (Math.hypot(x, z) > ARENA_R - 6) {
        x *= 0.8;
        z *= 0.8;
      }
      g.p[0] = x;
      g.p[2] = z;
      g.jitter = 0.6;
    } else if (sp > 0 && d > 0.3) {
      g.p[0] += dx / d * sp * dt;
      g.p[2] += dz / d * sp * dt;
    }
    g.p[1] = this.groundY(g) + 0.75 + Math.sin(g.age * 3.1) * 0.15 + (g.surgeT > 0 ? 0.25 : 0);
    this.faceTo(g, tg);
    g.sg = g.surgeT > 0 ? 1 : 0;
    const fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw), sx = Math.cos(g.yaw), sz = -Math.sin(g.yaw), sw = Math.sin(g.age * 5);
    this.setHands(g, (i) => {
      const sd = i ? 1 : -1, ph = sw * sd, reach = (g.surgeT > 0 ? 2.4 : 1.5) + 0.5 * ph, side = sd * (0.9 + 0.3 * Math.cos(g.age * 2 + i));
      const hx = g.p[0] + fx * reach + sx * side, hz = g.p[2] + fz * reach + sz * side;
      return [hx, g.surgeT > 0 ? g.p[1] + 0.3 + 0.4 * ph : groundHeight(hx, hz) + 0.15 + Math.max(0, ph) * 0.4, hz];
    });
    if (g.st === "act" && !high && d < 1.7 && Math.abs(tg.p[1] - g.p[1]) < 3.2 && g.age > 4) this.catchTarget(g, tg);
  }
  // (b) skradajacy sie: tylko gdy nie patrzysz
  upd_stalker(g, tg, dt) {
    const dx = tg.p[0] - g.p[0], dz = tg.p[2] - g.p[2], d = Math.hypot(dx, dz) || 1e-3;
    const high = tg.p[1] - groundHeight(tg.p[0], tg.p[2]) > 4.6;
    const watched = this.isWatched(tg, g.p[0], g.p[1] + 0.8, g.p[2]);
    g.watched = watched ? 1 : 0;
    let sp = 0;
    if (!watched && !(high && d < 2.5)) sp = g.st === "in" ? 2.5 : 6.4;
    if (sp > 0) {
      g.p[0] += dx / d * sp * dt;
      g.p[2] += dz / d * sp * dt;
    }
    g.crawl = sp > 0 ? 1 : 0;
    if (watched && d < 10) {
      g.wT = (g.wT || 0) + dt;
      if (g.wT > 4.5) {
        g.wT = 0;
        g.p[0] -= dx / d * 4;
        g.p[2] -= dz / d * 4;
        g.jitter = 0.35;
      }
    } else g.wT = Math.max(0, (g.wT || 0) - dt);
    g.tpT += dt;
    if (high && g.tpT > 6) {
      g.tpT = 0;
      const a = this.rnd() * 6.28;
      g.p[0] = tg.p[0] + Math.cos(a) * 7;
      g.p[2] = tg.p[2] + Math.sin(a) * 7;
      g.jitter = 0.5;
    }
    g.p[1] = this.groundY(g) + (g.crawl ? 0.55 : 0.8);
    this.faceTo(g, tg);
    const fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw), sx = Math.cos(g.yaw), sz = -Math.sin(g.yaw);
    if (g.crawl) {
      const sw = Math.sin(g.age * 9);
      this.setHands(g, (i) => {
        const sd = i ? 1 : -1, ph = sw * sd, hx = g.p[0] + fx * (0.9 + 0.5 * ph) + sx * sd * 0.5, hz = g.p[2] + fz * (0.9 + 0.5 * ph) + sz * sd * 0.5;
        return [hx, groundHeight(hx, hz) + 0.12 + Math.max(0, ph) * 0.25, hz];
      });
    } else this.handsHang(g, 0.1, 0.55, 0.05);
    if (g.st === "act" && !watched && !high && d < 1.6 && Math.abs(tg.p[1] - g.p[1]) < 3.2 && g.age > 4) this.catchTarget(g, tg);
  }
  // (c) teleportujacy sie za plecy
  upd_blinker(g, tg, dt) {
    g.subT -= dt;
    const high = tg.p[1] - groundHeight(tg.p[0], tg.p[2]) > 4.6;
    if (!g.sub) {
      g.sub = "idle";
      g.subT = 2 + this.rnd() * 1.5;
      g.vis = 1;
    }
    const dx = tg.p[0] - g.p[0], dz = tg.p[2] - g.p[2], d = Math.hypot(dx, dz) || 1e-3;
    if (g.sub === "idle") {
      g.vis = Math.random() < 0.15 ? 0.3 : 1;
      this.faceTo(g, tg);
      g.jitter = Math.max(g.jitter, 0.05);
      this.handsHang(g, 0.1, 0.1, 0.4);
      if (g.subT <= 0 && g.st === "act") {
        g.sub = "vanish";
        g.subT = 0.4;
        this.emit(null, { e: "blink", id: g.id });
      }
    } else if (g.sub === "vanish") {
      g.vis = 0;
      if (g.subT <= 0) {
        const f = this.fwd(tg), hl = Math.hypot(f[0], f[2]) || 1, off = (this.rnd() - 0.5) * 0.9, c = Math.cos(off), s = Math.sin(off);
        const bx = -f[0] / hl, bz = -f[2] / hl, rx = bx * c - bz * s, rz = bx * s + bz * c, dist = high ? 3 : 4.6;
        g.p[0] = tg.p[0] + rx * dist;
        g.p[2] = tg.p[2] + rz * dist;
        g.p[1] = high ? tg.p[1] - 0.2 : this.groundY(g) + 0.75;
        g.vis = 1;
        g.sub = "tell";
        g.subT = 0.95;
        g.jitter = 0.95;
        this.faceTo(g, tg);
        this.emit(null, { e: "tell", id: g.id, to: tg.id });
      }
    } else if (g.sub === "tell") {
      g.sg = 1;
      this.faceTo(g, tg);
      g.jitter = 0.2;
      this.setHands(g, (i) => {
        const sd = i ? 1 : -1;
        return [g.p[0] + Math.cos(g.yaw) * sd * 0.9 - Math.sin(g.yaw) * 0.8, g.p[1] + 1.4, g.p[2] - Math.sin(g.yaw) * sd * 0.9 - Math.cos(g.yaw) * 0.8];
      });
      if (g.subT <= 0) {
        g.sub = "strike";
        g.subT = 1.1;
        g.sg = 0;
      }
    } else if (g.sub === "strike") {
      this.faceTo(g, tg);
      if (!high) {
        g.p[0] += dx / d * 8.5 * dt;
        g.p[2] += dz / d * 8.5 * dt;
        g.p[1] = this.groundY(g) + 0.75;
      }
      const sw = Math.sin(g.age * 14);
      this.setHands(g, (i) => {
        const sd = i ? 1 : -1;
        return [g.p[0] - Math.sin(g.yaw) * (1.6 + sw * sd * 0.3) + Math.cos(g.yaw) * sd * 0.6, g.p[1] + 0.3, g.p[2] - Math.cos(g.yaw) * (1.6 + sw * sd * 0.3) - Math.sin(g.yaw) * sd * 0.6];
      });
      if (g.st === "act" && !high && d < 1.5 && Math.abs(tg.p[1] - g.p[1]) < 3.2 && g.age > 3) this.catchTarget(g, tg);
      if (g.subT <= 0) {
        g.sub = "cool";
        g.subT = 1.3;
      }
    } else if (g.sub === "cool") {
      g.vis = Math.random() < 0.5 ? 0.2 : 1;
      this.handsHang(g, 0.1, 0.2, 0.2);
      if (g.subT <= 0) {
        const a = this.rnd() * 6.28, r = 14 + this.rnd() * 6;
        let x = tg.p[0] + Math.cos(a) * r, z = tg.p[2] + Math.sin(a) * r;
        if (Math.hypot(x, z) > ARENA_R - 6) {
          x *= 0.7;
          z *= 0.7;
        }
        g.p[0] = x;
        g.p[2] = z;
        g.p[1] = this.groundY(g) + 0.75;
        g.sub = "idle";
        g.subT = 2.2 + this.rnd() * 1.5;
        g.jitter = 0.4;
      }
    }
  }
  // (d) wiszacy na drzewach, zrzuca sie z gory
  upd_climber(g, tg, dt) {
    const T = g.tree;
    if (!T) {
      g.st = "leave";
      g.leaveT = 0;
      return;
    }
    const tgGround = groundHeight(tg.p[0], tg.p[2]), high = tg.p[1] - tgGround > 4.6;
    const dTrunk = Math.hypot(tg.p[0] - T.x, tg.p[2] - T.z);
    const cling = (a, hy) => {
      const rr = T.r + 0.6;
      g.p[0] = T.x + Math.cos(a) * rr;
      g.p[2] = T.z + Math.sin(a) * rr;
      g.p[1] = T.y + hy;
      g.yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
    };
    const clingHands = (flip) => {
      this.setHands(g, (i) => {
        const sd = i ? 1 : -1;
        const rr = T.r + 0.1;
        const a = (g.ang || 0) + sd * 0.45 / (T.r + 0.6);
        return [T.x + Math.cos(a) * rr, g.p[1] + (flip ? -1 : 1) * (0.9 + 0.25 * Math.sin(g.age * 1.6 + i * 3)), T.z + Math.sin(a) * rr];
      });
    };
    g.subT -= dt;
    const flTo = (v, k) => {
      g.fl += (v - g.fl) * Math.min(1, dt * k);
    };
    if (g.sub === "perch") {
      flTo(1, 4);
      g.ang += dt * 0.12 * Math.sin(g.age * 0.3 + 1);
      g.hy += (Math.sin(g.age * 0.2) * 3 + 11 - g.hy) * Math.min(1, dt * 0.4);
      cling(g.ang, Math.min(g.hy, T.h - 4));
      clingHands(true);
      g.tpT += dt;
      g.relT = (g.relT || 0) + dt;
      if (g.relT > 12 && dTrunk > 11 && g.st === "act") {
        const nt = this.nearTree(tg.p[0], tg.p[2], 8);
        g.relT = 0;
        if (nt && nt !== T) {
          g.tree = nt;
          g.jitter = 0.5;
          g.hy = 9;
          g.ang = Math.atan2(tg.p[2] - nt.z, tg.p[0] - nt.x) + (this.rnd() - 0.5);
        }
      }
      if (g.st === "act" && !high && dTrunk < 14) {
        g.sub = "fall";
        g.subT = 0.9;
        g.from = g.p.slice();
        g.to = [tg.p[0], this.groundHeight0(tg.p[0], tg.p[2]) + 0.75, tg.p[2]];
        this.emit(null, { e: "surge", id: g.id });
        g.sg = 1;
      } else if (g.st === "act" && high && dTrunk < T.r + 9) {
        g.sub = "hunt";
      } else if (dTrunk > 36 && g.tpT > 5) {
        const nt = this.nearTree(tg.p[0], tg.p[2], 8);
        if (nt && nt !== T) {
          g.tree = nt;
          g.tpT = 0;
          g.jitter = 0.5;
          g.hy = 9;
          g.ang = this.rnd() * 6.28;
        }
      }
    } else if (g.sub === "hunt") {
      flTo(0, 6);
      g.ang += (Math.atan2(tg.p[2] - T.z, tg.p[0] - T.x) - g.ang) * Math.min(1, dt * 1.5);
      const want = tg.p[1] - T.y;
      g.hy += Math.sign(want - g.hy) * Math.min(Math.abs(want - g.hy), 3.2 * dt);
      cling(g.ang, g.hy);
      clingHands(false);
      const d3 = Math.hypot(tg.p[0] - g.p[0], tg.p[1] - g.p[1], tg.p[2] - g.p[2]);
      if (g.st === "act" && d3 < 1.8 && g.age > 4) this.catchTarget(g, tg);
      if (!high || dTrunk > T.r + 11) {
        g.sub = "perch";
      }
    } else if (g.sub === "fall") {
      const k = Math.min(1, 1 - g.subT / 0.9), e = k * k;
      g.p[0] = g.from[0] + (g.to[0] - g.from[0]) * k;
      g.p[2] = g.from[2] + (g.to[2] - g.from[2]) * k;
      g.p[1] = g.from[1] + (g.to[1] - g.from[1]) * e + Math.sin(k * Math.PI) * 1.5;
      g.fl = 1 - e;
      g.jitter = 0.1;
      this.faceTo(g, tg);
      this.setHands(g, (i) => [g.p[0] + (i ? 1 : -1) * 0.9, g.p[1] + 1.2, g.p[2]]);
      const d = Math.hypot(tg.p[0] - g.p[0], tg.p[2] - g.p[2]);
      if (g.st === "act" && k > 0.7 && d < 1.7 && Math.abs(tg.p[1] - g.p[1]) < 3 && g.age > 3) this.catchTarget(g, tg);
      if (g.subT <= 0) {
        g.sub = "chase";
        g.subT = 7;
        g.fl = 0;
        g.sg = 0;
      }
    } else if (g.sub === "chase") {
      g.fl = 0;
      const dx = tg.p[0] - g.p[0], dz = tg.p[2] - g.p[2], d = Math.hypot(dx, dz) || 1e-3;
      if (!high && d > 0.5) {
        g.p[0] += dx / d * 5.6 * dt;
        g.p[2] += dz / d * 5.6 * dt;
      }
      g.p[1] = this.groundY(g) + 0.75;
      this.faceTo(g, tg);
      this.handsHang(g, 1.2, 0.1, 0.6);
      if (g.st === "act" && !high && d < 1.7 && Math.abs(tg.p[1] - g.p[1]) < 3.2) this.catchTarget(g, tg);
      if (g.subT <= 0 || high) {
        g.sub = "return";
        g.tree = this.nearTree(g.p[0], g.p[2], 0) || T;
      }
    } else if (g.sub === "return") {
      const T2 = g.tree, dx = T2.x - g.p[0], dz = T2.z - g.p[2], d = Math.hypot(dx, dz) || 1e-3;
      if (d > T2.r + 1.2) {
        g.p[0] += dx / d * 6 * dt;
        g.p[2] += dz / d * 6 * dt;
        g.p[1] = this.groundY(g) + 0.75;
        g.yaw = Math.atan2(-dx, -dz);
        this.handsHang(g, 1, 0.1, 0.5);
      } else {
        g.ang = Math.atan2(-dz, -dx);
        g.hy = 1;
        g.sub = "climb";
      }
    } else if (g.sub === "climb") {
      flTo(0, 6);
      g.hy += 5 * dt;
      cling(g.ang, g.hy);
      clingHands(false);
      if (g.hy > 10) {
        g.sub = "perch";
      }
    }
    if (g.sub !== "fall") g.sg = 0;
    g.pitch = 0;
  }
  groundHeight0(x, z) {
    return groundHeight(x, z);
  }
  // (e) lustro: mimikuje ruchy gracza z opoznieniem (odbicie punktowe wzgledem punktu M)
  upd_mirror(g, tg, dt) {
    const hist = tg.hist || [];
    const delay = 1.4, tn = this.time - delay;
    let s = hist[0];
    for (let i = 0; i < hist.length; i++) {
      if (hist[i].t <= tn) s = hist[i];
      else break;
    }
    if (!s) s = { p: tg.p, yaw: tg.yaw, pitch: tg.pitch, h: tg.h };
    g.M[0] += (tg.p[0] - g.M[0]) * 0.05 * dt;
    g.M[1] += (tg.p[2] - g.M[1]) * 0.05 * dt;
    const gx = 2 * g.M[0] - s.p[0], gz = 2 * g.M[1] - s.p[2];
    if (Math.hypot(gx, gz) < ARENA_R - 5) {
      g.p[0] = gx;
      g.p[2] = gz;
    }
    const bodyH = s.p[1] - groundHeight(s.p[0], s.p[2]);
    g.p[1] = this.groundY(g) + Math.max(0.55, bodyH);
    g.yaw = s.yaw + Math.PI;
    g.pitch = s.pitch;
    g.fl = 0;
    this.setHands(g, (i) => [g.p[0] - (s.h[i * 3] - s.p[0]), g.p[1] + (s.h[i * 3 + 1] - s.p[1]), g.p[2] - (s.h[i * 3 + 2] - s.p[2])]);
    g.jitter = Math.max(g.jitter, 0.02);
    const d = Math.hypot(tg.p[0] - g.p[0], tg.p[2] - g.p[2]);
    if (g.st === "act" && g.age > 5 && d < 1.6 && Math.abs(tg.p[1] - g.p[1]) < 2.4) this.catchTarget(g, tg);
  }
  // ---------- rundy / berek ----------
  ensureInfected() {
    let any = false;
    for (const p of this.players.values()) if (p.inf) any = true;
    if (!any && this.players.size >= 2) {
      const a = [...this.players.values()];
      a[Math.floor(this.rnd() * a.length)].inf = true;
    }
  }
  startRound() {
    this.state = "play";
    this.rt = CFG.roundTime;
    this.fr = CFG.freeze;
    const a = [...this.players.values()];
    for (const p of a) {
      p.inf = false;
      p.score = 0;
    }
    const k = a.length >= 8 ? 2 : 1;
    for (let i = 0; i < k; i++) {
      const c = a.filter((p) => !p.inf);
      c[Math.floor(this.rnd() * c.length)].inf = true;
    }
    this.emit(null, { e: "rs", t: this.rt });
  }
  endRound(why) {
    this.state = "end";
    this.endT = CFG.endPause;
    const res = [...this.players.values()].map((p) => ({ n: p.name, s: Math.round(p.score), i: p.inf ? 1 : 0, id: p.id })).sort((a, b) => b.s - a.s);
    this.lastResults = res;
    this.emit(null, { e: "re", res, why });
  }
  tagCheck() {
    const inf = [], safe = [];
    for (const p of this.players.values()) (p.inf ? inf : safe).push(p);
    for (const t of inf) for (const s of safe) {
      if (s.inf) continue;
      const dd = dist3(t.p, s.p);
      let hit = dd < CFG.tagDist;
      if (!hit && dd < 3.4) hit = dist3([t.h[0], t.h[1], t.h[2]], s.p) < CFG.handTag || dist3([t.h[3], t.h[4], t.h[5]], s.p) < CFG.handTag;
      if (hit) {
        s.inf = true;
        this.emit(null, { e: "tag", from: t.id, to: s.id, fn: t.name, tn: s.name });
      }
    }
  }
  // ---------- boty ----------
  updateBots(dt) {
    const all = [...this.players.values()];
    for (const b of all) {
      if (!b.bot) continue;
      let tx = null, tz = null, sp = 3.2;
      if (this.state === "play" && this.fr <= 0 || this.state === "play") {
        if (b.inf) {
          let best = null, bd = 1e9;
          for (const o of all) if (!o.inf) {
            const d2 = Math.hypot(o.p[0] - b.p[0], o.p[2] - b.p[2]);
            if (d2 < bd) {
              bd = d2;
              best = o;
            }
          }
          if (best && this.fr <= 0) {
            tx = best.p[0];
            tz = best.p[2];
            sp = 5.3;
          }
        } else {
          let best = null, bd = 1e9;
          for (const o of all) if (o.inf) {
            const d2 = Math.hypot(o.p[0] - b.p[0], o.p[2] - b.p[2]);
            if (d2 < bd) {
              bd = d2;
              best = o;
            }
          }
          if (best && bd < 22) {
            tx = b.p[0] + (b.p[0] - best.p[0]);
            tz = b.p[2] + (b.p[2] - best.p[2]);
            sp = 5;
            const c2 = Math.hypot(b.p[0], b.p[2]);
            if (c2 > 62) {
              tx -= b.p[0] * 0.8;
              tz -= b.p[2] * 0.8;
            }
          }
        }
      }
      if (tx === null) {
        b.wt -= dt;
        if (b.wt <= 0 || Math.hypot(b.wx - b.p[0], b.wz - b.p[2]) < 2) {
          const a = this.rnd() * 6.28, d2 = this.rnd() * 55;
          b.wx = Math.cos(a) * d2;
          b.wz = Math.sin(a) * d2;
          b.wt = 4 + this.rnd() * 6;
        }
        tx = b.wx;
        tz = b.wz;
        sp = 3.4;
        if (this.state === "play" && this.fr > 0 && b.inf) sp = 0;
      }
      const dx = tx - b.p[0], dz = tz - b.p[2], d = Math.hypot(dx, dz) || 1e-3;
      const ty = Math.atan2(-dx, -dz);
      let dy = ty - b.yaw;
      while (dy > Math.PI) dy -= 6.283;
      while (dy < -Math.PI) dy += 6.283;
      b.yaw += dy * Math.min(1, dt * 8);
      b.sp += (sp - b.sp) * Math.min(1, dt * 3);
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
      b.p[0] += fx * b.sp * dt;
      b.p[2] += fz * b.sp * dt;
      const c = Math.hypot(b.p[0], b.p[2]);
      if (c > ARENA_R - 8) {
        b.p[0] *= (ARENA_R - 8) / c;
        b.p[2] *= (ARENA_R - 8) / c;
      }
      if (this.coll) {
        const q = { x: b.p[0], y: groundHeight(b.p[0], b.p[2]) + 1.2, z: b.p[2] };
        this.coll.collideSphere(q, 0.6);
        b.p[0] = q.x;
        b.p[2] = q.z;
      }
      b.ph += dt * (3 + b.sp * 0.9);
      const hop = Math.abs(Math.sin(b.ph)) * 0.45 * Math.min(1, b.sp / 3);
      b.p[1] = groundHeight(b.p[0], b.p[2]) + 0.55 + hop;
      b.pitch = 0;
      const sxv = Math.cos(b.yaw), szv = -Math.sin(b.yaw);
      for (let i = 0; i < 2; i++) {
        const sd = i === 0 ? -1 : 1, s = Math.sin(b.ph * 0.5 + (i ? 3.14 : 0));
        const reach = 0.55 + 0.75 * s * Math.min(1, b.sp / 3), hx = b.p[0] + fx * reach + sxv * sd * 0.6, hz = b.p[2] + fz * reach + szv * sd * 0.6;
        b.h[i * 3] = hx;
        b.h[i * 3 + 2] = hz;
        b.h[i * 3 + 1] = groundHeight(hx, hz) + 0.14 + Math.max(0, -s) * 0.35 * Math.min(1, b.sp / 3);
      }
    }
  }
  update(dt) {
    this.time += dt;
    for (const p of [...this.players.values()]) if (!p.bot && p.id !== this.hostId && this.time - p.seen > 12) {
      this.removePlayer(p.id);
      this.emit(null, { e: "left", n: p.name });
    }
    for (const k of this.kickQ) k.t -= dt;
    for (const k of this.kickQ.filter((k2) => k2.t <= 0)) this.emit(k.id, { e: "drop" });
    this.kickQ = this.kickQ.filter((k) => k.t > 0);
    if (this.useBots) this.updateBots(dt);
    this.updateGhosts(dt);
    if (this.state === "wait") {
      if (this.players.size >= 2) {
        this.waitT += dt;
        if (this.waitT > 4) this.startRound();
      } else this.waitT = 0;
    } else if (this.state === "play") {
      this.rt -= dt;
      if (this.fr > 0) this.fr -= dt;
      let alive = 0;
      for (const p of this.players.values()) if (!p.inf) {
        p.score += dt;
        alive++;
      }
      if (this.fr <= 0) this.tagCheck();
      if (alive === 0) this.endRound("all");
      else if (this.rt <= 0) this.endRound("time");
    } else if (this.state === "end") {
      this.endT -= dt;
      if (this.endT <= 0) {
        if (this.players.size >= 2) this.startRound();
        else {
          this.state = "wait";
          this.waitT = 0;
          for (const p of this.players.values()) p.inf = false;
        }
      }
    }
  }
  snapshot() {
    const pl = [];
    for (const p of this.players.values()) pl.push({ i: p.id, n: p.name, c: p.color, p: p.p.map(r2), y: r2(p.yaw), pi: r2(p.pitch), h: p.h.map(r2), f: p.inf ? 1 : 0, s: Math.round(p.score), b: p.bot ? 1 : 0 });
    const gs = this.ghosts.map((g) => ({ i: g.id, ty: g.ty, p: g.p.map(r2), y: r2(g.yaw), pi: r2(g.pitch || 0), h: g.h.map(r2), fd: r2(g.fade), n: g.name, sg: g.surgeT > 0 || g.sg ? 1 : 0, tg: g.target, jt: g.jitter > 0 ? 1 : 0, st: g.st, fl: r2(g.fl), vs: r2(g.vis), w: g.watched ? 1 : 0, cr: g.crawl ? 1 : 0, c: g.color }));
    return { t: "n", st: this.state, rt: r2(Math.max(0, this.rt)), fr: r2(Math.max(0, this.fr)), pl, gs };
  }
};
export {
  CFG,
  GHOST_TYPES,
  Room,
  getGhostChance,
  ghostBaseName,
  glitchText,
  setGhostChance
};
