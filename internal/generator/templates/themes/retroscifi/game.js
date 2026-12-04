/*
 * Deep Scan — the retroscifi theme's game.
 *
 * You are the gunner of a deep space relay, and all you see of the enemy is
 * the radar scope: contacts close in on the station at the centre, and the
 * phosphor only lights them up when the sweep passes over them. Turn the
 * gun (it has weight: it spins up and coasts), lead the ones that spiral,
 * and fire the ping, a shock ring round the station, when they get close.
 * Every contact that reaches the hull costs one of its plates.
 */
(function () {
    'use strict';
    var G = window.SnoGame;
    var TAU = Math.PI * 2;
    var CX = 480, CY = 292, R = 232, HULL_R = 24;          // the scope and the station in its centre
    var TURN_ACC = 16, TURN_MAX = 3.6, TURN_DRAG = 9;      // keyboard gun: rad/s², rad/s, 1/s
    var POINTER_MAX = 11;                                   // a pointed-at target is reached faster
    var FIRE_CD = 0.2, SHELL_V = 560, SHELL_R = 5;
    var SWEEP_W = TAU / 2.6;                                // one sweep every 2.6 seconds
    var PING_CD = 9, PING_V = 420, PING_R = 165;
    var BOSS_R = 186, BOSS_HP = 30, BOSS_RAD = 22;
    var C = {
        space: '#120d0a', hull: '#e9e0c9', shade: '#cfc2a3', dark: '#b3a585', ink: '#2b2118', orange: '#e4571b',
        amber: '#f0a428', brown: '#6b4226', crt: '#0c1611', lit: '#12241c', phos: '#a8ffcb', dim: '#7cc49c', white: '#f4fff8'
    };

    // v: closing speed (px/s), w: spiral rate (rad/s), fade: seconds a
    // contact stays lit after the sweep, floor: how dim it gets between
    // sweeps (0 = it vanishes, which is what makes a ghost a ghost).
    var KINDS = {
        drone: { v: 34, w: 0, hp: 1, rad: 10, pts: 10, fade: 2.6, floor: 0.34, color: C.phos },
        weaver: { v: 30, w: 0.42, hp: 1, rad: 10, pts: 20, fade: 2.6, floor: 0.34, color: C.phos },
        hulk: { v: 21, w: 0, hp: 3, rad: 15, pts: 40, fade: 2.6, floor: 0.34, color: C.amber },
        ghost: { v: 34, w: 0, hp: 1, rad: 10, pts: 30, fade: 1.0, floor: 0, color: C.white },
        splitter: { v: 27, w: 0, hp: 2, rad: 13, pts: 30, fade: 2.6, floor: 0.34, color: C.orange },
        boss: { v: 0, w: 0.22, hp: BOSS_HP, rad: BOSS_RAD, pts: 500, fade: 2.6, floor: 0.4, color: C.orange }
    };

    // The three levels: plain drones and a few armoured hulks to learn the
    // gun; then spiralling weavers that must be led and ghosts that only
    // show under the sweep; then splitters and the jammer, a ship that
    // circles out of the ping's reach, launches its own contacts and
    // blinds the scope. `span` is how far round the scope the next contact
    // may appear from the last one, `gap` the seconds between two contacts
    // at the start and the end of the level.
    var LEVEL_CFG = [
        { seed: 11, n: 30, gap: [2.0, 1.3], span: 2.2, mix: function (i) { return i % 8 === 7 ? 'hulk' : 'drone'; } },
        { seed: 23, n: 44, gap: [1.6, 1.0], span: 3.4, mix: function (i, r) { return r < 0.4 ? 'weaver' : r < 0.7 ? 'ghost' : r < 0.82 ? 'hulk' : 'drone'; } },
        { seed: 37, n: 26, gap: [1.5, 1.1], span: 5, boss: true, mix: function (i, r) { return r < 0.3 ? 'splitter' : r < 0.55 ? 'weaver' : r < 0.8 ? 'ghost' : 'hulk'; } }
    ];
    var BOSS_LAUNCH = ['drone', 'weaver', 'drone', 'ghost'];

    function wrap(a) {
        a = (a + Math.PI) % TAU;
        return (a < 0 ? a + TAU : a) - Math.PI;
    }

    function polar(a, r) {
        return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r };
    }

    // The level's contacts, in the order and at the times they appear. A
    // seeded generator makes a level the same on every visit.
    function buildQueue(cfg) {
        var rnd = G.rng(cfg.seed), q = [], at = 1, a = -Math.PI / 2;
        for (var i = 0; i < cfg.n; i++) {
            a = wrap(a + (rnd() - 0.5) * cfg.span);
            q.push({ at: at, kind: cfg.mix(i, rnd()), a: a, dir: rnd() < 0.5 ? -1 : 1 });
            at += G.lerp(cfg.gap[0], cfg.gap[1], i / cfg.n);
        }
        return q;
    }

    function init(level) {
        var cfg = LEVEL_CFG[level - 1], touch = G.isTouch();
        return {
            touch: touch, cfg: cfg, level: level, t: 0, sweep: -Math.PI / 2, blip: 0, jam: 0, winT: 0,
            // A phone gets bigger contacts: the scope is a third of the size there.
            big: touch ? 1.35 : 1,
            gun: { a: -Math.PI / 2, w: 0, cool: 0, kick: 0, target: null, order: false, aligned: false },
            ping: { cd: 0, r: 0, id: 0 },
            queue: buildQueue(cfg), foes: [], shells: [], boss: null, bossDone: false
        };
    }

    function newFoe(s, kind, a, r, dir) {
        var k = KINDS[kind];
        return {
            kind: kind, a: a, r: r, hp: k.hp, rad: k.rad * s.big, w: k.w * dir,
            v: k.v * (1 + (s.level - 1) * 0.1), seen: 0, hurt: 0, pinged: 0
        };
    }

    function spawnQueued(s) {
        while (s.queue.length && s.queue[0].at <= s.t) {
            var q = s.queue.shift();
            s.foes.push(newFoe(s, q.kind, q.a, R - 8, q.dir));
            G.tone(196, 0.09, { type: 'triangle', vol: 0.07 });
        }
    }

    // ------------------------------------------------------------------
    // The gun
    // ------------------------------------------------------------------

    // Pointer or finger: the gun swings to where it points, quicker than
    // the keys turn it, so that a tap aims and fires at once.
    function slew(g, dt) {
        var d = wrap(g.target - g.a);
        g.w = G.clamp(d * 16, -POINTER_MAX, POINTER_MAX);
        g.a = wrap(g.a + g.w * dt);
        g.aligned = Math.abs(d) < 0.05;
    }

    function steer(s, dt) {
        var g = s.gun, dir = (G.key.right ? 1 : 0) - (G.key.left ? 1 : 0);
        if (dir) g.target = null;
        if (G.mouse.down) { g.target = Math.atan2(G.mouse.y - CY, G.mouse.x - CX); g.order = true; }
        if (g.target !== null) { slew(g, dt); return; }
        // Keys: the gun has inertia. It spins up, and coasts to a stop.
        g.w += dir * TURN_ACC * dt;
        if (!dir) g.w -= g.w * Math.min(1, TURN_DRAG * dt);
        g.w = G.clamp(g.w, -TURN_MAX, TURN_MAX);
        g.a = wrap(g.a + g.w * dt);
    }

    function fire(s) {
        var g = s.gun;
        if (g.cool > 0) return false;
        g.cool = FIRE_CD; g.kick = 1;
        s.shells.push({ a: g.a, r: HULL_R + 8 });
        G.tone(920, 0.07, { type: 'square', vol: 0.08, slide: 240 });
        return true;
    }

    // A tap orders one shot, fired as soon as the gun has come round; a
    // held pointer keeps firing.
    function trigger(s) {
        var g = s.gun;
        if (G.key.a) fire(s);
        if (g.target === null) return;
        if (g.aligned && g.order && fire(s)) g.order = false;
        if (!g.order && !G.mouse.down) g.target = null;
    }

    // ------------------------------------------------------------------
    // Contacts
    // ------------------------------------------------------------------

    // A splitter that dies far enough out breaks into two fast drones.
    function split(s, f) {
        if (f.kind !== 'splitter' || f.r < 110) return;
        [-1, 1].forEach(function (side) {
            var d = newFoe(s, 'drone', wrap(f.a + side * 0.32), f.r, 1);
            d.v *= 1.2;
            s.foes.push(d);
        });
    }

    function kill(s, f) {
        var p = polar(f.a, f.r), far = f.r > 150 ? 2 : 1, pts = KINDS[f.kind].pts * s.level * far;
        G.addScore(pts);
        G.popup(p.x, p.y - 12, (far > 1 ? 'LONG SHOT ' : '') + pts, far > 1 ? C.amber : C.phos);
        G.burst(p.x, p.y, { n: 12, color: KINDS[f.kind].color, speed: 170, life: 0.5 });
        G.noise(0.18, { vol: 0.16, freq: 900, slide: 200 });
        split(s, f);
    }

    function damage(s, f, n) {
        if (f.hp <= 0) return;
        f.hp -= n; f.hurt = 0.14; f.seen = 0;
        if (f.hp <= 0) kill(s, f); else G.sfx('hit');
    }

    function breach(s, f) {
        var p = polar(f.a, HULL_R);
        G.burst(p.x, p.y, { n: 22, color: C.orange, speed: 220, life: 0.7 });
        G.flash('rgba(228,87,27,0.5)', 0.2);
        G.sfx('boom');
        G.loseLife();
    }

    function updateFoes(s, dt) {
        s.foes = s.foes.filter(function (f) {
            if (f.hp <= 0) return false;
            f.r -= f.v * dt; f.a = wrap(f.a + f.w * dt); f.seen += dt;
            if (f.hurt > 0) f.hurt -= dt;
            if (f.r > HULL_R + f.rad * 0.5) return true;
            breach(s, f);
            return false;
        });
    }

    // The sweep relights every contact it passes; a jammed scope stands
    // still and relights nothing.
    function sweepScope(s, dt) {
        var step = s.jam > 0 ? 0 : SWEEP_W * dt;
        s.sweep = wrap(s.sweep + step);
        if (s.blip > 0) s.blip -= dt;
        if (!step) return;
        s.foes.concat(s.boss ? [s.boss] : []).forEach(function (f) {
            var d = wrap(s.sweep - f.a);
            if (d < 0 || d >= step + 0.001) return;
            f.seen = 0;
            if (s.blip <= 0) { s.blip = 0.1; G.tone(1568, 0.03, { vol: 0.035 }); }
        });
    }

    function updateShells(s, dt) {
        s.shells = s.shells.filter(function (sh) {
            sh.r += SHELL_V * dt;
            var p = polar(sh.a, sh.r), b = s.boss;
            for (var i = 0; i < s.foes.length; i++) {
                var f = s.foes[i], q = polar(f.a, f.r);
                if (f.hp > 0 && G.circ(p.x, p.y, SHELL_R, q.x, q.y, f.rad)) { damage(s, f, 1); return false; }
            }
            if (b && G.circ(p.x, p.y, SHELL_R, CX + Math.cos(b.a) * b.r, CY + Math.sin(b.a) * b.r, b.rad)) { hitBoss(s); return false; }
            return sh.r < R - 4;
        });
    }

    // The ping: a ring that runs out from the station, hits every contact
    // it crosses once, shoves it back and lights it up.
    function updatePing(s, dt) {
        var p = s.ping;
        if (p.cd > 0) p.cd -= dt;
        if (G.hit.b && p.cd <= 0) {
            p.r = HULL_R; p.cd = PING_CD; p.id++;
            G.tone(1320, 0.5, { vol: 0.14, slide: 330 });
            G.noise(0.4, { vol: 0.08, freq: 2400, slide: 400 });
        }
        if (!p.r) return;
        p.r += PING_V * dt;
        s.foes.forEach(function (f) {
            if (f.pinged === p.id || f.r > p.r || f.hp <= 0) return;
            f.pinged = p.id; f.r += 24;
            damage(s, f, 1);
        });
        if (p.r >= PING_R) p.r = 0;
    }

    // ------------------------------------------------------------------
    // The jammer (level 3)
    // ------------------------------------------------------------------

    function newBoss() {
        var k = KINDS.boss;
        return { kind: 'boss', a: -Math.PI / 2, r: R + 60, hp: k.hp, rad: k.rad, w: k.w, seen: 0, hurt: 0, launch: 3, jamT: 7, n: 0 };
    }

    function hitBoss(s) {
        var b = s.boss, p = polar(b.a, b.r);
        b.hp--; b.hurt = 0.14; b.seen = 0;
        G.sfx('hit');
        G.burst(p.x, p.y, { n: 5, color: C.orange, speed: 140, life: 0.4 });
        // Half dead, it turns round and circles faster.
        if (b.hp === Math.floor(BOSS_HP / 2)) { b.w = -b.w * 1.5; G.sfx('alarm'); }
        if (b.hp > 0) return;
        G.addScore(KINDS.boss.pts);
        G.burst(p.x, p.y, { n: 60, color: C.amber, speed: 320, life: 1.1 });
        G.sfx('bigboom'); G.shake(12, 0.6); G.flash('rgba(240,164,40,0.6)', 0.3);
        // Its contacts die with it, and the level ends after the blast.
        s.foes.forEach(function (f) { damage(s, f, f.hp); });
        s.boss = null; s.bossDone = true; s.jam = 0; s.winT = 1.4;
    }

    function updateBoss(s, dt) {
        var b = s.boss;
        if (!b) {
            // It arrives once the level's own contacts are nearly dealt with.
            if (s.cfg.boss && !s.bossDone && !s.queue.length && s.foes.length <= 2) { s.boss = newBoss(); G.sfx('alarm'); }
            return;
        }
        b.r += (BOSS_R - b.r) * Math.min(1, dt * 1.2);
        b.a = wrap(b.a + b.w * dt); b.seen += dt;
        if (b.hurt > 0) b.hurt -= dt;
        b.launch -= dt; b.jamT -= dt;
        if (b.launch <= 0 && s.foes.length < 7) {
            b.launch = 2.4;
            s.foes.push(newFoe(s, BOSS_LAUNCH[b.n++ % BOSS_LAUNCH.length], b.a, b.r - 26, b.n % 2 ? 1 : -1));
            G.tone(140, 0.16, { type: 'sawtooth', vol: 0.1, slide: 70 });
        }
        if (b.jamT <= 0) { b.jamT = 13; s.jam = 3.2; G.noise(0.9, { vol: 0.12, freq: 3000 }); }
    }

    function left(s) {
        return s.queue.length + s.foes.length + (s.cfg.boss && !s.bossDone ? 1 : 0);
    }

    function update(s, dt) {
        var g = s.gun;
        s.t += dt;
        if (g.cool > 0) g.cool -= dt;
        if (g.kick > 0) g.kick = Math.max(0, g.kick - dt * 8);
        if (s.jam > 0) s.jam -= dt;
        if (s.winT > 0) { s.winT -= dt; if (s.winT <= 0) G.win(500 + G.lives * 250); return; }
        spawnQueued(s);
        steer(s, dt);
        trigger(s);
        sweepScope(s, dt);
        updateShells(s, dt);
        updatePing(s, dt);
        updateBoss(s, dt);
        updateFoes(s, dt);
        // The jammer's own blast ends level 3 (winT); the others end when
        // the scope is empty.
        if (!s.winT && !left(s)) G.win(500 + G.lives * 250);
    }

    // ------------------------------------------------------------------
    // Drawing
    // ------------------------------------------------------------------

    function rr(g, x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
        g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
        g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
        g.closePath();
    }

    // One cream console panel with its racing stripe and two dark readout
    // windows; `label1` and `label2` are printed over the windows.
    function paintPanel(g, x, label1, label2) {
        g.fillStyle = C.hull; rr(g, x, 44, 204, 484, 18); g.fill();
        g.fillStyle = C.shade; rr(g, x, 500, 204, 28, 14); g.fill();
        [C.orange, C.amber, C.brown].forEach(function (c, k) { g.fillStyle = c; g.fillRect(x, 60 + k * 7, 204, 7); });
        g.fillStyle = C.ink; g.font = G.font(20, true); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillText(label1, x + 18, 112); g.fillText(label2, x + 18, 250);
        g.fillStyle = C.crt;
        rr(g, x + 14, 122, 176, 86, 10); g.fill();
        rr(g, x + 14, 260, 176, 86, 10); g.fill();
    }

    // Decoration only: a block of console keys and a row of cooling slots.
    function paintKeys(g, x) {
        var hues = [C.orange, C.dark, C.amber, C.dark, C.brown, C.dark, C.dark, C.orange, C.dark];
        hues.forEach(function (c, i) {
            g.fillStyle = C.ink; rr(g, x + 18 + (i % 3) * 58, 372 + Math.floor(i / 3) * 38, 50, 30, 6); g.fill();
            g.fillStyle = c; rr(g, x + 18 + (i % 3) * 58, 369 + Math.floor(i / 3) * 38, 50, 30, 6); g.fill();
        });
        g.fillStyle = C.ink;
        for (var i = 0; i < 9; i++) g.fillRect(x + 24 + i * 18, 506, 10, 16);
    }

    // The tube: bezel, glass, range rings, cross hairs and bearing ticks.
    function paintScope(g) {
        var i, a;
        g.fillStyle = C.hull; g.beginPath(); g.arc(CX, CY, R + 14, 0, TAU); g.fill();
        g.fillStyle = C.ink; g.beginPath(); g.arc(CX, CY, R + 3, 0, TAU); g.fill();
        var glass = g.createRadialGradient(CX, CY - 30, 20, CX, CY, R);
        glass.addColorStop(0, C.lit); glass.addColorStop(1, C.crt);
        g.fillStyle = glass; g.beginPath(); g.arc(CX, CY, R, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(168,255,203,0.2)'; g.lineWidth = 1;
        g.beginPath();
        for (i = 1; i <= 3; i++) { g.moveTo(CX + R * i / 3 - 1, CY); g.arc(CX, CY, R * i / 3 - 1, 0, TAU); }
        g.moveTo(CX - R, CY); g.lineTo(CX + R, CY); g.moveTo(CX, CY - R); g.lineTo(CX, CY + R);
        for (i = 0; i < 36; i++) {
            a = i / 36 * TAU;
            g.moveTo(CX + Math.cos(a) * (R - (i % 3 ? 8 : 16)), CY + Math.sin(a) * (R - (i % 3 ? 8 : 16)));
            g.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R);
        }
        g.stroke();
        // The ping's reach, as a dashed ring.
        g.setLineDash([3, 9]); g.strokeStyle = 'rgba(240,164,40,0.35)';
        g.beginPath(); g.arc(CX, CY, PING_R, 0, TAU); g.stroke(); g.setLineDash([]);
    }

    function paintConsole(g) {
        g.fillStyle = C.space; g.fillRect(0, 0, G.W, G.H);
        paintPanel(g, 14, 'CONTACTS', 'NEAREST');
        paintPanel(g, 742, 'PING', 'HULL');
        paintKeys(g, 14); paintKeys(g, 742);
        paintScope(g);
    }

    // Static scenery is painted once into a picture the size of the canvas
    // and copied every frame; without a real canvas (tests) it is painted
    // directly.
    function drawConsole(s, ctx) {
        var c = ctx.canvas;
        if (!c || typeof document === 'undefined') { paintConsole(ctx); return; }
        var p = s.pic;
        if (!p || p.w !== c.width || p.h !== c.height) {
            p = s.pic = { w: c.width, h: c.height, img: p ? p.img : document.createElement('canvas') };
            p.img.width = c.width; p.img.height = c.height;
            var g = p.img.getContext('2d');
            g.setTransform(c.width / G.W, 0, 0, c.height / G.H, 0, 0);
            paintConsole(g);
        }
        ctx.drawImage(p.img, 0, 0, G.W, G.H);
    }

    // The sweep line with its afterglow, a fan of ever fainter slices.
    function drawSweep(s, ctx) {
        ctx.fillStyle = C.phos;
        for (var i = 0; i < 6; i++) {
            ctx.globalAlpha = 0.11 - i * 0.017;
            ctx.beginPath(); ctx.moveTo(CX, CY);
            ctx.arc(CX, CY, R - 1, s.sweep - (i + 1) * 0.13, s.sweep - i * 0.13);
            ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 0.8; ctx.strokeStyle = C.phos; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(CX + Math.cos(s.sweep) * (R - 1), CY + Math.sin(s.sweep) * (R - 1)); ctx.stroke();
        ctx.globalAlpha = 1;
    }

    // How brightly a contact shows: full under the sweep, fading after it.
    function lit(s, f) {
        var k = KINDS[f.kind], floor = s.jam > 0 ? Math.min(k.floor, 0.12) : k.floor;
        return Math.max(floor, 1 - f.seen / k.fade);
    }

    // Each kind has its own blip: diamond (drone), arrowhead (weaver),
    // block (hulk), hollow ring (ghost), twin lobes (splitter).
    function blipPath(ctx, f, x, y) {
        var r = f.rad, t;
        ctx.beginPath();
        if (f.kind === 'hulk') { ctx.rect(x - r, y - r, r * 2, r * 2); return; }
        if (f.kind === 'ghost') { ctx.arc(x, y, r, 0, TAU); ctx.arc(x, y, r * 0.55, 0, TAU, true); return; }
        if (f.kind === 'splitter') { ctx.arc(x - r * 0.5, y, r * 0.7, 0, TAU); ctx.arc(x + r * 0.5, y, r * 0.7, 0, TAU); return; }
        if (f.kind === 'weaver') {
            // It points the way it circles.
            t = f.a + (f.w > 0 ? 1 : -1) * Math.PI / 2;
            ctx.moveTo(x + Math.cos(t) * r * 1.3, y + Math.sin(t) * r * 1.3);
            ctx.lineTo(x + Math.cos(t + 2.4) * r, y + Math.sin(t + 2.4) * r);
            ctx.lineTo(x + Math.cos(t - 2.4) * r, y + Math.sin(t - 2.4) * r);
            return;
        }
        ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r, y);
    }

    function drawFoes(s, ctx) {
        s.foes.forEach(function (f) {
            var a = lit(s, f), p;
            if (a <= 0.01) return;
            p = polar(f.a, f.r);
            ctx.globalAlpha = a;
            ctx.fillStyle = f.hurt > 0 ? '#fff' : KINDS[f.kind].color;
            blipPath(ctx, f, p.x, p.y);
            ctx.fill();
        });
        ctx.globalAlpha = 1;
    }

    // The jammer: a hexagon with a damage arc round it.
    function drawBoss(s, ctx) {
        var b = s.boss, i, a, p;
        if (!b) return;
        p = polar(b.a, b.r);
        ctx.globalAlpha = lit(s, b);
        ctx.fillStyle = b.hurt > 0 ? '#fff' : C.orange;
        ctx.beginPath();
        for (i = 0; i < 6; i++) { a = s.t * 1.5 + i / 6 * TAU; ctx.lineTo(p.x + Math.cos(a) * b.rad, p.y + Math.sin(a) * b.rad); }
        ctx.fill();
        ctx.fillStyle = C.crt; ctx.beginPath(); ctx.arc(p.x, p.y, b.rad * 0.4, 0, TAU); ctx.fill();
        ctx.strokeStyle = C.amber; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, b.rad + 8, -Math.PI / 2, -Math.PI / 2 + TAU * b.hp / BOSS_HP); ctx.stroke();
        ctx.globalAlpha = 1;
    }

    function drawShots(s, ctx) {
        var p = s.ping, i, q;
        ctx.fillStyle = C.amber; ctx.beginPath();
        for (i = 0; i < s.shells.length; i++) { q = polar(s.shells[i].a, s.shells[i].r); ctx.moveTo(q.x + SHELL_R, q.y); ctx.arc(q.x, q.y, SHELL_R, 0, TAU); }
        ctx.fill();
        if (!p.r) return;
        ctx.globalAlpha = 1 - p.r / PING_R * 0.7; ctx.strokeStyle = C.amber; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(CX, CY, p.r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
    }

    // The station and its gun, with a dotted line of fire out to the rim.
    function drawGun(s, ctx) {
        var g = s.gun, ca = Math.cos(g.a), sa = Math.sin(g.a), len = 34 - g.kick * 6;
        ctx.strokeStyle = C.phos; ctx.globalAlpha = 0.34; ctx.lineWidth = s.touch ? 3 : 1.5; ctx.setLineDash([4, 10]);
        ctx.beginPath(); ctx.moveTo(CX + ca * 40, CY + sa * 40); ctx.lineTo(CX + ca * (R - 8), CY + sa * (R - 8)); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        ctx.strokeStyle = C.hull; ctx.lineWidth = 9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(CX + ca * len, CY + sa * len); ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = C.hull; ctx.beginPath(); ctx.arc(CX, CY, HULL_R - 5, 0, TAU); ctx.fill();
        ctx.strokeStyle = C.orange; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(CX, CY, HULL_R - 10, 0, TAU); ctx.stroke();
        // A lamp on the hull blinks, so the screen is never quite still.
        ctx.fillStyle = Math.sin(G.t * 6) > 0 ? C.orange : C.brown;
        ctx.beginPath(); ctx.arc(CX, CY, 4, 0, TAU); ctx.fill();
    }

    // Snow on the tube while the jammer blinds it.
    function drawJam(s, ctx) {
        if (s.jam <= 0) return;
        ctx.fillStyle = C.phos; ctx.globalAlpha = 0.45; ctx.beginPath();
        for (var i = 0; i < 40; i++) {
            var p = polar(Math.random() * TAU, Math.sqrt(Math.random()) * (R - 6));
            ctx.rect(p.x, p.y, 2 + Math.random() * 16, 2);
        }
        ctx.fill(); ctx.globalAlpha = 1;
        if (Math.sin(s.t * 14) > 0) G.text('SIGNAL JAMMED', CX, CY - 96, { size: 26, bold: true, color: C.amber, align: 'center' });
    }

    function nearest(s) {
        var r = R;
        s.foes.forEach(function (f) { if (f.r < r) r = f.r; });
        return r;
    }

    // The readout windows on the two panels.
    function drawReadouts(s, ctx) {
        var near = nearest(s), ready = s.ping.cd <= 0, charge = 1 - Math.max(0, s.ping.cd) / PING_CD, i;
        G.text(String(left(s)), 116, 186, { size: 54, bold: true, color: C.phos, align: 'center' });
        // Range to the nearest contact: the bar shortens and turns orange.
        ctx.fillStyle = near < 90 ? C.orange : C.phos;
        ctx.fillRect(40, 290, 152 * G.clamp((near - HULL_R) / (R - HULL_R), 0.03, 1), 26);
        ctx.fillStyle = ready ? C.amber : C.dim;
        ctx.fillRect(768, 152, 152 * charge, 26);
        if (ready && Math.sin(s.t * 8) > -0.3) G.text('READY', 844, 144, { size: 20, bold: true, color: C.amber, align: 'center' });
        for (i = 0; i < 4; i++) {
            ctx.fillStyle = i < G.lives ? C.phos : '#1d3329';
            ctx.fillRect(768 + i * 40, 284, 32, 38);
        }
    }

    function draw(s, ctx) {
        drawConsole(s, ctx);
        drawSweep(s, ctx);
        drawFoes(s, ctx);
        drawBoss(s, ctx);
        drawShots(s, ctx);
        drawGun(s, ctx);
        drawJam(s, ctx);
        drawReadouts(s, ctx);
    }

    function hud(s) {
        return 'CONTACTS ' + left(s) + '  PING ' + (s.ping.cd <= 0 ? 'READY' : Math.ceil(s.ping.cd) + 's');
    }

    // The ending: the all-clear goes out as rings from the middle of the
    // screen, and the convoy the relay was guarding files past. Only e.t
    // drives it, so it needs no state at all.
    function drawEnding(e, ctx) {
        var k, x, y, r;
        ctx.strokeStyle = C.phos; ctx.lineWidth = 3;
        for (k = 0; k < 4; k++) {
            r = (e.t * 70 + k * 80) % 320;
            ctx.globalAlpha = 0.5 * (1 - r / 320);
            ctx.beginPath(); ctx.arc(G.W / 2, 290, r, 0, TAU); ctx.stroke();
        }
        // Kept translucent: the scene's text is drawn over it.
        ctx.globalAlpha = 0.7;
        for (k = 0; k < 5; k++) {
            x = (e.t * 46 + k * 240) % (G.W + 240) - 120; y = 232 + (k % 2) * 118 + Math.sin(e.t + k) * 4;
            ctx.fillStyle = C.brown; ctx.fillRect(x - 34, y - 9, 12, 18);
            ctx.fillStyle = C.hull; ctx.fillRect(x - 24, y - 6, 52, 12); ctx.fillRect(x + 10, y - 13, 12, 8);
            ctx.fillStyle = C.orange; ctx.fillRect(x - 24, y - 2, 52, 3);
            ctx.fillStyle = C.phos; ctx.fillRect(x - 38 - 5 * (0.5 + 0.5 * Math.sin(e.t * 20 + k)), y - 4, 5, 8);
        }
        ctx.globalAlpha = 1;
    }

    G.register('retroscifi', {
        title: 'DEEP SCAN',
        blurb: 'Watch the radar, swing the gun and shoot every contact before it reaches the station.',
        controls: [
            '← → turn the gun (touch: ◀ ▶) · SPACE / FIRE shoots',
            'X / PING: a shock ring round the station that hits and lights up all it crosses',
            'Mouse or a tap on the scope: the gun swings there and fires',
            'Ghosts show only as the sweep passes them: remember where they were'
        ],
        levelNames: ['Picket Duty', 'Ghost Echoes', 'The Jammer'],
        colors: { bg: C.space, fg: C.hull, accent: C.orange, dim: C.dim },
        lives: 4,
        music: {
            bpm: 112, root: 45, scale: 'dorian', prog: [0, 6, 3, 0],
            bass: 'x.x.o.x.x.x.o.x.',
            lead: ['4...7...6.4.....', '6...8...7.6.4...', '3...5...7.9.8...', '7.6.4.2.0---....'],
            arp: '0213', drums: { k: 'x.......x.x.....', s: '....x.......x...', h: '..x...x...x...xx' },
            leadWave: 'triangle', bassWave: 'sawtooth', arpWave: 'square', leadOct: 2
        },
        // Phone pad: turn left and right, fire and ping. A tap on the scope
        // aims and fires in one go.
        touch: { a: 'FIRE', b: 'PING', hide: ['up', 'down'] },
        ending: {
            title: 'SECTOR CLEAR',
            text: 'The scope is empty. The convoy is through.',
            colors: [C.orange, C.amber, C.hull, C.phos],
            draw: drawEnding
        },
        init: init, update: update, draw: draw, hud: hud
    });
})();
