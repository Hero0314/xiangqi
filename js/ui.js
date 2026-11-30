/* ============================================================
 * 交互层：触控状态机 / 悔棋 / 新局 / 难度 / 结算 / 续局存档
 * 玩家执红先行，AI 执黑
 * ============================================================ */
'use strict';

(function () {
  const R = typeof window !== 'undefined' ? window.Rules : require('./rules');
  const AI = typeof window !== 'undefined' ? window.AI : require('./ai');
  const Render = typeof window !== 'undefined' ? window.Render : null;

  const SAVE_KEY = 'xiangqi-h5-save-v1';
  const ANIM_MS = 220;

  const UI = {
    state: null,          /* 规则引擎状态 */
    history: [],          /* {key, check, capture} */
    moveStack: [],        /* {move, captured} */
    sel: -1,              /* 当前选中格 */
    targets: [],          /* 合法落点 */
    lastMove: null,
    over: null,           /* gameResult 结果 */
    anim: null,           /* {move, piece, t0} */
    thinking: false,
    difficulty: 'normal',
    rafPending: false,
  };

  let els = {};

  /* ---------- 工具 ---------- */
  function toast(msg, ms = 1300) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => els.toast.classList.add('hidden'), ms);
  }

  function statusText() {
    if (UI.over) return '对局结束';
    if (UI.thinking) return 'AI 思考中…';
    const inCheck = R.isInCheck(UI.state, UI.state.side);
    return UI.state.side === R.RED
      ? (inCheck ? '红方行棋 · 你被将军了！' : '红方行棋 · 请走子')
      : '黑方行棋';
  }
  function refreshStatus() { els.status.textContent = statusText(); }

  /* ---------- 渲染调度 ---------- */
  function draw(now) {
    let animView = null;
    if (UI.anim) {
      const t = Math.min(1, (now - UI.anim.t0) / ANIM_MS);
      animView = { move: UI.anim.move, piece: UI.anim.piece, t };
      if (t >= 1) { const done = UI.anim; UI.anim = null; onAnimEnd(done); }
    }
    let checkSq = -1;
    if (!UI.over && R.isInCheck(UI.state, UI.state.side)) {
      checkSq = UI.state.side > 0 ? UI.state.redKing : UI.state.blackKing;
    }
    Render.render(UI.state, {
      sel: UI.sel,
      targets: UI.targets,
      lastMove: UI.lastMove,
      checkSq,
      anim: animView,
      now,
    });
    if (UI.anim || checkSq >= 0) scheduleFrame();
  }

  function scheduleFrame() {
    if (UI.rafPending) return;
    UI.rafPending = true;
    requestAnimationFrame((ts) => { UI.rafPending = false; draw(ts); });
  }

  /* ---------- 对局推进 ---------- */
  function applyMove(move) {
    const piece = UI.state.board[move >> 7];
    const captured = R.makeMove(UI.state, move);
    UI.moveStack.push({ move, captured });
    UI.history.push({
      key: R.posKey(UI.state),
      check: R.isInCheck(UI.state, UI.state.side),
      capture: captured !== 0,
    });
    UI.lastMove = move;
    UI.sel = -1;
    UI.targets = [];
    UI.anim = { move, piece, t0: performance.now() };
    scheduleFrame();
  }

  function onAnimEnd(/* anim */) {
    const res = R.gameResult(UI.state, UI.history);
    if (res) { finishGame(res); return; }
    if (R.isInCheck(UI.state, UI.state.side)) toast('将军！');
    refreshStatus();
    saveGame();
    if (UI.state.side !== R.RED && !UI.over) aiTurn();
  }

  function finishGame(res) {
    UI.over = res;
    UI.thinking = false;
    refreshStatus();
    els.overlay.classList.remove('hidden');
    const win = res.winner === R.RED;
    const winText = res.winner === R.RED ? '红方胜' : '黑方胜';
    const titles = {
      checkmate: `绝杀 · ${winText}`,
      stalemate: `困毙 · ${winText}`,
      perpetual: `长将判负 · ${winText}`,
      draw: '和棋',
    };
    const subs = {
      checkmate: win ? '恭喜！你将死了 AI 的老将。' : '你的老将被将死了，再战一局？',
      stalemate: win ? '对方无子可动，困毙判负。' : '你无子可动，困毙判负。',
      perpetual: win ? 'AI 长将违例，判你获胜。' : '你长将违例，判负。',
      draw: '双方握手言和。',
    };
    els.resultTitle.textContent = titles[res.type] || '对局结束';
    els.resultSub.textContent = subs[res.type] || '';
  }

  /* ---------- AI ---------- */
  function aiTurn() {
    UI.thinking = true;
    refreshStatus();
    els.undoBtn.disabled = true;
    /* 稍候片刻再计算：让走子动画播完，并给"思考中"状态留出可见时间 */
    setTimeout(() => {
      if (UI.over) { UI.thinking = false; return; }
      const t0 = performance.now();
      const r = AI.search(UI.state, { level: UI.difficulty });
      UI.thinking = false;
      els.undoBtn.disabled = false;
      if (!r.move || !R.isLegal(UI.state, r.move)) {
        /* 极端兜底：随便走一步合法着法 */
        const ms = R.legalMoves(UI.state);
        if (!ms.length) return;
        applyMove(ms[0]);
        return;
      }
      applyMove(r.move);
    }, 180);
  }

  /* ---------- 触控 ---------- */
  function onPointerDown(e) {
    if (UI.over || UI.thinking || UI.anim) return;
    const rect = canvas().getBoundingClientRect();
    const sq = Render.posToSq(e.clientX - rect.left, e.clientY - rect.top);
    if (sq < 0) { deselect(); return; }

    const b = UI.state.board;
    const mine = b[sq] !== 0 && (b[sq] > 0) === (UI.state.side === R.RED);

    if (UI.sel >= 0 && UI.targets.includes(sq)) {
      applyMove(((UI.sel) << 7) | sq);
      scheduleFrame();
      return;
    }
    if (mine) {
      if (UI.sel === sq) { deselect(); return; }
      UI.sel = sq;
      UI.targets = R.legalMoves(UI.state)
        .filter((m) => m >> 7 === sq)
        .map((m) => m & 127);
      scheduleFrame();
      return;
    }
    deselect();
  }

  function deselect() {
    if (UI.sel === -1 && !UI.targets.length) return;
    UI.sel = -1;
    UI.targets = [];
    scheduleFrame();
  }

  function canvas() { return els.board; }

  /* ---------- 控制 ---------- */
  function undo() {
    if (UI.thinking || UI.anim) return;
    if (!UI.moveStack.length) return;
    /* 偶数步 = AI 刚走完 → 撤 2 步（AI+玩家）；奇数步 = 玩家刚走完 → 撤 1 步 */
    const n = UI.moveStack.length % 2 === 0 ? 2 : 1;
    for (let i = 0; i < n && UI.moveStack.length; i++) {
      const { move, captured } = UI.moveStack.pop();
      R.unmakeMove(UI.state, move, captured);
      UI.history.pop();
    }
    UI.over = null;
    UI.lastMove = UI.moveStack.length ? UI.moveStack[UI.moveStack.length - 1].move : null;
    deselect();
    els.overlay.classList.add('hidden');
    refreshStatus();
    saveGame();
    scheduleFrame();
  }

  function newGame() {
    UI.state = R.newState();
    UI.history = [];
    UI.moveStack = [];
    UI.sel = -1; UI.targets = []; UI.lastMove = null;
    UI.over = null; UI.anim = null; UI.thinking = false;
    els.overlay.classList.add('hidden');
    refreshStatus();
    saveGame();
    scheduleFrame();
  }

  function setDifficulty(level) {
    UI.difficulty = level;
    for (const btn of els.diffBtns) {
      btn.classList.toggle('active', btn.dataset.level === level);
    }
    saveGame();
  }

  /* ---------- 存档（离线续局） ---------- */
  function saveGame() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        moves: UI.moveStack.map((m) => m.move),
        difficulty: UI.difficulty,
      }));
    } catch (e) { /* 隐私模式等场景忽略 */ }
  }

  function loadGame() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { /* ignore */ }
    newGame();
    if (!data || !Array.isArray(data.moves) || !data.moves.length) return false;
    if (data.difficulty && AI.DIFFICULTY[data.difficulty]) setDifficulty(data.difficulty);
    for (const move of data.moves) {
      if (!R.isLegal(UI.state, move)) break;
      const piece = UI.state.board[move >> 7];
      const captured = R.makeMove(UI.state, move);
      UI.moveStack.push({ move, captured });
      UI.history.push({
        key: R.posKey(UI.state),
        check: R.isInCheck(UI.state, UI.state.side),
        capture: captured !== 0,
      });
    }
    UI.lastMove = UI.moveStack.length ? UI.moveStack[UI.moveStack.length - 1].move : null;
    refreshStatus();
    scheduleFrame();
    /* 存档停在 AI 行棋（中途杀进程），续走 */
    if (UI.state.side !== R.RED && !UI.over) {
      const res = R.gameResult(UI.state, UI.history);
      if (res) finishGame(res); else aiTurn();
    }
    return UI.moveStack.length > 0;
  }

  /* ---------- 初始化 ---------- */
  function init(opts) {
    els = opts;
    UI.state = R.newState();
    Render.init(els.board);

    els.board.addEventListener('pointerdown', onPointerDown);
    els.undoBtn.addEventListener('click', undo);
    els.newBtn.addEventListener('click', newGame);
    els.againBtn.addEventListener('click', newGame);
    for (const btn of els.diffBtns) {
      btn.addEventListener('click', () => setDifficulty(btn.dataset.level));
    }

    window.addEventListener('resize', () => { Render.resize(); scheduleFrame(); });

    if (!loadGame()) refreshStatus();
    scheduleFrame();
  }

  /* 调试钩子：加载任意局面（Playwright 验证用） */
  function loadPos(fen, side) {
    UI.state = R.stateFromFen(fen, side === R.BLACK ? R.BLACK : R.RED);
    UI.history = [];
    UI.moveStack = [];
    UI.sel = -1; UI.targets = []; UI.lastMove = null;
    UI.over = null; UI.anim = null; UI.thinking = false;
    els.overlay.classList.add('hidden');
    refreshStatus();
    scheduleFrame();
  }

  const api = { init, undo, newGame, setDifficulty, loadPos, _ui: UI };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.UI = api;
})();
