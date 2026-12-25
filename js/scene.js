// The tunnel, the static and the figure. Everything is drawn in code at low resolution.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function createScene(canvas) {
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas');
  const noise = document.createElement('canvas');
  noise.width = noise.height = 256;
  const now = { distance: 0.3, damage: 0.4, light: 0, figure: 'off', clean: false };
  let target = { ...now }, W = 0, H = 0, horizon = 0.4, burstUntil = 0, last = 0, frame = 0, pose = null, shots = [], nextShot = 0, flashFrom = 0, flashUntil = 0, drawnLight = -1;

  {
    const n = noise.getContext('2d'), img = n.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data.set([v, v, v, 255], i);
    }
    n.putImageData(img, 0, 0);
  }

  function resize() {
    const wide = innerWidth > innerHeight;
    W = canvas.width = base.width = wide ? 360 : 200;
    H = canvas.height = base.height = Math.round(W * innerHeight / innerWidth);
    horizon = wide ? 0.4 : 0.27; // on phones the text sits in the lower part
    drawnLight = -1;
  }

  function drawTunnel() {
    const b = base.getContext('2d'), img = b.createImageData(W, H);
    const cx = W / 2, cy = H * horizon, unit = Math.min(W, H) / 2, mouth = 0.2 + now.light * 0.16;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (x - cx) / unit, dy = (y - cy) / unit, r = Math.hypot(dx, dy) + 1e-4;
      const floor = dy > 0.08 + 0.45 * Math.abs(dx) && dy > mouth * 0.55;
      let v, blue = 0;
      if (r < mouth && !floor) { v = 245; blue = now.clean ? 1 : 0; }
      else {
        const fall = Math.exp(-(r - mouth) * 1.5);
        if (floor) {
          const wet = Math.exp(-Math.abs(dx) / (0.1 + dy * 0.16)) * (0.6 + 0.4 * Math.sin(dy * 47 + Math.sin(dx * 19) * 2));
          v = 16 + 60 * fall + 170 * wet * Math.exp(-dy * 0.9);
        } else v = (0.62 + 0.38 * Math.sin(Math.log(r) * 38)) * (26 + 175 * fall);
        v *= 1 + now.light * 0.35;
      }
      img.data.set(blue ? [150 + 60 * (r / mouth), 200 + 25 * (r / mouth), 245, 255] : [v, v, v * 0.97, 255], (y * W + x) * 4);
    }
    b.putImageData(img, 0, 0);
    drawnLight = now.light;
  }

  // Hard cuts only, never a fade. 'glimpse' (menus): a short burst of poses, rarely.
  // 'present' (end of a tape): there, but he keeps twitching and cutting out. 'still': just stands.
  const rand = (a, b) => a + Math.random() * (b - a);
  const POSES = [
    { near: 0, tilt: 0, x: 0 }, { near: 0, tilt: 0.45, x: 0.02 },
    { near: 0.3, tilt: 0, x: 0 }, { near: 0.12, tilt: -0.6, x: -0.05 },
  ];
  function stageFigure(t) {
    if (t >= flashFrom && t < flashUntil && !calm.matches) { pose = POSES[0]; return; }
    if (now.figure === 'off') { pose = null; return; }
    if (now.figure === 'still') { pose = POSES[0]; return; }
    if (calm.matches) { pose = now.figure === 'present' ? POSES[0] : null; return; }
    if (t < nextShot) return;
    if (!shots.length) {
      const present = now.figure === 'present';
      for (let i = Math.floor(rand(2, 5)); i > 0; i--) {
        shots.push([POSES[Math.floor(rand(0, POSES.length))], rand(80, 260)], [null, rand(80, 200)]);
      }
      shots.push(present ? [POSES[0], rand(500, 1100)] : [null, rand(20000, 40000)]);
    }
    const [next, ms] = shots.shift();
    pose = next;
    nextShot = t + ms;
  }

  function drawFigure() {
    const near = Math.min(1.15, now.distance + pose.near);
    const unit = Math.min(W, H) / 2, h = unit * (0.3 + near * 1.45);
    const x = W / 2 + unit * (0.03 + pose.x), foot = H * horizon + unit * (0.12 + near * 0.95), top = foot - h;
    ctx.fillStyle = '#050505';
    const s = h * 0.075;
    ctx.beginPath(); // jacket and legs
    ctx.moveTo(x - s * 1.25, top + h * 0.17); ctx.lineTo(x + s * 1.25, top + h * 0.17);
    ctx.lineTo(x + s * 0.85, top + h * 0.52); ctx.lineTo(x + s * 0.8, foot);
    ctx.lineTo(x + s * 0.15, foot); ctx.lineTo(x, top + h * 0.56); ctx.lineTo(x - s * 0.15, foot);
    ctx.lineTo(x - s * 0.8, foot); ctx.lineTo(x - s * 0.85, top + h * 0.52);
    ctx.fill();
    ctx.lineWidth = Math.max(1, s * 0.45); ctx.strokeStyle = '#050505';
    for (const side of [-1, 1]) { // arms that are too long
      ctx.beginPath(); ctx.moveTo(x + side * s * 1.15, top + h * 0.19);
      ctx.lineTo(x + side * s * 1.75, top + h * 0.42); ctx.lineTo(x + side * s * 1.5, top + h * 0.68); ctx.stroke();
    }
    ctx.fillStyle = '#8f8f8a'; // no face
    ctx.beginPath(); ctx.ellipse(x + s * pose.tilt, top + h * 0.085, s * 0.62, h * 0.068, pose.tilt, 0, 7); ctx.fill();
    ctx.fillRect(x - s * 0.25, top + h * 0.13, s * 0.5, h * 0.05);
  }

  function draw(t) {
    frame = requestAnimationFrame(draw);
    if (t - last < (calm.matches ? 500 : 80)) return;
    last = t;
    for (const k of ['damage', 'light']) {
      const gap = target[k] - now[k];
      now[k] = Math.abs(gap) < 0.02 || calm.matches ? target[k] : now[k] + gap * 0.18;
    }
    now.distance = target.distance;
    if (now.figure !== target.figure) { now.figure = target.figure; shots = []; nextShot = now.figure === 'present' ? 0 : t + rand(8000, 20000); pose = null; }
    stageFigure(t);
    if (now.clean !== target.clean) { now.clean = target.clean; drawnLight = -1; }
    if (Math.abs(drawnLight - now.light) > 0.03 || (drawnLight !== now.light && now.light === target.light)) drawTunnel();

    ctx.drawImage(base, 0, 0);
    if (pose) drawFigure();
    if (now.clean) return;

    const bursting = t < burstUntil && !calm.matches;
    const dmg = bursting ? 1 : now.damage;
    if (!calm.matches) {
      const strips = Math.floor(dmg * 5 * Math.random());
      for (let i = 0; i < strips; i++) {
        const y = Math.floor(Math.random() * H), h = 2 + Math.floor(Math.random() * 12);
        ctx.drawImage(canvas, 0, y, W, h, (Math.random() - 0.5) * 26 * dmg, y, W, h);
      }
      const bar = ((t / 38) % (H * 1.6)) - 20; // slow tracking bar
      ctx.globalAlpha = 0.1 + dmg * 0.22;
      ctx.drawImage(noise, 0, 0, 256, 8, 0, bar, W, 9);
    }
    ctx.globalAlpha = bursting ? 0.5 : 0.1 + dmg * 0.14;
    const ox = calm.matches ? 0 : Math.random() * 256, oy = calm.matches ? 0 : Math.random() * 256;
    for (let y = -oy; y < H; y += 256) for (let x = -ox; x < W; x += 256) ctx.drawImage(noise, x, y);
    ctx.globalAlpha = 1;
  }

  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame);
    if (!document.hidden) frame = requestAnimationFrame(draw);
  });
  resize();
  frame = requestAnimationFrame(draw);
  return {
    set(changes) { target = { ...target, ...changes }; },
    burst(ms = 350) { burstUntil = performance.now() + ms; },
    flash(delay = 400, ms = 200) { flashFrom = performance.now() + delay; flashUntil = flashFrom + ms; },
    stop() { cancelAnimationFrame(frame); },
  };
}
