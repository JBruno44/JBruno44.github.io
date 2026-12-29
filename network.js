// The opening scene: a road network at night, drawn in perspective on a 2D canvas.
// Computers run it from script.js. Phones run this same file as a worker, on its own
// thread, so the trucks keep moving while the page scrolls.
function makeNetwork(canvas, touch) {
  const g = canvas.getContext('2d');

  // Repeatable "random" numbers, so the scene looks the same on every visit.
  const rand = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

  // Ground height at (x, z): a few hills plus gentle ripples.
  const hill = (x, z, cx, cz, r, h) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));
  const ground = (x, z) =>
    hill(x, z, 6.5, 15, 3.6, 3) + hill(x, z, 12.5, 19, 4.6, 3.7) + hill(x, z, -1, 24, 5, 2.5) +
    hill(x, z, -12, 22, 5, 2.1) + hill(x, z, 2.5, 10.5, 2, 0.75) +
    0.13 * Math.sin(x * 1.5 + z * 0.7) + 0.1 * Math.sin(z * 1.9 - x);

  // The grid. Each point also knows how high it starts before settling.
  const COLS = 89, ROWS = 62, STEP = 0.5;
  const points = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const x = -22 + col * STEP, z = 1.5 + row * STEP, k = row * COLS + col, bright = rand(k + 0.5);
    points.push({ x, y: ground(x, z), z, drop: (rand(k) * 5 + 1) * (bright > 0.5 ? 1 : 0.5), bright });
  }

  const bright = points.map((p, k) => p.bright > 0.8 ? k : -1).filter(k => k >= 0);

  // Roads: smooth curves through a few places, laid on the ground.
  const curve = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  const roads = [
    [[-4, 0], [-1, 4], [2.6, 8], [3.4, 12.5], [7, 17], [8, 24], [14, 31]],
    [[9, 0], [6.5, 5], [2.6, 8], [-3, 11.5], [-7, 17], [-8, 26]],
    [[-20, 9], [-10, 9.5], [-3, 11.5], [3.4, 12.5], [10, 13], [21, 11]],
    [[-14, 2], [-8, 6], [-10, 9.5], [-7, 17], [2, 20], [8, 24], [20, 26]],
    [[20, 3], [12, 6.5], [10, 13], [12.5, 18.6], [8, 24]]
  ].map(places => {
    const line = [];
    for (let i = 0; i < places.length - 1; i++) {
      const b = places[i], c = places[i + 1], a = places[i - 1] || b, d = places[i + 2] || c;
      for (let s = 0; s < 34; s++) {
        const x = curve(a[0], b[0], c[0], d[0], s / 34), z = curve(a[1], b[1], c[1], d[1], s / 34);
        line.push({ x, y: ground(x, z) + 0.05, z });
      }
    }
    return line;
  });
  const stops = [[2.6, 8], [-3, 11.5], [3.4, 12.5], [10, 13], [-7, 17], [8, 24], [-10, 9.5]]
    .map(([x, z]) => ({ x, y: ground(x, z) + 0.05, z }));

  const trucks = [];
  roads.forEach((road, i) => {
    for (let k = 0; k < 7; k++) trucks.push({
      road, start: (k + rand(i * 9 + k)) / 7,
      speed: (0.016 + 0.012 * rand(i + k * 3)) * (k % 2 ? -1 : 1), orange: k % 3 !== 1
    });
  });

  const makeGlow = rgb => {
    const c = typeof document === 'undefined' ? new OffscreenCanvas(64, 64) : document.createElement('canvas'), q = c.getContext('2d');
    c.width = c.height = 64;
    const fill = q.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, '#fff');
    fill.addColorStop(0.14, `rgba(${rgb},.9)`);
    fill.addColorStop(0.4, `rgba(${rgb},.22)`);
    fill.addColorStop(1, `rgba(${rgb},0)`);
    q.fillStyle = fill;
    q.fillRect(0, 0, 64, 64);
    return c;
  };
  const orangeGlow = makeGlow('255,118,58'), blueGlow = makeGlow('110,200,255');
  const glow = (image, p, r) => g.drawImage(image, p.x - r, p.y - r, 2 * r, 2 * r);

  let sharpness = touch ? 1.5 : 2, slow = 0, lastTime = 0;
  const FAR = [0.27, 0.27, 0.25, 0.2, 0.14, 0.08];

  return (time, { W, H, dpr, words, quiet, scroll = 0 }) => {
    // Slow device: lower the drawing resolution once instead of dropping frames.
    if (time - lastTime > (touch ? 0.045 : 0.03) && time > 0.5) slow++; else slow = Math.max(0, slow - 0.5);
    if (slow > 12) { sharpness = 1; slow = 0; }
    lastTime = time;

    const ratio = Math.min(dpr, sharpness), wide = Math.round(W * ratio), high = Math.round(H * ratio);
    if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const narrow = W <= 900 && W < H * 1.1;
    const settle = quiet ? 1 : Math.min(1, time / 1.9);
    const eased = 1 - (1 - settle) ** 4;

    // Camera: drifts slowly, and drops toward the road as you scroll.
    const drift = Math.sin(time / 9) * 0.35;
    const cx = (narrow ? 2.4 : -0.6) + drift + scroll * 2.6, cy = 4.3 - scroll * 2.5, cz = -3.4 + scroll * 7;
    const lens = (narrow ? 0.95 : 0.62) * Math.max(W, H * 0.9), horizon = H * (narrow ? 0.2 : 0.36);
    const tilt = 0.2 - scroll * 0.06, cos = Math.cos(tilt), sin = Math.sin(tilt);
    const project = (x, y, z) => {
      x -= cx; y -= cy; z -= cz;
      const depth = z * cos - y * sin;
      if (depth < 0.35) return null;
      const f = lens / depth;
      return { x: W / 2 + x * f, y: horizon - (y * cos + z * sin) * f, depth };
    };
    const place = p => project(p.x, p.y, p.z);

    // Sky
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#040813');
    sky.addColorStop(narrow ? 0.24 : 0.34, '#0a2444');
    sky.addColorStop(0.62, '#071630');
    sky.addColorStop(1, '#050b18');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';

    // Ground grid, drawn in six groups that fade with distance
    const reach = W / 2 / lens * 1.25; // how far sideways the camera sees, per unit of distance
    const seen = points.map(p => Math.abs(p.x - cx) > (p.z - cz) * reach + 2 ? null : project(p.x, p.y + (1 - eased) * p.drop, p.z));
    const groups = FAR.map(() => new Path2D());
    for (let k = 0; k < seen.length; k++) {
      const a = seen[k];
      if (!a || a.x < -90 || a.x > W + 90 || a.y > H + 90) continue;
      const path = groups[Math.min(5, Math.floor(a.depth / 5.2))];
      const right = (k + 1) % COLS ? seen[k + 1] : null, back = seen[k + COLS];
      if (right) { path.moveTo(a.x, a.y); path.lineTo(right.x, right.y); }
      if (back) { path.moveTo(a.x, a.y); path.lineTo(back.x, back.y); }
    }
    g.lineWidth = 1;
    groups.forEach((path, i) => { g.strokeStyle = `rgba(78,164,226,${FAR[i] * eased * eased})`; g.stroke(path); });
    const dots = FAR.map(() => new Path2D());
    for (const k of bright) {
      const a = seen[k];
      if (a && a.depth < 24 && a.x > 0 && a.x < W && a.y < H) dots[Math.floor(a.depth / 5.2)].rect(a.x - 0.8, a.y - 0.8, 1.6, 1.6);
    }
    dots.forEach((path, i) => { g.fillStyle = `rgba(170,222,255,${0.72 - i * 0.12})`; g.fill(path); });

    // Roads draw in as the ground settles
    const drawn = Math.max(0, (settle - 0.45) / 0.55);
    for (const road of roads) {
      const line = road.slice(0, Math.floor(road.length * drawn)).map(place);
      for (let i = 0; i < line.length - 1; i += 10) {
        // Ten steps at a time share one path; brightness and width follow distance.
        const path = new Path2D(), near = line[Math.min(i + 5, line.length - 1)] || line[i];
        let started = false;
        for (const p of line.slice(i, i + 11)) {
          if (!p) { started = false; continue; }
          started ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y);
          started = true;
        }
        if (!near) continue;
        for (const [width, alpha] of [[9, 0.07], [3.6, 0.2], [1.3, 0.85]]) {
          g.strokeStyle = `rgba(112,200,255,${alpha * Math.max(0.12, 1 - near.depth / 30)})`;
          g.lineWidth = width * Math.min(1.8, 7 / near.depth);
          g.stroke(path);
        }
      }
    }

    // Stops, then trucks with their light trails
    g.globalAlpha = quiet ? 1 : Math.max(0, Math.min(1, (time - 1.7) / 0.9));
    for (const stop of stops) { const p = place(stop); if (p) glow(blueGlow, p, Math.min(46, 210 / p.depth)); }
    for (const { road, start, speed, orange } of trucks) {
      const at = f => {
        const s = Math.max(0, Math.min(road.length - 1.001, f * (road.length - 1))), i = Math.floor(s), m = s - i, a = road[i], b = road[i + 1];
        return project(a.x + (b.x - a.x) * m, a.y + (b.y - a.y) * m + 0.04, a.z + (b.z - a.z) * m);
      };
      const f0 = (((start + time * speed) % 1) + 1) % 1, head = at(f0);
      if (!head) continue;
      g.lineWidth = Math.min(6, 26 / head.depth);
      for (let i = 1, from = head; i < 16; i++) {
        const f = f0 - Math.sign(speed) * i * 0.0055, to = f < 0 || f > 1 ? null : at(f);
        if (!to) break;
        g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y);
        g.strokeStyle = orange ? `rgba(255,120,58,${0.95 * (1 - i / 16)})` : `rgba(190,230,255,${0.7 * (1 - i / 16)})`;
        g.stroke();
        from = to;
      }
      glow(orange ? orangeGlow : blueGlow, head, Math.min(40, 190 / head.depth));
    }

    // Darken behind the words, and fade to the page colour at the end of the scroll
    g.globalCompositeOperation = 'source-over';
    const shade = narrow ? g.createLinearGradient(0, words - H * 0.14, 0, words + H * 0.05) : g.createLinearGradient(0, 0, W * 0.66, 0);
    if (narrow) { shade.addColorStop(0, 'rgba(5,11,24,0)'); shade.addColorStop(1, 'rgba(5,11,24,.93)'); }
    else { shade.addColorStop(0, 'rgba(5,11,24,.93)'); shade.addColorStop(0.5, 'rgba(5,11,24,.72)'); shade.addColorStop(1, 'rgba(5,11,24,0)'); }
    g.globalAlpha = 1 - scroll * 0.95;
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = Math.max(0, (scroll - 0.72) / 0.28);
    g.fillStyle = '#050b18';
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;

  };
}

// Worker side: script.js sends the canvas once, then the page's size and state.
if (typeof document === 'undefined') {
  const next = self.requestAnimationFrame ? f => self.requestAnimationFrame(f) : f => setTimeout(() => f(performance.now()), 33);
  let draw, view, waiting = false, last = 0, clock = 0;
  const tick = now => {
    waiting = false;
    if (!view.visible) return;
    if (last && now - last < 30 && !view.quiet) return wake(); // about 30 frames a second
    clock += last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    draw(clock, view);
    if (!view.quiet) wake();
  };
  const wake = () => { if (!waiting) { waiting = true; next(tick); } };
  onmessage = ({ data }) => {
    if (data.canvas) draw = makeNetwork(data.canvas, true);
    view = data.view;
    last = 0;
    wake();
  };
}
