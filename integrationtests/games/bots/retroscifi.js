// Deep Scan campaign bot: a gunner on the keys. It takes the contact that
// will reach the hull first, leads it by the shell's flight time (weavers
// circle while the shell is on its way), turns the gun with left and right
// and lets the stick go early enough for the gun to coast onto the bearing,
// and holds fire only while the barrel is on it. The ping goes off when
// something is about to touch the hull or three contacts are inside its
// ring. With nothing close it works on the jammer.
({
    play: function (s, G, mem) {
        var R0 = 24, SHELL_V = 560, PING_R = 165, best = null, bestEta = 1e9, close = 0, urgent = false;
        function wrap(a) { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; }
        s.foes.forEach(function (f) {
            var eta = (f.r - R0) / f.v;
            if (f.r < PING_R - 20) close++;
            if (f.r < 62) urgent = true;
            if (eta < bestEta) { bestEta = eta; best = f; }
        });
        // The jammer does not close in, so it is only shot at when no
        // contact is nearer than ten seconds from the hull.
        if (s.boss && bestEta > 10) best = s.boss;
        if (!best) return {};
        // Bearing where the target will be when a shell fired now arrives.
        var flight = Math.max(0, best.r - 32) / (SHELL_V + (best.v || 0));
        var aim = best.a + best.w * flight, d = wrap(aim - s.gun.a);
        // The gun coasts for about a ninth of a second's worth of its speed.
        var coast = d - s.gun.w * 0.11, tol = Math.min(0.2, best.rad * 0.6 / best.r);
        return {
            left: coast < -0.02, right: coast > 0.02,
            a: Math.abs(d) < tol,
            b: s.ping.cd <= 0 && (urgent || close >= 3)
        };
    },
    budget: 240
})
