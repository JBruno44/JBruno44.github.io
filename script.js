// Two canvas scenes (the road network and the game platform) plus small page behaviours.
// Everything on the page can be read without this file.

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let paused = false;
const still = () => paused || reduced.matches;

// Phones and tablets: the opening scrolls away like a normal page (see style.css).
const light = matchMedia('(max-width: 900px), (pointer: coarse)');

// Runs draw(seconds) every frame while the canvas is on screen. When motion is
// paused or reduced, it draws one settled frame, and again whenever something changes.
function animate(canvas, draw) {
  let visible = false, frame = 0, last = 0, clock = 0;
  const tick = now => {
    frame = 0;
    if (!visible) return;
    if (light.matches && last && now - last < 30 && !still()) { frame = requestAnimationFrame(tick); return; } // about 30 a second
    clock += last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    draw(clock);
    if (!still()) frame = requestAnimationFrame(tick);
  };
  const wake = () => { last = 0; if (visible && !frame) frame = requestAnimationFrame(tick); };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(canvas);
  new ResizeObserver(wake).observe(canvas);
  reduced.addEventListener('change', wake);
  document.addEventListener('motionchange', wake);
  addEventListener('scroll', () => { if (still() && !light.matches) wake(); }, { passive: true });
}

// Matches the canvas to its size on the page and returns that size.
function fit(canvas, ctx, maxRatio = 2) {
  const ratio = Math.min(devicePixelRatio || 1, maxRatio);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return [w, h];
}

/* ---------- Opening: a road network at night ---------- */
{
  const canvas = document.getElementById('network');
  const stage = document.querySelector('.stage');
  const hero = document.querySelector('.hero');
  const pauseButton = document.querySelector('.pause');

  const view = () => ({ W: canvas.clientWidth, H: canvas.clientHeight, dpr: devicePixelRatio || 1, words: hero.offsetTop, quiet: still() });

  // Phones and tablets: draw on a separate thread, so scrolling and the animation never wait for each other.
  const separate = matchMedia('(pointer: coarse)').matches && window.Worker && window.OffscreenCanvas && canvas.transferControlToOffscreen;
  if (separate) {
    const worker = new Worker('network.js?v=3'), surface = canvas.transferControlToOffscreen();
    let visible = true;
    const send = () => worker.postMessage({ view: { ...view(), visible } });
    worker.postMessage({ canvas: surface, view: { ...view(), visible } }, [surface]);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; send(); }).observe(canvas);
    const resized = new ResizeObserver(send);
    resized.observe(canvas);
    resized.observe(hero);
    reduced.addEventListener('change', send);
    document.addEventListener('motionchange', send);
  } else {
    const draw = makeNetwork(canvas, light.matches);
    animate(canvas, time => {
      const scroll = light.matches ? 0 : Math.max(0, Math.min(1, scrollY / Math.max(1, stage.offsetHeight - innerHeight)));
      draw(time, { ...view(), scroll });
      hero.style.opacity = Math.max(0, 1 - scroll * 2.6);
      hero.style.transform = still() ? '' : `translateY(${-scroll * 90}px)`;
      hero.style.visibility = scroll > 0.42 ? 'hidden' : '';
      pauseButton.style.opacity = hero.style.opacity;
      pauseButton.style.visibility = hero.style.visibility;
    });
  }

  pauseButton.hidden = reduced.matches;
  reduced.addEventListener('change', () => { pauseButton.hidden = reduced.matches; });
  pauseButton.addEventListener('click', () => {
    paused = !paused;
    pauseButton.textContent = paused ? 'Play motion' : 'Pause motion';
    document.dispatchEvent(new Event('motionchange'));
  });
}

/* ---------- Unity games: a platform moving the way the game script moves it ---------- */
{
  const canvas = document.getElementById('platform');
  const g = canvas.getContext('2d');
  let position = 0, target = 1, changed = 0, last = 0;

  animate(canvas, time => {
    const dt = time - last;
    last = time;
    if (time - changed > 2.6) { target = 1 - target; changed = time; } // ChangeTarget()
    position += (target - position) * 2.2 * dt;                        // Vector3.Lerp()
    const at = reduced.matches ? 0.5 : position;

    const [W, H] = fit(canvas, g), lens = Math.min(W * 0.95, H * 1.55);
    const p = (x, y, z) => [W / 2 + x * lens / z, H * 0.34 - y * lens / z];
    const line = (a, b) => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
    const face = (corners, color) => {
      g.beginPath(); corners.forEach((c, i) => i ? g.lineTo(...c) : g.moveTo(...c)); g.closePath();
      g.fillStyle = color; g.fill();
    };
    const box = (cx, cy, w, h, d, [top, front, side]) => {
      const c = (x, y, z) => p(cx + x * w / 2, cy + y * h / 2, 4 + z * d / 2), s = cx > 0 ? -1 : 1;
      face([c(s, 1, -1), c(s, 1, 1), c(s, -1, 1), c(s, -1, -1)], side);
      face([c(-1, 1, -1), c(1, 1, -1), c(1, 1, 1), c(-1, 1, 1)], top);
      face([c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1), c(-1, -1, -1)], front);
    };

    const back = g.createLinearGradient(0, 0, 0, H);
    back.addColorStop(0, '#081a33');
    back.addColorStop(1, '#12406d');
    g.fillStyle = back;
    g.fillRect(0, 0, W, H);

    g.lineWidth = 1;
    g.strokeStyle = 'rgba(111,195,242,.2)';
    for (let i = -14; i <= 14; i++) line(p(i * 0.6, -1.5, 2.4), p(i * 0.6, -1.5, 11));
    for (let i = 0; i < 13; i++) line(p(-8.4, -1.5, 2.6 + i * 0.7), p(8.4, -1.5, 2.6 + i * 0.7));

    const x = -0.78 + 1.56 * at, shadow = p(x, -1.5, 4);
    g.fillStyle = 'rgba(3,10,24,.5)';
    g.beginPath(); g.ellipse(shadow[0], shadow[1], lens * 0.105, lens * 0.0225, 0, 0, 7); g.fill();

    const ledge = ['#3f83b8', '#1c4f7d', '#143c61'];
    box(-2.45, -1.08, 2, 0.84, 1, ledge);
    box(2.45, -1.08, 2, 0.84, 1, ledge);
    box(x, -0.75, 0.86, 0.17, 0.86, ['#ff9a6c', '#e0602a', '#b84a1c']);
  });
}

/* ---------- Project pictures appear once as you reach them ---------- */
if (!reduced.matches) {
  const shots = [...document.querySelectorAll('.shot')].filter(s => s.getBoundingClientRect().top > innerHeight);
  const show = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.remove('wait');
    show.unobserve(entry.target);
  }), { rootMargin: '0px 0px -8% 0px' });
  shots.forEach(shot => { shot.classList.add('wait'); show.observe(shot); });
}

/* ---------- Underline the section you are reading ---------- */
{
  const links = [...document.querySelectorAll('.toc a, .bar a')];
  const targets = [...new Set(links.map(a => a.hash))].map(hash => document.querySelector(hash));
  let current;
  const mark = () => {
    let now = targets[0];
    for (const t of targets) if (t.getBoundingClientRect().top < innerHeight * 0.45) now = t;
    if (scrollY + innerHeight > document.documentElement.scrollHeight - 4) now = targets[targets.length - 1];
    if (now === current) return;
    current = now;
    for (const a of links) a.hash === '#' + now.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  };
  addEventListener('scroll', mark, { passive: true });
  addEventListener('resize', mark);
  mark();
}
