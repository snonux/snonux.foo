    // Retro sci-fi splash: the relay's navigation display. A phosphor-green
    // wireframe planet with its ring turns on the tube while a radar sweep
    // goes round it. On a wide screen it rises in the lower right corner:
    // the three-door portal panel takes the whole middle of the screen, so
    // that is the one place where the planet is not hidden behind it.
    (function () {
        if (document.documentElement.classList.contains('sno-splash-skip')) return;
        var cv = document.getElementById('splash-gl-canvas');
        if (!cv || typeof THREE === 'undefined') return;
        var raf, ren, sc, ca, rig, globe, sweep, t0 = performance.now();
        var PHOS = 0xa8ffcb, AMBER = 0xf0a428;

        function cleanup() {
            window.removeEventListener('resize', size);
            if (raf) cancelAnimationFrame(raf);
            raf = null;
            if (ren) ren.dispose();
            ren = null;
            window._snonuxSplashWebGLCleanup = null;
        }
        window._snonuxSplashWebGLCleanup = cleanup;

        function size() {
            var w = cv.clientWidth || 2, h = cv.clientHeight || 2, wide = w > h;
            if (ren) ren.setSize(w, h, false);
            if (ca) { ca.aspect = w / h; ca.updateProjectionMatrix(); }
            if (rig) { rig.position.set(wide ? 4.66 * w / h - 3.4 : 0, wide ? -3.5 : 3.4, 0); rig.scale.setScalar(wide ? 0.95 : 0.62); }
        }

        function circle(radius, color, opacity) {
            var pts = [], i;
            for (i = 0; i <= 96; i++) pts.push(new THREE.Vector3(Math.cos(i / 96 * Math.PI * 2) * radius, 0, Math.sin(i / 96 * Math.PI * 2) * radius));
            return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: opacity }));
        }

        function build() {
            rig = new THREE.Group(); sc.add(rig);
            var tilt = new THREE.Group(); tilt.rotation.set(0.42, 0, 0.3); rig.add(tilt);
            globe = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(1.7, 14, 10)),
                new THREE.LineBasicMaterial({ color: PHOS, transparent: true, opacity: 0.6 }));
            tilt.add(globe);
            [2.5, 2.75, 3.2].forEach(function (r, k) { tilt.add(circle(r, k === 1 ? AMBER : PHOS, k === 2 ? 0.4 : 0.8)); });
            // The sweep is a spoke of the outermost ring.
            sweep = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(3.2, 0, 0)]),
                new THREE.LineBasicMaterial({ color: AMBER, transparent: true, opacity: 0.9 }));
            tilt.add(sweep);
        }

        ren = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
        ren.setClearColor(0, 0);
        ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        sc = new THREE.Scene();
        ca = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
        ca.position.set(0, 0, 10);
        build();
        size();
        window.addEventListener('resize', size);
        (function loop(now) {
            raf = requestAnimationFrame(loop);
            var t = ((now || t0) - t0) * 0.001;
            globe.rotation.y = t * 0.35;
            sweep.rotation.y = -t * 1.6;
            ren.render(sc, ca);
        })();
    })();


    // Retro sci-fi WebGL backdrop: a paperback-cover sky. A banded gas giant
    // with flat coloured rings hangs in front of a three-colour racing-stripe
    // arc, and boxy cream freighters with orange stripes cruise past.
    // Wild mode (RED ALERT): the freighters jump to hyperdrive, the stars
    // stretch into streaks and the light pulses red.
    (function () {
        var _wild = false, warp = 0;
        var scene, camera, renderer, clock, system, planet, arcs, sun, stars, streaks, ships = [];
        var CREAM = 0xe9e0c9, ORANGE = 0xe4571b, AMBER = 0xf0a428, BROWN = 0x6b4226, SPACE = 0x120d0a, PHOS = 0xa8ffcb;
        var STAR_N = 520, FAR = -320, NEAR = 60;

        // A tall thin canvas of horizontal bands, wrapped round the planet.
        function bandTexture() {
            var bands = [['#6b4226', 10], ['#e4571b', 9], ['#f0a428', 6], ['#e9e0c9', 4], ['#f0a428', 3], ['#e4571b', 12],
                ['#6b4226', 5], ['#e9e0c9', 3], ['#f0a428', 8], ['#e4571b', 6], ['#6b4226', 12], ['#3a2416', 8]];
            var c = document.createElement('canvas'), g, y = 0, total = 0;
            c.width = 4; c.height = 256; g = c.getContext('2d');
            bands.forEach(function (b) { total += b[1]; });
            bands.forEach(function (b) { var h = b[1] / total * 256; g.fillStyle = b[0]; g.fillRect(0, y, 4, h + 1); y += h; });
            return new THREE.CanvasTexture(c);
        }

        function buildSystem() {
            system = new THREE.Group(); scene.add(system);
            planet = new THREE.Mesh(new THREE.SphereGeometry(16, 48, 32), new THREE.MeshLambertMaterial({ map: bandTexture() }));
            planet.rotation.z = 0.22; system.add(planet);
            var disc = new THREE.Group(); disc.rotation.set(-1.25, 0, 0.22); system.add(disc);
            [[20, 23, ORANGE, 0.95], [23.6, 25.2, CREAM, 0.9], [26, 30, AMBER, 0.75], [30.6, 31.4, BROWN, 0.9]].forEach(function (r) {
                disc.add(new THREE.Mesh(new THREE.RingGeometry(r[0], r[1], 96),
                    new THREE.MeshBasicMaterial({ color: r[2], side: THREE.DoubleSide, transparent: true, opacity: r[3] })));
            });
            // The racing stripe: three flat arcs far behind the planet.
            arcs = new THREE.Group(); arcs.position.z = -70; system.add(arcs);
            [[62, ORANGE], [67, AMBER], [72, BROWN]].forEach(function (a) {
                arcs.add(new THREE.Mesh(new THREE.RingGeometry(a[0], a[0] + 4.4, 96, 1, 0.5, Math.PI * 1.15),
                    new THREE.MeshBasicMaterial({ color: a[1], side: THREE.DoubleSide })));
            });
        }

        // One freighter: hull, stripe, bridge, engine block, cargo pods and a
        // lit exhaust, all boxes.
        function buildShip() {
            var g = new THREE.Group();
            function box(w, h, d, color, x, y, z, basic) {
                var mat = basic ? new THREE.MeshBasicMaterial({ color: color }) : new THREE.MeshLambertMaterial({ color: color });
                var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
                m.position.set(x, y, z); g.add(m);
                return m;
            }
            box(10, 2.4, 3, CREAM, 0, 0, 0);
            box(10.06, 0.5, 3.06, ORANGE, 0, 0.45, 0);
            box(2.2, 1.3, 2, CREAM, 3.2, 1.8, 0);
            box(2.6, 3.2, 3.8, BROWN, -5.6, 0, 0);
            [-2.4, 0.2, 2.8].forEach(function (x) { box(2.1, 1.4, 2.4, AMBER, x, -1.9, 0); });
            g.userData.glow = box(0.3, 1.8, 2.4, PHOS, -7, 0, 0, true);
            return g;
        }

        function buildShips() {
            // [y, z, speed, scale, heading]
            [[14, 18, 3.2, 1, 1], [-16, -6, 2.2, 1.5, 1], [26, -40, 4.5, 0.8, -1]].forEach(function (c, k) {
                var s = buildShip();
                s.position.set(-90 + k * 70, c[0], c[1]); s.scale.setScalar(c[3]);
                if (c[4] < 0) s.rotation.y = Math.PI;
                scene.add(s);
                ships.push({ mesh: s, speed: c[2] * c[4], y: c[0] });
            });
        }

        // Stars as points, plus one line per star that only shows in warp.
        function buildStars() {
            var pos = new Float32Array(STAR_N * 3), i;
            for (i = 0; i < STAR_N; i++) {
                pos[i * 3] = (Math.random() - 0.5) * 460; pos[i * 3 + 1] = (Math.random() - 0.5) * 260; pos[i * 3 + 2] = FAR + Math.random() * (NEAR - FAR);
            }
            var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            stars = new THREE.Points(g, new THREE.PointsMaterial({ color: CREAM, size: 1.1, transparent: true, opacity: 0.85, depthWrite: false }));
            scene.add(stars);
            var lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STAR_N * 6), 3));
            streaks = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: AMBER, transparent: true, opacity: 0 }));
            scene.add(streaks);
        }

        function place() {
            var wide = window.innerWidth > 900;
            system.position.set(wide ? 30 : 0, wide ? 4 : 18, wide ? 0 : -30);
        }

        function initThree() {
            scene = new THREE.Scene();
            scene.background = new THREE.Color(SPACE);
            camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 600);
            camera.position.set(0, 4, 84); camera.lookAt(0, 2, 0);
            renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('three-canvas'), antialias: true });
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            clock = new THREE.Clock();
            scene.add(new THREE.AmbientLight(0x8a7560, 0.6));
            sun = new THREE.DirectionalLight(0xfff0d8, 1.05); sun.position.set(-60, 40, 70); scene.add(sun);
            buildSystem(); buildShips(); buildStars(); place();
            window.addEventListener('resize', onResize);
            animate();
        }

        function onResize() {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
            place();
        }

        // Stars drift towards the camera; in warp they race and each drags a
        // streak behind it.
        function moveStars(dt) {
            var p = stars.geometry.attributes.position.array, l = streaks.geometry.attributes.position.array;
            var speed = 1.5 + warp * 260, len = warp * 26, i, z;
            for (i = 0; i < STAR_N; i++) {
                z = p[i * 3 + 2] + speed * dt;
                if (z > NEAR) z = FAR;
                p[i * 3 + 2] = z;
                l[i * 6] = l[i * 6 + 3] = p[i * 3]; l[i * 6 + 1] = l[i * 6 + 4] = p[i * 3 + 1];
                l[i * 6 + 2] = z; l[i * 6 + 5] = z - len;
            }
            stars.geometry.attributes.position.needsUpdate = true;
            streaks.geometry.attributes.position.needsUpdate = true;
            streaks.material.opacity = warp * 0.8;
        }

        function moveShips(dt, t) {
            ships.forEach(function (s, k) {
                var m = s.mesh;
                m.position.x += s.speed * dt * (1 + warp * 14);
                if (m.position.x > 130) m.position.x = -130;
                if (m.position.x < -130) m.position.x = 130;
                m.position.y = s.y + Math.sin(t * 0.4 + k * 2) * 1.2;
                m.rotation.z = Math.sin(t * 0.3 + k) * 0.04;
                // The exhaust flickers, harder in warp.
                m.userData.glow.scale.x = 1 + (0.6 + warp * 6) * (0.5 + 0.5 * Math.sin(t * 22 + k));
            });
        }

        function animate() {
            requestAnimationFrame(animate);
            var dt = Math.min(0.05, clock.getDelta()), t = clock.getElapsedTime();
            warp += ((_wild ? 1 : 0) - warp) * Math.min(1, dt * 2.2);
            planet.rotation.y += dt * (0.05 + warp * 0.9);
            arcs.rotation.z = -0.9 + Math.sin(t * 0.07) * 0.25 + warp * t * 0.6;
            moveStars(dt);
            moveShips(dt, t);
            // Red alert: the key light swings to red and pulses.
            var pulse = warp * (0.5 + 0.5 * Math.sin(t * 7));
            sun.color.setRGB(1, 0.94 - 0.7 * pulse, 0.85 - 0.75 * pulse);
            camera.position.x = Math.sin(t * 0.11) * 3 + warp * Math.sin(t * 31) * 0.4;
            camera.position.y = 4 + Math.cos(t * 0.09) * 1.5 + warp * Math.cos(t * 27) * 0.4;
            camera.lookAt(0, 2, 0);
            renderer.render(scene, camera);
        }

        initThree();

        // ------------------------------------------------------------------
        // Page effects
        // ------------------------------------------------------------------

        function fx(cls, css) {
            var d = document.createElement('div');
            d.className = 'rs-fx ' + cls;
            if (css) d.style.cssText += css;
            document.body.appendChild(d);
            return d;
        }

        // Runs `fn` once the element has been laid out, so a CSS transition
        // from its initial style actually plays.
        function soon(fn) {
            requestAnimationFrame(function () { requestAnimationFrame(fn); });
        }

        // A screen readout that switches on like a tube, holds and collapses.
        function readout(text, alert) {
            var r = fx('rs-readout' + (alert ? ' rs-alert' : ''));
            r.textContent = text;
            soon(function () { r.classList.add('rs-in'); });
            setTimeout(function () { r.classList.add('rs-out'); }, 800);
            setTimeout(function () { r.remove(); }, 1200);
        }

        // The tube switching on: a bright line that opens into the post.
        window.snonuxOpenEffect = function (post) {
            var r = post ? post.getBoundingClientRect() : { left: innerWidth * 0.2, top: innerHeight * 0.3, width: innerWidth * 0.6, height: innerHeight * 0.3 };
            var d = fx('rs-tube', 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;transform:scaleY(0.02);');
            soon(function () { d.style.transform = 'scaleY(1)'; d.style.opacity = '0'; });
            setTimeout(function () { d.remove(); }, 420);
        };

        // The tube switching off: the picture collapses to a line, then a dot.
        window.snonuxCloseEffect = function () {
            var d = fx('rs-tube', 'left:20vw;top:30vh;width:60vw;height:40vh;');
            soon(function () { d.style.transform = 'scale(1,0.01)'; });
            setTimeout(function () { d.style.transform = 'scale(0.01,0.01)'; d.style.opacity = '0'; }, 240);
            setTimeout(function () { d.remove(); }, 620);
        };

        window.snonuxScrollEffect = function (dir) {
            var down = dir === 'down', d = fx('rs-sweep', (down ? 'top:-18px;' : 'bottom:-18px;') + (_wild ? 'height:40px;' : ''));
            soon(function () { d.style.transform = 'translateY(' + (down ? '' : '-') + '105vh)'; d.style.opacity = '0.25'; });
            setTimeout(function () { d.remove(); }, 480);
        };

        // An indicator lamp flashes on the bezel of the selected screen.
        window.snonuxNavEffect = function () {
            var p = document.querySelector('.post-active');
            if (!p) return;
            var r = p.getBoundingClientRect(), d = fx('rs-lamp', 'left:' + (r.left + 8) + 'px;top:' + (r.top + 10) + 'px;');
            soon(function () { d.style.opacity = '0'; d.style.transform = 'scale(2.4)'; });
            setTimeout(function () { d.remove(); }, 340);
        };

        window.snonuxPageEffect = function () {
            readout('TAPE ADVANCE ▶▶');
        };

        window.snonuxWildToggle = function () {
            _wild = !_wild;
            var b = document.getElementById('sno-wild-badge');
            if (b) b.classList.toggle('sno-wild-on', _wild);
            readout(_wild ? 'RED ALERT' : 'ALL CLEAR', _wild);
        };
    })();
