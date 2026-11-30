/* ============================================================
 * 渲染层：Canvas 程序化绘制木纹棋盘 / 书法字棋子 / 高亮 / 动画
 * 全部程序化生成，零图片资源；棋盘预渲染到离屏 canvas
 * ============================================================ */
'use strict';

(function () {
  const CHAR = { 1: '帅', 2: '仕', 3: '相', 4: '马', 5: '车', 6: '炮', 7: '兵' };
  CHAR[-1] = '将'; CHAR[-2] = '士'; CHAR[-3] = '象';
  CHAR[-4] = '马'; CHAR[-5] = '车'; CHAR[-6] = '炮'; CHAR[-7] = '卒';

  const KAI = '"Kaiti SC","STKaiti","BiauKai","KaiTi",serif';

  let canvas, ctx;
  let boardCanvas = null;   /* 离屏棋盘 */
  const sprites = {};       /* pieceCode -> sprite canvas */
  let g = null;             /* {W,H,dpr,cell,ox,oy} */

  /* 种子随机数（木纹需要可复现） */
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function init(cv) {
    canvas = cv;
    ctx = cv.getContext('2d');
    resize();
  }

  function resize() {
    const wrap = canvas.parentElement;
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    const cell = Math.min(W / 9.3, H / 10.4);
    const ox = (W - 8 * cell) / 2;
    const oy = (H - 9 * cell) / 2;
    g = { W, H, dpr, cell, ox, oy };
    buildBoard(W, H, dpr, cell, ox, oy);
    buildSprites(cell, dpr);
  }

  /* ---------- 离屏棋盘 ---------- */
  function buildBoard(W, H, dpr, cell, ox, oy) {
    boardCanvas = document.createElement('canvas');
    boardCanvas.width = Math.round(W * dpr);
    boardCanvas.height = Math.round(H * dpr);
    const c = boardCanvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    /* 外层木框 */
    const frame = cell * 0.72;
    const wood = c.createLinearGradient(0, 0, W, H);
    wood.addColorStop(0, '#b98d52');
    wood.addColorStop(0.5, '#a97b42');
    wood.addColorStop(1, '#966c38');
    c.fillStyle = wood;
    c.fillRect(0, 0, W, H);
    grain(c, 0, 0, W, H, 24, 0.10, mulberry32(7));

    /* 棋盘面板（略浅的木色） */
    const px = frame, py = frame, pw = W - frame * 2, ph = H - frame * 2;
    const panel = c.createRadialGradient(W / 2, H / 2, cell, W / 2, H / 2, pw);
    panel.addColorStop(0, '#f2e2bd');
    panel.addColorStop(0.7, '#ead6a8');
    panel.addColorStop(1, '#ddc290');
    c.fillStyle = panel;
    c.fillRect(px, py, pw, ph);
    grain(c, px, py, pw, ph, 46, 0.06, mulberry32(42));

    /* 面板内阴影 */
    c.strokeStyle = 'rgba(90,55,20,0.25)';
    c.lineWidth = 2;
    c.strokeRect(px + 1, py + 1, pw - 2, ph - 2);

    const x = (col) => ox + col * cell;
    const y = (row) => oy + row * cell;
    const lineColor = 'rgba(70,45,20,0.85)';
    c.strokeStyle = lineColor;
    c.lineWidth = Math.max(1, cell * 0.028);
    c.lineCap = 'round';

    /* 横线 10 条 */
    for (let r = 0; r <= 9; r++) {
      c.beginPath(); c.moveTo(x(0), y(r)); c.lineTo(x(8), y(r)); c.stroke();
    }
    /* 竖线：两侧贯通，中间楚河汉界断开 */
    for (let col = 0; col <= 8; col++) {
      if (col === 0 || col === 8) {
        c.beginPath(); c.moveTo(x(col), y(0)); c.lineTo(x(col), y(9)); c.stroke();
      } else {
        c.beginPath(); c.moveTo(x(col), y(0)); c.lineTo(x(col), y(4)); c.stroke();
        c.beginPath(); c.moveTo(x(col), y(5)); c.lineTo(x(col), y(9)); c.stroke();
      }
    }
    /* 九宫斜线 */
    c.lineWidth = Math.max(1, cell * 0.022);
    c.beginPath();
    c.moveTo(x(3), y(0)); c.lineTo(x(5), y(2));
    c.moveTo(x(5), y(0)); c.lineTo(x(3), y(2));
    c.moveTo(x(3), y(7)); c.lineTo(x(5), y(9));
    c.moveTo(x(5), y(7)); c.lineTo(x(3), y(9));
    c.stroke();
    /* 外围加粗边线 */
    c.lineWidth = Math.max(2, cell * 0.05);
    c.strokeRect(x(0) - cell * 0.09, y(0) - cell * 0.09, 8 * cell + cell * 0.18, 9 * cell + cell * 0.18);

    /* 炮位与兵位标记 */
    const mark = (row, col) => {
      const d = cell * 0.14, l = cell * 0.19, cx = x(col), cy = y(row);
      c.lineWidth = Math.max(1, cell * 0.024);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        if (col === 0 && sx < 0) continue;
        if (col === 8 && sx > 0) continue;
        c.beginPath();
        c.moveTo(cx + sx * d, cy + sy * (d + l)); c.lineTo(cx + sx * d, cy + sy * d);
        c.lineTo(cx + sx * (d + l), cy + sy * d);
        c.stroke();
      }
    };
    for (const col of [1, 7]) { mark(2, col); mark(7, col); }
    for (const col of [0, 2, 4, 6, 8]) { mark(3, col); mark(6, col); }

    /* 楚河汉界 */
    c.fillStyle = 'rgba(90,58,25,0.62)';
    c.font = `${cell * 0.62}px ${KAI}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const ry = (y(4) + y(5)) / 2;
    c.fillText('楚  河', x(2), ry);
    c.fillText('汉  界', x(6), ry);
  }

  /* 木纹：半透明蜿蜒曲线 */
  function grain(c, px, py, pw, ph, count, alpha, rand) {
    c.save();
    c.beginPath();
    c.rect(px, py, pw, ph);
    c.clip();
    for (let i = 0; i < count; i++) {
      const y0 = py + rand() * ph;
      const amp = 2 + rand() * 8;
      const w = 1 + rand() * 2.2;
      c.beginPath();
      c.moveTo(px, y0);
      for (let x = px; x <= px + pw; x += 24) {
        c.lineTo(x, y0 + Math.sin(x / (60 + rand() * 90) + i) * amp);
      }
      c.strokeStyle = `rgba(110,72,35,${alpha * (0.4 + rand() * 0.6)})`;
      c.lineWidth = w;
      c.stroke();
    }
    c.restore();
  }

  /* ---------- 棋子 sprite ---------- */
  function buildSprites(cell, dpr) {
    const R = cell * 0.44;
    const S = Math.ceil(R * 2.3);
    for (const code of [1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7]) {
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(S * dpr); cv.height = Math.ceil(S * dpr);
      const c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cx = S / 2, cy = S / 2;

      const grad = c.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.15, cx, cy, R);
      grad.addColorStop(0, '#fdf3d7');
      grad.addColorStop(0.55, '#efd9a4');
      grad.addColorStop(0.92, '#dfc084');
      grad.addColorStop(1, '#c9a765');
      c.fillStyle = grad;
      c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();

      c.strokeStyle = code > 0 ? '#a44a3a' : '#4c4438';
      c.lineWidth = R * 0.09;
      c.beginPath(); c.arc(cx, cy, R * 0.92, 0, Math.PI * 2); c.stroke();
      c.lineWidth = R * 0.045;
      c.beginPath(); c.arc(cx, cy, R * 0.78, 0, Math.PI * 2); c.stroke();

      c.fillStyle = code > 0 ? '#b03a2e' : '#33301f';
      c.font = `${R * 1.08}px ${KAI}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(CHAR[code], cx, cy + R * 0.06);

      sprites[code] = { cv, S };
    }
  }

  /* ---------- 坐标换算 ---------- */
  function sqCenter(sq) {
    return { x: g.ox + (sq % 9) * g.cell, y: g.oy + ((sq / 9) | 0) * g.cell };
  }

  function posToSq(px, py) {
    const col = Math.round((px - g.ox) / g.cell);
    const row = Math.round((py - g.oy) / g.cell);
    if (row < 0 || row > 9 || col < 0 || col > 8) return -1;
    const dx = px - (g.ox + col * g.cell), dy = py - (g.oy + row * g.cell);
    if (dx * dx + dy * dy > (g.cell * 0.48) ** 2) return -1;
    return row * 9 + col;
  }

  /* ---------- 主渲染 ---------- */
  /*
   * render(state, view)
   *   view: { sel, targets:[sq], lastMove: move|null, checkSq: sq|-1,
   *           anim: {move, t (0..1)} | null, now: timestamp }
   */
  function render(state, view) {
    if (!g) return;
    const { dpr, cell } = g;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.W, g.H);
    ctx.drawImage(boardCanvas, 0, 0, g.W, g.H);

    const b = state.board;
    const anim = view.anim;
    const animFrom = anim ? anim.move >> 7 : -1;
    const animTo = anim ? anim.move & 127 : -1;

    /* 上一步标记（角框） */
    if (view.lastMove != null) {
      corner((view.lastMove >> 7));
      corner(view.lastMove & 127);
    }

    /* 被将军光晕 */
    if (view.checkSq >= 0) {
      const { x, y } = sqCenter(view.checkSq);
      const a = 0.45 + 0.35 * Math.sin((view.now || 0) / 220);
      ctx.strokeStyle = `rgba(214,58,40,${a.toFixed(3)})`;
      ctx.lineWidth = cell * 0.09;
      ctx.beginPath();
      ctx.arc(x, y, cell * 0.52, 0, Math.PI * 2);
      ctx.stroke();
    }

    /* 棋子（动画中的子最后叠加） */
    for (let sq = 0; sq < 90; sq++) {
      const p = b[sq];
      if (p === 0 || sq === animTo) continue;
      if (anim && sq === animFrom) continue;
      drawPiece(p, sq, 1);
    }

    if (anim) {
      const from = sqCenter(animFrom), to = sqCenter(animTo);
      const t = anim.t, e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const scale = 1 + 0.09 * Math.sin(Math.PI * t);
      ctx.save();
      ctx.translate(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
      ctx.scale(scale, scale);
      const spr = sprites[anim.piece];
      ctx.shadowColor = 'rgba(50,25,5,0.5)';
      ctx.shadowBlur = cell * 0.12;
      ctx.shadowOffsetY = cell * 0.07;
      ctx.drawImage(spr.cv, -spr.S / 2, -spr.S / 2, spr.S, spr.S);
      ctx.restore();
    }

    /* 选中与落点提示 */
    if (view.sel >= 0) {
      const { x, y } = sqCenter(view.sel);
      ctx.strokeStyle = '#d9a428';
      ctx.lineWidth = cell * 0.06;
      ctx.beginPath(); ctx.arc(x, y, cell * 0.5, 0, Math.PI * 2); ctx.stroke();
    }
    if (view.targets) {
      for (const to of view.targets) {
        const { x, y } = sqCenter(to);
        if (b[to] !== 0) {
          ctx.strokeStyle = 'rgba(200,62,40,0.9)';
          ctx.lineWidth = cell * 0.06;
          ctx.beginPath(); ctx.arc(x, y, cell * 0.45, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(96,142,70,0.85)';
          ctx.beginPath(); ctx.arc(x, y, cell * 0.1, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    function corner(sq) {
      const { x, y } = sqCenter(sq);
      const d = cell * 0.34, l = cell * 0.16;
      ctx.strokeStyle = 'rgba(160,110,45,0.9)';
      ctx.lineWidth = Math.max(1.5, cell * 0.045);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + sx * d, y + sy * (d - l));
        ctx.lineTo(x + sx * d, y + sy * d);
        ctx.lineTo(x + sx * (d - l), y + sy * d);
        ctx.stroke();
      }
    }

    function drawPiece(p, sq, scale) {
      const { x, y } = sqCenter(sq);
      const spr = sprites[p];
      ctx.shadowColor = 'rgba(50,25,5,0.4)';
      ctx.shadowBlur = cell * 0.08;
      ctx.shadowOffsetY = cell * 0.045;
      ctx.drawImage(spr.cv, x - spr.S / 2, y - spr.S / 2, spr.S, spr.S);
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }
  }

  const api = { init, resize, render, sqCenter, posToSq };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Render = api;
})();
