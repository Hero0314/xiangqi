/* ============================================================
 * AI 引擎：负极大值 Alpha-Beta + 迭代加深 + 时间闸 + 静态搜索
 * 依赖 window.Rules / window.Eval（浏览器）或 require('../js/rules') 等（Node）
 * ============================================================ */
'use strict';

(function () {
  const R = typeof window !== 'undefined' ? window.Rules : require('./rules');
  const E = typeof window !== 'undefined' ? window.Eval : require('./eval');

  const MATE = 99990;         /* 绝杀分数基准（帅 100000 以下） */
  const now = typeof performance !== 'undefined'
    ? () => performance.now()
    : () => Date.now();

  /* 难度档位：搜索深度 / 静态搜索 / 根节点随机带宽（分） / 单步时间预算 */
  const DIFFICULTY = {
    easy:   { key: 'easy',   label: '入门', maxDepth: 2, qsearch: false, band: 150, timeMs: 500 },
    normal: { key: 'normal', label: '进阶', maxDepth: 3, qsearch: true,  band: 40,  timeMs: 900 },
    hard:   { key: 'hard',   label: '挑战', maxDepth: 4, qsearch: true,  band: 0,   timeMs: 1500 },
  };

  /* 着法按 MVV-LVA 排序：把排序分打包进高位后插入排序，最后还原 move */
  function sortMoves(state, buf, n) {
    const b = state.board;
    for (let i = 0; i < n; i++) {
      const m = buf[i];
      const victim = b[m & 127];
      let score = 0;
      if (victim !== 0) {
        const av = victim > 0 ? victim : -victim;
        const at = b[m >> 7]; const atv = at > 0 ? at : -at;
        score = E.ORDER_VALUE[av] * 10 - E.ORDER_VALUE[atv];
      }
      buf[i] = (score << 14) | m;
    }
    for (let i = 1; i < n; i++) {
      const k = buf[i]; let j = i - 1;
      while (j >= 0 && buf[j] < k) { buf[j + 1] = buf[j]; j--; }
      buf[j + 1] = k;
    }
    for (let i = 0; i < n; i++) buf[i] &= 16383;
  }

  function makeBufs() {
    const bufs = [];
    for (let i = 0; i < 100; i++) bufs.push(new Int32Array(128));
    return bufs;
  }

  /* Alpha-Beta 主搜索（负极大值），返回当前行棋方视角分数 */
  function ab(state, depth, alpha, beta, ply, ctx) {
    if ((++ctx.nodes & 2047) === 0 && now() > ctx.deadline) { ctx.aborted = true; return 0; }
    if (depth <= 0) {
      return ctx.useQ ? qsearch(state, alpha, beta, ply, ctx) : E.evaluate(state) * state.side;
    }
    const buf = ctx.bufs[ply];
    const n = R.genMoves(state, false, buf);
    sortMoves(state, buf, n);
    const side = state.side;
    let best = -Infinity, legal = 0;
    for (let i = 0; i < n; i++) {
      const move = buf[i];
      const cap = R.makeMove(state, move);
      if (R.isInCheck(state, side)) { R.unmakeMove(state, move, cap); continue; }
      legal++;
      const val = -ab(state, depth - 1, -beta, -alpha, ply + 1, ctx);
      R.unmakeMove(state, move, cap);
      if (ctx.aborted) return 0;
      if (val > best) best = val;
      if (val > alpha) { alpha = val; if (alpha >= beta) break; }
    }
    /* 无合法着法：被将死或困毙均判负，越早被杀分越差 */
    if (legal === 0) return -(MATE - ply);
    return best;
  }

  /* 静态搜索：深度耗尽后只展开吃子，消除水平线效应（防送子） */
  function qsearch(state, alpha, beta, ply, ctx) {
    if ((++ctx.nodes & 2047) === 0 && now() > ctx.deadline) { ctx.aborted = true; return 0; }
    const stand = E.evaluate(state) * state.side;
    if (stand >= beta || ply >= ctx.maxPly) return stand;
    if (stand > alpha) alpha = stand;
    const buf = ctx.bufs[ply];
    const n = R.genMoves(state, true, buf);
    sortMoves(state, buf, n);
    const side = state.side;
    for (let i = 0; i < n; i++) {
      const move = buf[i];
      const cap = R.makeMove(state, move);
      if (R.isInCheck(state, side)) { R.unmakeMove(state, move, cap); continue; }
      const val = -qsearch(state, -beta, -alpha, ply + 1, ctx);
      R.unmakeMove(state, move, cap);
      if (ctx.aborted) return 0;
      if (val > alpha) { alpha = val; if (alpha >= beta) break; }
    }
    return alpha;
  }

  /*
   * 对外入口：search(state, opts)
   *   opts: { maxDepth, timeMs, qsearch, band } 或 { level: 'easy'|'normal'|'hard' }
   * 返回 { move, score, depth, nodes, timeMs }
   */
  function search(state, opts) {
    let maxDepth, timeMs, useQ, band;
    if (opts && opts.level) {
      const d = DIFFICULTY[opts.level] || DIFFICULTY.normal;
      maxDepth = d.maxDepth; timeMs = d.timeMs; useQ = d.qsearch; band = d.band;
    } else {
      maxDepth = (opts && opts.maxDepth) || 4;
      timeMs = (opts && opts.timeMs) || 1000;
      useQ = !!(opts && opts.qsearch);
      band = (opts && opts.band) || 0;
    }

    const ctx = { nodes: 0, deadline: now() + timeMs, useQ, aborted: false, maxPly: 96, bufs: makeBufs() };
    const moves = R.legalMoves(state);
    if (moves.length === 0) return { move: 0, score: 0, depth: 0, nodes: 0, timeMs: 0 };
    sortMoves(state, moves, moves.length);

    let bestMove = moves[0], bestScore = -Infinity, completed = 0;
    let lastMoves = null, lastScores = null, lastExact = null;
    const t0 = now();

    for (let d = 1; d <= maxDepth; d++) {
      const scores = new Array(moves.length);
      const exact = new Array(moves.length);
      let curBest = -Infinity, curBestMove = moves[0];
      for (let i = 0; i < moves.length; i++) {
        /* 根节点 beta=+INF；alpha 跟踪本轮实时最优（放宽 band 以获取带内精确分）。
         * 必须用 curBest 而非上一深度的 bestScore：否则所有着法相对过时基准
         * fail-high，返回的上界与真实值无关，选择会退化成噪声。 */
        const rootAlpha = curBest === -Infinity ? -Infinity : curBest - band;
        const cap = R.makeMove(state, moves[i]);
        const val = -ab(state, d - 1, -Infinity, -rootAlpha, 1, ctx);
        R.unmakeMove(state, moves[i], cap);
        if (ctx.aborted) break;
        scores[i] = val;
        exact[i] = rootAlpha === -Infinity || val > rootAlpha;
        if (val > curBest) { curBest = val; curBestMove = moves[i]; }
      }
      if (ctx.aborted) break;
      bestScore = curBest; bestMove = curBestMove;
      completed = d; lastMoves = moves.slice(); lastScores = scores; lastExact = exact;
      if (bestScore > MATE - 200) break; /* 已见杀棋，不必更深 */
    }

    /* 随机性在根节点实现：精确分达到最优分 −band 以内的着法随机挑（不入被杀分区间） */
    let chosen = bestMove;
    if (band > 0 && lastScores) {
      const cands = [];
      for (let i = 0; i < lastMoves.length; i++) {
        const s = lastScores[i];
        if (s !== undefined && lastExact[i] && s >= bestScore - band && s > -MATE) cands.push(lastMoves[i]);
      }
      if (cands.length) chosen = cands[(Math.random() * cands.length) | 0];
    }

    return { move: chosen, score: bestScore, depth: completed, nodes: ctx.nodes, timeMs: now() - t0 };
  }

  const api = { MATE, DIFFICULTY, search };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.AI = api;
})();
