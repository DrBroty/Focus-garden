// Zeichnet einen isometrischen Garten auf ein <canvas>. Keine Bilddateien:
// alle Pflanzen werden mit einfachen Formen gemalt.
import { PLANTS, growthProgress } from '../../shared/game.js';

export function createGardenView(canvas, onTileClick) {
  const ctx = canvas.getContext('2d');
  let size = 6;
  let plots = [];
  let hover = null;
  let tileW = 64;
  let origin = { x: 0, y: 0 };

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tileW = Math.min((rect.width * 0.92) / size, ((rect.height * 0.8) / size) * 2);
    origin = { x: rect.width / 2, y: (rect.height - (tileW / 2) * size) / 2 + tileW * 0.25 };
  }

  function toScreen(x, y) {
    return { x: origin.x + (x - y) * (tileW / 2), y: origin.y + (x + y) * (tileW / 4) };
  }

  function toTile(px, py) {
    const a = (px - origin.x) / (tileW / 2);
    const b = (py - origin.y) / (tileW / 4);
    const x = Math.floor((a + b) / 2 + 0.5);
    const y = Math.floor((b - a) / 2 + 0.5);
    return x >= 0 && y >= 0 && x < size && y < size ? { x, y } : null;
  }

  function diamond(cx, cy, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - tileW / 4);
    ctx.lineTo(cx + tileW / 2, cy);
    ctx.lineTo(cx, cy + tileW / 4);
    ctx.lineTo(cx - tileW / 2, cy);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }

  function drawTile(x, y, plot) {
    const p = toScreen(x, y);
    const depth = tileW * 0.12;
    // Seitenwände (Erde)
    ctx.fillStyle = '#7a5230';
    ctx.beginPath();
    ctx.moveTo(p.x - tileW / 2, p.y); ctx.lineTo(p.x, p.y + tileW / 4);
    ctx.lineTo(p.x, p.y + tileW / 4 + depth); ctx.lineTo(p.x - tileW / 2, p.y + depth); ctx.fill();
    ctx.fillStyle = '#5e3e22';
    ctx.beginPath();
    ctx.moveTo(p.x + tileW / 2, p.y); ctx.lineTo(p.x, p.y + tileW / 4);
    ctx.lineTo(p.x, p.y + tileW / 4 + depth); ctx.lineTo(p.x + tileW / 2, p.y + depth); ctx.fill();
    const isHover = hover && hover.x === x && hover.y === y;
    const top = plot ? '#8a6a3d' : (x + y) % 2 ? '#7cc45a' : '#74bb53';
    diamond(p.x, p.y, top, isHover ? '#ffffff' : null);
    if (plot) drawPlant(p.x, p.y, plot);
  }

  function drawPlant(cx, cy, plot) {
    const def = PLANTS[plot.plantId];
    if (!def) return;
    const prog = growthProgress(plot);
    const s = tileW / 46;
    if (prog < 1) {
      // Keimling: wächst mit dem Fortschritt
      const h = (8 + 18 * prog) * s;
      ctx.strokeStyle = '#3f8f2a'; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - h); ctx.stroke();
      ctx.fillStyle = '#6fbf4a';
      leaf(cx - 5 * s, cy - h * 0.7, 6 * s, -0.6);
      leaf(cx + 5 * s, cy - h * 0.5, 6 * s, 0.6);
      // Fortschrittsbalken
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(cx - 14 * s, cy + 6 * s, 28 * s, 4 * s);
      ctx.fillStyle = '#ffe066'; ctx.fillRect(cx - 14 * s, cy + 6 * s, 28 * s * prog, 4 * s);
      return;
    }
    const stemH = 26 * s;
    if (def.shape !== 'cactus') {
      ctx.strokeStyle = '#3f8f2a'; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - stemH); ctx.stroke();
      ctx.fillStyle = '#4fa83a';
      leaf(cx - 6 * s, cy - stemH * 0.4, 7 * s, -0.6);
    }
    const hx = cx, hy = cy - stemH;
    switch (def.shape) {
      case 'daisy': petals(hx, hy, 8, 9 * s, 4 * s, def.petal); circle(hx, hy, 4 * s, def.center); break;
      case 'clover': for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 - Math.PI / 2; circle(hx + Math.cos(a) * 5 * s, hy + Math.sin(a) * 5 * s, 5 * s, def.petal); } break;
      case 'cup': petals(hx, hy, 5, 7 * s, 6 * s, def.petal); circle(hx, hy, 3 * s, def.center); break;
      case 'tulip':
        ctx.fillStyle = def.petal; ctx.beginPath();
        ctx.moveTo(hx - 7 * s, hy - 10 * s); ctx.lineTo(hx - 3 * s, hy - 4 * s); ctx.lineTo(hx, hy - 11 * s);
        ctx.lineTo(hx + 3 * s, hy - 4 * s); ctx.lineTo(hx + 7 * s, hy - 10 * s); ctx.quadraticCurveTo(hx + 8 * s, hy + 4 * s, hx, hy + 3 * s);
        ctx.quadraticCurveTo(hx - 8 * s, hy + 4 * s, hx - 7 * s, hy - 10 * s); ctx.fill(); break;
      case 'spike': for (let i = 0; i < 6; i++) circle(hx, hy - i * 4 * s, (4 - i * 0.4) * s, i % 2 ? def.petal : def.center); break;
      case 'cactus':
        ctx.fillStyle = def.center; roundRect(cx - 6 * s, cy - 30 * s, 12 * s, 30 * s, 6 * s);
        roundRect(cx - 14 * s, cy - 20 * s, 6 * s, 12 * s, 3 * s); roundRect(cx + 8 * s, cy - 24 * s, 6 * s, 12 * s, 3 * s);
        petals(cx, cy - 31 * s, 6, 5 * s, 3 * s, def.petal); break;
      case 'star': glow(hx, hy, 16 * s, def.center); petals(hx, hy, 5, 10 * s, 4 * s, def.petal); circle(hx, hy, 3 * s, '#ffffff'); break;
      default: circle(hx, hy, 6 * s, def.petal);
    }
    if (def.rarity === 'legendary') sparkle(hx, hy - 4 * s, s);
  }

  function circle(x, y, r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function petals(x, y, n, dist, r, c) { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; circle(x + Math.cos(a) * dist * 0.6, y + Math.sin(a) * dist * 0.6, r, c); } }
  function leaf(x, y, r, rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath(); ctx.ellipse(0, 0, r, r / 2.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }
  function glow(x, y, r, c) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function sparkle(x, y, s) { const t = Date.now() / 400; ctx.fillStyle = 'rgba(255,255,255,.9)'; for (let i = 0; i < 3; i++) { const a = t + i * 2.1; circle(x + Math.cos(a) * 14 * s, y + Math.sin(a) * 8 * s, 1.6 * s, '#fff'); } }

  function render() {
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    const map = new Map(plots.map((p) => [`${p.x},${p.y}`, p]));
    // Von hinten nach vorne zeichnen, damit Pflanzen richtig überlappen.
    for (let sum = 0; sum <= (size - 1) * 2; sum++) {
      for (let x = 0; x < size; x++) {
        const y = sum - x;
        if (y < 0 || y >= size) continue;
        drawTile(x, y, map.get(`${x},${y}`));
      }
    }
    requestAnimationFrame(render);
  }

  function pos(e) { const r = canvas.getBoundingClientRect(); return toTile(e.clientX - r.left, e.clientY - r.top); }
  canvas.addEventListener('mousemove', (e) => { hover = pos(e); });
  canvas.addEventListener('mouseleave', () => { hover = null; });
  canvas.addEventListener('click', (e) => { const t = pos(e); if (t) onTileClick(t.x, t.y); });
  window.addEventListener('resize', resize);

  resize();
  requestAnimationFrame(render);

  return {
    set(newSize, newPlots) { if (newSize !== size) { size = newSize; resize(); } plots = newPlots; },
    plotAt(x, y) { return plots.find((p) => p.x === x && p.y === y); },
    _toTile: toTile, _toScreen: toScreen,
  };
}
