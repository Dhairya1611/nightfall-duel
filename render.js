(() => {
  'use strict';

  // Every pose stores the hips, shoulders, head, elbows, hands, knees and feet.
  // The rig interpolates between these keyframes and scales to the playfield.
  const poses = {
    idle: [0,-86, 5,-151, 10,-175, -13,-125, 10,-142, 35,-130, 47,-145, -30,-42, -41,-6, 31,-44, 38,-6],
    stepA: [-3,-94, 9,-154, 17,-177, -12,-127, 7,-106, 37,-134, 51,-113, -29,-50, -55,-7, 31,-54, 59,-7],
    stepB: [3,-94, 11,-154, 18,-177, 31,-129, 42,-112, 2,-126, 18,-111, 8,-47, 34,-16, -12,-45, -32,-8],
    guard: [-7,-77, -2,-133, 7,-161, 23,-124, 31,-151, 30,-114, 45,-143, -26,-42, -44,-6, 28,-42, 38,-6],
    lightLoad: [-12,-86, -8,-146, 3,-172, 18,-127, 33,-146, -33,-122, -46,-133, -34,-46, -44,-6, 30,-42, 40,-6],
    lightHit: [9,-87, 30,-144, 43,-166, 17,-117, 41,-108, 66,-143, 97,-139, -24,-51, -48,-7, 49,-43, 49,-6],
    heavyLoad: [-14,-79, -26,-140, -19,-168, -45,-119, -21,-116, -37,-169, -27,-200, -43,-44, -49,-6, 20,-48, 42,-6],
    heavyHit: [17,-70, 47,-126, 66,-145, 28,-104, 35,-79, 78,-119, 102,-86, -24,-43, -50,-8, 61,-41, 57,-6],
    dodge: [-13,-42, -38,-83, -65,-92, -1,-67, 23,-77, -29,-49, -15,-34, 20,-31, 48,-6, -4,-12, -30,-7],
    jump: [-2,-84, 13,-144, 19,-169, -13,-132, -23,-101, 43,-128, 60,-142, -38,-48, -57,-30, 37,-63, 29,-24],
    hurt: [-11,-77, -29,-138, -43,-162, -56,-134, -79,-107, 1,-116, 24,-122, -34,-47, -42,-6, 23,-42, 47,-8],
    down: [-13,-25, -60,-24, -85,-17, -76,-12, -100,-5, -38,-7, -13,-4, 21,-26, 52,-5, 18,-11, 50,-6],
  };
  const mix = (a, b, t) => a.map((n, i) => n + (b[i] - n) * t);
  const ease = n => n * n * (3 - 2 * n);
  const bounded = n => Math.max(0, Math.min(n, 1));

  function poseFor(f, time) {
    if (!f.hp) return poses.down;
    if (f.hurt) return mix(poses.idle, poses.hurt, Math.min(1, f.hurt * 11));
    if (f.dodge) return mix(poses.idle, poses.dodge, Math.sin(Math.PI * (f.dodge / .38)) ** .55);
    if (f.attack) {
      const { kind, spec, time: elapsed } = f.attack;
      const load = poses[`${kind}Load`];
      const hit = poses[`${kind}Hit`];
      if (elapsed < spec.windup) return mix(poses.idle, load, ease(bounded(elapsed / spec.windup)));
      if (elapsed < spec.windup + .085) return mix(load, hit, ease(bounded((elapsed - spec.windup) / .085)));
      return mix(hit, poses.idle, ease(bounded((elapsed - spec.windup - .085) / (spec.total - spec.windup - .085))));
    }
    if (f.y) return poses.jump;
    if (f.guard) return poses.guard;
    if (f.move) {
      const cycle = f.walk % (Math.PI * 2);
      const t = (Math.cos(cycle) + 1) / 2;
      const pose = mix(poses.stepA, poses.stepB, t);
      pose[17] -= Math.max(0, Math.sin(cycle)) * 18;
      pose[21] -= Math.max(0, -Math.sin(cycle)) * 18;
      return pose;
    }
    const pose = [...poses.idle];
    for (const i of [1, 3, 5, 7, 9, 11, 13]) pose[i] += Math.sin(time * 3.7 + f.facing) * 2;
    return pose;
  }

  function shape(c, points, fill, stroke) {
    c.beginPath();
    c.moveTo(...points[0]);
    for (const point of points.slice(1)) c.lineTo(...point);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }

  function limb(c, a, b, thickness, taper, far) {
    c.save();
    c.translate(...a);
    c.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cloth = c.createLinearGradient(0, -thickness, 0, thickness);
    cloth.addColorStop(0, far ? '#312527' : '#69504b');
    cloth.addColorStop(.37, far ? '#171317' : '#282126');
    cloth.addColorStop(1, '#09090e');
    c.beginPath(); c.moveTo(-5, -thickness * .65);
    c.bezierCurveTo(3, -thickness, length * .3, -thickness * 1.04, length-4, -taper);
    c.quadraticCurveTo(length+8, -taper*.8, length+5, taper*.55);
    c.quadraticCurveTo(length-1, taper*1.15, length-6, taper);
    c.bezierCurveTo(length*.45, thickness*.89, 5, thickness*1.18, -5, thickness*.6);
    c.closePath(); c.fillStyle = cloth; c.fill();
    c.strokeStyle = far ? '#221d21' : '#4b3836';
    for (let x = length * .56; x < length - 2; x += 6) {
      c.beginPath(); c.moveTo(x, -taper + 1); c.lineTo(x + 4, taper - 1); c.stroke();
    }
    c.restore();
  }

  function drawFighter(c, f, time, variant) {
    const p = poseFor(f, time);
    const [hip, shoulder, head, rearElbow, rearHand, elbow, hand, rearKnee, rearFoot, knee, foot] = Array.from({ length: 11 }, (_, i) => p.slice(i * 2, i * 2 + 2));
    const [sx, sy] = shoulder;
    const [hx, hy] = hip;
    const [nx, ny] = head;
    const rim = f.color + '70';

    c.save();
    c.scale(f.facing, 1);
    if (variant === 3) c.scale(1.13, 1.04);
    if (variant === 2) c.scale(.92, 1.02);
    if (f.hurt > .115) c.filter = 'brightness(1.35)';
    const flutter = Math.sin(time * 8 + f.x * .05);
    c.beginPath();
    c.moveTo(nx-6, ny+11);
    c.bezierCurveTo(nx-28, ny+7, nx-33, ny+23+flutter*5, nx-62, ny+17+flutter*11);
    c.bezierCurveTo(nx-44, ny+26+flutter*11, nx-34, ny+27, nx-7, ny+16);
    c.fillStyle = variant === 2 ? '#28505a' : variant === 3 ? '#59282c' : '#733731';
    c.fill();
    limb(c, [sx-7,sy+6], rearElbow, 9, 7, true);
    limb(c, rearElbow, rearHand, 7, 5, true);
    limb(c, [hx-5,hy], rearKnee, 13, 10, true);
    limb(c, rearKnee, rearFoot, 10, 7, true);
    shape(c, [[rearFoot[0]-9,rearFoot[1]-5],[rearFoot[0]+7,rearFoot[1]-4],[rearFoot[0]+19,rearFoot[1]+1],[rearFoot[0]+19,rearFoot[1]+6],[rearFoot[0]-10,rearFoot[1]+6]], '#111014');
    limb(c, [hx+6,hy], knee, 15, 11, false);
    limb(c, knee, foot, 11, 7, false);
    shape(c, [[foot[0]-8,foot[1]-7],[foot[0]+4,foot[1]-7],[foot[0]+19,foot[1]+1],[foot[0]+21,foot[1]+5],[foot[0]-9,foot[1]+6]], '#17141a', '#71534a');
    const jacket = c.createLinearGradient(sx-23, sy, sx+25, sy+19);
    jacket.addColorStop(0, variant === 2 ? '#46595d' : '#58413c'); jacket.addColorStop(.24, '#252026'); jacket.addColorStop(.72, '#100f16'); jacket.addColorStop(1, '#4b3537');
    shape(c, [[sx-15,sy-9],[sx+4,sy-10],[sx+20,sy+1],[sx+17,sy+23],[hx+13,hy-3],[hx+13,hy+14],[hx-19,hy+22],[hx-18,hy-4],[sx-22,sy+10]], jacket, rim);
    shape(c, [[sx-9,sy-8],[sx+1,sy-3],[hx+9,hy-8],[hx+2,hy-2],[sx-16,sy+11]], '#4a3838');
    shape(c, [[hx-17,hy-10],[hx+14,hy-9],[hx+15,hy-3],[hx-17,hy+1]], variant === 2 ? '#356469' : '#713e35');
    if (variant === 1 || variant === 3) {
      for (let i = 0; i < 5; i++) {
        const rowY = sy + 8 + i * 7;
        const rowX = sx + (hx - sx) * i * .12;
        shape(c, [[rowX-14,rowY],[rowX+15,rowY-2],[rowX+12,rowY+4],[rowX-12,rowY+5]], i % 2 ? '#352a30' : '#463333', '#855a514c');
      }
    }
    limb(c, [nx-2,ny+10], [sx+2,sy+2], 8, 9, true);
    c.beginPath(); c.moveTo(nx-13, ny+5);
    c.bezierCurveTo(nx-18,ny-9,nx-10,ny-20,nx+2,ny-19);
    c.quadraticCurveTo(nx+15,ny-19,nx+17,ny-3);
    c.lineTo(nx+19,ny+4); c.lineTo(nx+11,ny+9);
    c.quadraticCurveTo(nx+12,ny+20,nx-7,ny+13);
    c.closePath(); c.fillStyle = '#1d191f'; c.fill();
    c.strokeStyle = rim; c.lineWidth = 1; c.stroke();
    shape(c, [[nx-9,ny-10],[nx+6,ny-11],[nx+15,ny-6],[nx+15,ny-2],[nx-7,ny-1]], variant === 2 ? '#41626a' : '#59403c');
    shape(c, [[nx+5,ny-3],[nx+14,ny-3],[nx+12,ny-1],[nx+5,ny]], f.color);
    shape(c, [[nx-9,ny+3],[nx+16,ny+2],[nx+11,ny+13],[nx-4,ny+15]], '#121117');
    if (variant === 1 || variant === 3) {
      shape(c, [[nx-18,ny-1],[nx-14,ny-13],[nx-7,ny-21],[nx+3,ny-24],[nx+12,ny-19],[nx+21,ny-8],[nx+14,ny-5],[nx-5,ny-5],[nx-12,ny+12]], '#392b2d', rim);
      if (variant === 3) shape(c, [[nx-13,ny-12],[nx-26,ny-27],[nx-7,ny-22],[nx+1,ny-18]], '#58423e', rim);
    }
    limb(c, [sx+9,sy+2], elbow, variant === 3 ? 15 : 12, 8, false);
    if (variant === 1 || variant === 3) shape(c, [[sx+4,sy-8],[sx+18,sy-4],[sx+25,sy+7],[sx+19,sy+17],[sx+8,sy+12],[sx+2,sy+3]], '#49363a', rim);
    limb(c, elbow, hand, 9, 6, false);
    c.fillStyle = '#433331';
    c.beginPath(); c.ellipse(hand[0], hand[1], 7, 6, -.3, 0, Math.PI*2); c.fill();
    c.restore();
  }

  class ArenaRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.context = canvas.getContext('2d', { alpha: false });
      this.image = new Image();
      this.image.src = window.NIGHTFALL_ARENA || 'ember-gate.jpg';
      this.particles = [];
      this.slashes = [];
      this.shake = 0;
      this.hitStop = 0;
      this.reduce = matchMedia('(prefers-reduced-motion: reduce)');
      this.embers = Array.from({ length: 35 }, (_, i) => [Math.random(), Math.random(), 1 + Math.random() * 2, i]);
    }

    effect(type, f, kind, attacker) {
      if (type === 'swing') {
        this.slashes.push({ x: f.x, y: f.y, face: f.facing, color: f.color, life: .23, heavy: kind === 'heavy' });
        return;
      }
      const impact = ['hit', 'break', 'block'].includes(type);
      if (!impact && !['dodge', 'land', 'jump'].includes(type)) return;
      const heavy = kind === 'heavy';
      if (impact) {
        this.shake = this.reduce.matches ? 0 : heavy ? 9 : 4;
        this.hitStop = heavy ? .065 : .038;
      }
      const color = type === 'block' ? '#acd8ed' : impact ? '#ffd095' : '#d2986c';
      const count = this.reduce.matches ? 4 : impact ? heavy ? 27 : 15 : 9;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 45 + Math.random() * (impact ? 265 : 65);
        const life = .19 + Math.random() * .27;
        this.particles.push({ x: f.x - (attacker?.facing || 0) * 14, y: -f.y - (impact ? 116 : 3), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color, impact });
      }
    }

    render(dt, time, fighters, variant = 0) {
      const rect = this.canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = rect.width, h = rect.height;
      if (!w || !h) return;
      if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(h * ratio)) {
        this.canvas.width = Math.round(w * ratio);
        this.canvas.height = Math.round(h * ratio);
      }
      const c = this.context;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.fillStyle = '#392527'; c.fillRect(0, 0, w, h);
      const artWidth = this.image.naturalWidth;
      if (artWidth) {
        const width = Math.max(w, h * 1.28);
        c.drawImage(this.image, (w - width) * .5, 0, width, h);
      }
      if (variant === 1) { c.fillStyle = '#243e6027'; c.fillRect(0, 0, w, h); }
      if (variant === 2) { c.fillStyle = '#8e22262b'; c.fillRect(0, 0, w, h); }
      const vignette = c.createRadialGradient(w*.52, h*.50, h*.16, w*.52, h*.50, w*.69);
      vignette.addColorStop(0, '#0f0a0d00'); vignette.addColorStop(1, '#10090e85');
      c.fillStyle = vignette; c.fillRect(0, 0, w, h);
      const floor = h * .882;
      const scale = Math.min(h / 450, Math.max(.52, w / 1000)) * 1.08;
      const toX = x => w * (.03 + .94 * x / 1000);
      c.save();
      this.shake = Math.max(0, this.shake - dt * 39);
      this.hitStop = Math.max(0, this.hitStop - dt);
      if (this.shake) c.translate(Math.sin(time*156)*this.shake, Math.cos(time*121)*this.shake*.55);
      for (const [index, f] of fighters.entries()) {
        const x = toX(f.x);
        c.save();
        c.translate(x, floor);
        c.scale(scale, scale);
        c.fillStyle = `rgba(19,8,12,${.48 - Math.min(.3, f.y / 330)})`;
        c.beginPath(); c.ellipse(0, 2, 54, 8, 0, 0, Math.PI * 2); c.fill();
        c.translate(0, -f.y);
        if (index === 1 && f.attack && f.attack.time < f.attack.spec.windup) {
          const glow = c.createRadialGradient(18*f.facing, -127, 4, 18*f.facing, -127, 67);
          glow.addColorStop(0, f.attack.kind === 'heavy' ? '#fa826996' : '#ffd9a471'); glow.addColorStop(1, '#ffc99c00');
          c.fillStyle = glow; c.fillRect(-88, -204, 176, 150);
        }
        drawFighter(c, f, time, index === 0 ? 0 : variant + 1);
        if (f.guard) {
          c.strokeStyle = '#a6d0e6aa'; c.lineWidth = 2;
          c.beginPath(); c.ellipse(0, -104, 55, 57, 0, f.facing === 1 ? -.9 : 2.2, f.facing === 1 ? .9 : 4.1); c.stroke();
        }
        c.restore();
      }
      this.slashes = this.slashes.filter(s => s.life > 0);
      for (const s of this.slashes) {
        s.life -= dt;
        c.save(); c.translate(toX(s.x), floor - (s.y + 125) * scale); c.scale(s.face * scale, scale);
        c.globalAlpha = bounded(s.life / .23) * .8;
        const trail = c.createLinearGradient(17, 0, 132, 10);
        trail.addColorStop(0, s.color + '00'); trail.addColorStop(.72, s.color); trail.addColorStop(1, '#ffe4c3');
        c.fillStyle = trail; c.beginPath();
        if (s.heavy) { c.moveTo(-2,-82); c.quadraticCurveTo(135,-61,117,65); c.quadraticCurveTo(103,-37,-2,-82); }
        else { c.moveTo(11,30); c.quadraticCurveTo(62,-13,134,-13); c.quadraticCurveTo(80,-1,11,30); }
        c.fill(); c.restore();
      }
      this.particles = this.particles.filter(p => p.life > 0);
      for (const p of this.particles) {
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 210 * dt;
        c.globalAlpha = bounded(p.life / p.max);
        c.strokeStyle = p.color; c.lineWidth = p.impact ? 1.7 : 3;
        c.beginPath(); c.moveTo(toX(p.x), floor + p.y * scale); c.lineTo(toX(p.x - p.vx * .025), floor + (p.y - p.vy * .025) * scale); c.stroke();
      }
      c.restore();
      if (!this.reduce.matches) {
        for (const [x, y, size, i] of this.embers) {
          c.globalAlpha = .17 + .37 * Math.sin(time * 1.9 + i) ** 2;
          c.fillStyle = i % 3 ? '#ef9870' : '#ffd3a0';
          c.beginPath(); c.ellipse(((x + time * (.009 + size*.001)) % 1) * w, ((y + 1000 - time * .031) % 1) * h, size*.77, size*.47, -.6, 0, Math.PI*2); c.fill();
        }
      }
      c.globalAlpha = 1;
    }
  }

  window.Nightfall.ArenaRenderer = ArenaRenderer;
})();
