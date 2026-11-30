/* ============================================================
 * 中国象棋规则引擎
 * 棋盘：一维 Int8Array(90)，sq = row*9 + col
 *   row 0 = 黑方底线（棋盘顶部），row 9 = 红方底线（底部）
 * 棋子编码（正红负黑）：
 *   ±1 帅/将  ±2 仕/士  ±3 相/象  ±4 马  ±5 车  ±6 炮  ±7 兵/卒，0 为空
 * 着法编码：move = (from << 7) | to（sq < 128）
 * 浏览器（经典脚本挂 window.Rules）与 Node（module.exports）双端复用
 * ============================================================ */
'use strict';

(function () {

const RED = 1, BLACK = -1;
const KING = 1, ADVISOR = 2, ELEPHANT = 3, HORSE = 4, CHARIOT = 5, CANNON = 6, PAWN = 7;

/* 方向表 */
const DIR_DR = [-1, 1, 0, 0], DIR_DC = [0, 0, -1, 1];
const DIAG_DR = [-1, 1, 1, -1], DIAG_DC = [-1, -1, 1, 1];
const HORSE_DR = [-2, -2, 2, 2, -1, -1, 1, 1];
const HORSE_DC = [-1, 1, -1, 1, -2, 2, -2, 2];

function initialBoard() {
  const b = new Int8Array(90);
  const back = [CHARIOT, HORSE, ELEPHANT, ADVISOR, KING, ADVISOR, ELEPHANT, HORSE, CHARIOT];
  for (let c = 0; c < 9; c++) { b[c] = -back[c]; b[81 + c] = back[c]; }
  b[2 * 9 + 1] = -CANNON; b[2 * 9 + 7] = -CANNON;
  b[7 * 9 + 1] = CANNON; b[7 * 9 + 7] = CANNON;
  for (let c = 0; c < 9; c += 2) { b[3 * 9 + c] = -PAWN; b[6 * 9 + c] = PAWN; }
  return b;
}

function newState() {
  return { board: initialBoard(), side: RED, redKing: 85, blackKing: 4 };
}

/* 伪合法着法生成（写入 out 缓冲，返回条数；capsOnly=true 时仅生成吃子着法） */
function genMoves(state, capsOnly, out) {
  const b = state.board, side = state.side;
  let n = 0;

  function tryAdd(from, to) {
    const q = b[to];
    if (q === 0) { if (!capsOnly) out[n++] = (from << 7) | to; }
    else if ((q > 0) !== (side > 0)) out[n++] = (from << 7) | to;
  }

  for (let from = 0; from < 90; from++) {
    const p = b[from];
    if (p === 0 || (p > 0) !== (side > 0)) continue;
    const r = (from / 9) | 0, c = from - r * 9;

    switch (p > 0 ? p : -p) {
      case KING: { /* 帅/将：九宫内一步直线 */
        if (r > (side > 0 ? 7 : 0)) tryAdd(from, from - 9);
        if (r < (side > 0 ? 9 : 2)) tryAdd(from, from + 9);
        if (c > 3) tryAdd(from, from - 1);
        if (c < 5) tryAdd(from, from + 1);
        break;
      }
      case ADVISOR: { /* 仕/士：九宫内斜走一步 */
        for (let i = 0; i < 4; i++) {
          const nr = r + DIAG_DR[i], nc = c + DIAG_DC[i];
          if (nc < 3 || nc > 5) continue;
          if (side > 0 ? (nr < 7 || nr > 9) : (nr < 0 || nr > 2)) continue;
          tryAdd(from, nr * 9 + nc);
        }
        break;
      }
      case ELEPHANT: { /* 相/象：田字，塞象眼，不得过河 */
        for (let i = 0; i < 4; i++) {
          const nr = r + 2 * DIAG_DR[i], nc = c + 2 * DIAG_DC[i];
          if (nr < 0 || nr > 9 || nc < 0 || nc > 8) continue;
          if (side > 0 ? nr < 5 : nr > 4) continue;
          if (b[(r + DIAG_DR[i]) * 9 + (c + DIAG_DC[i])] !== 0) continue;
          tryAdd(from, nr * 9 + nc);
        }
        break;
      }
      case HORSE: { /* 马：日字，蹩马腿 */
        for (let i = 0; i < 8; i++) {
          const dr = HORSE_DR[i], dc = HORSE_DC[i];
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr > 9 || nc < 0 || nc > 8) continue;
          const legR = (dr === 2 || dr === -2) ? r + dr / 2 : r;
          const legC = (dr === 2 || dr === -2) ? c : c + dc / 2;
          if (b[legR * 9 + legC] !== 0) continue;
          tryAdd(from, nr * 9 + nc);
        }
        break;
      }
      case CHARIOT: { /* 车：直线滑动 */
        for (let i = 0; i < 4; i++) {
          const dr = DIR_DR[i], dc = DIR_DC[i];
          let nr = r + dr, nc = c + dc;
          while (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8) {
            const to = nr * 9 + nc, q = b[to];
            if (q === 0) { if (!capsOnly) out[n++] = (from << 7) | to; }
            else { if ((q > 0) !== (side > 0)) out[n++] = (from << 7) | to; break; }
            nr += dr; nc += dc;
          }
        }
        break;
      }
      case CANNON: { /* 炮：平移不吃子，吃子须恰好隔一个炮架 */
        for (let i = 0; i < 4; i++) {
          const dr = DIR_DR[i], dc = DIR_DC[i];
          let nr = r + dr, nc = c + dc;
          while (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8 && b[nr * 9 + nc] === 0) {
            if (!capsOnly) out[n++] = (from << 7) | (nr * 9 + nc);
            nr += dr; nc += dc;
          }
          nr += dr; nc += dc; /* 跳过炮架 */
          while (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8) {
            const q = b[nr * 9 + nc];
            if (q !== 0) {
              if ((q > 0) !== (side > 0)) out[n++] = (from << 7) | (nr * 9 + nc);
              break;
            }
            nr += dr; nc += dc;
          }
        }
        break;
      }
      case PAWN: { /* 兵/卒：过河前只进，过河后可横走，永不后退 */
        const nr = r + (side > 0 ? -1 : 1);
        if (nr >= 0 && nr <= 9) tryAdd(from, nr * 9 + c);
        if (side > 0 ? r <= 4 : r >= 5) {
          if (c > 0) tryAdd(from, from - 1);
          if (c < 8) tryAdd(from, from + 1);
        }
        break;
      }
    }
  }
  return n;
}

/* 走子 / 回退（undo = 被吃棋子编码） */
function makeMove(state, move) {
  const b = state.board;
  const from = move >> 7, to = move & 127;
  const piece = b[from], captured = b[to];
  b[to] = piece; b[from] = 0;
  if (piece === KING) state.redKing = to;
  else if (piece === -KING) state.blackKing = to;
  state.side = -state.side;
  return captured;
}

function unmakeMove(state, move, captured) {
  const b = state.board;
  const from = move >> 7, to = move & 127;
  const piece = b[to];
  b[from] = piece; b[to] = captured;
  if (piece === KING) state.redKing = from;
  else if (piece === -KING) state.blackKing = from;
  state.side = -state.side;
}

/* side 方的帅/将是否被攻击（将帅对脸并入：同列无遮挡的敌将也判攻击） */
function isInCheck(state, side) {
  const b = state.board;
  const king = side > 0 ? state.redKing : state.blackKing;
  const kr = (king / 9) | 0, kc = king - kr * 9;

  /* 车 / 对脸敌将（首子）、炮（隔一架） */
  for (let i = 0; i < 4; i++) {
    const dr = DIR_DR[i], dc = DIR_DC[i];
    let r = kr + dr, c = kc + dc, first = 0;
    while (r >= 0 && r <= 9 && c >= 0 && c <= 8) {
      const p = b[r * 9 + c];
      if (p !== 0) {
        if (first === 0) {
          first = p;
          if ((p > 0) !== (side > 0)) {
            const t = p > 0 ? p : -p;
            if (t === CHARIOT || t === KING) return true;
          }
        } else {
          /* 第二个子是敌炮 → 首子（任意色）成炮架，构成将军 */
          if ((p > 0) !== (side > 0)) {
            const t = p > 0 ? p : -p;
            if (t === CANNON) return true;
          }
          break;
        }
      }
      r += dr; c += dc;
    }
  }

  /* 马：马腿以马的位置为基准 */
  const enemyHorse = side > 0 ? -HORSE : HORSE;
  for (let i = 0; i < 8; i++) {
    const dr = HORSE_DR[i], dc = HORSE_DC[i];
    const hr = kr + dr, hc = kc + dc;
    if (hr < 0 || hr > 9 || hc < 0 || hc > 8) continue;
    if (b[hr * 9 + hc] !== enemyHorse) continue;
    const legR = (dr === 2 || dr === -2) ? kr + dr / 2 : hr;
    const legC = (dr === 2 || dr === -2) ? hc : kc + dc / 2;
    if (b[legR * 9 + legC] === 0) return true;
  }

  /* 兵：正面一格 + 已过河敌兵的左右两侧 */
  const enemyPawn = side > 0 ? -PAWN : PAWN;
  const fr = kr + (side > 0 ? -1 : 1);
  if (b[fr * 9 + kc] === enemyPawn) return true;
  if (kc > 0 && b[kr * 9 + kc - 1] === enemyPawn) return true;
  if (kc < 8 && b[kr * 9 + kc + 1] === enemyPawn) return true;

  return false;
}

function isLegal(state, move) {
  const side = state.side;
  const cap = makeMove(state, move);
  const bad = isInCheck(state, side);
  unmakeMove(state, move, cap);
  return !bad;
}

function legalMoves(state) {
  const buf = new Int32Array(128);
  const n = genMoves(state, false, buf);
  const out = [];
  for (let i = 0; i < n; i++) if (isLegal(state, buf[i])) out.push(buf[i]);
  return out;
}

/* 局面键：用于重复局面 / 长将判定 */
function posKey(state) {
  const b = state.board;
  let s = state.side > 0 ? 'r' : 'b';
  for (let i = 0; i < 90; i++) s += String.fromCharCode(b[i] + 66);
  return s;
}

/*
 * 胜负判定。history 为对局历史记录数组（每项 {key, check, capture}）：
 *   key     — 走子后的 posKey
 *   check   — 该步走子是否给对方造成将军
 *   capture — 该步是否吃子
 * 返回 null 或 {type, winner}：
 *   checkmate 绝杀 / stalemate 困毙（中国象棋困毙判负）/ perpetual 长将判负 / draw 和棋
 */
function gameResult(state, history) {
  const side = state.side;
  const moves = legalMoves(state);
  if (moves.length === 0) {
    return isInCheck(state, side)
      ? { type: 'checkmate', winner: -side }
      : { type: 'stalemate', winner: -side };
  }

  /* 长将判负：最近 12 个半回合构成 4 步循环，且一方每步都是将军 */
  if (history.length >= 12) {
    const w = history.slice(history.length - 12);
    let cycle = true;
    for (let i = 0; i < 4; i++) {
      if (w[i].key !== w[i + 4].key || w[i].key !== w[i + 8].key) { cycle = false; break; }
    }
    if (cycle) {
      const base = history.length - 12;
      let redAll = true, blackAll = true;
      for (let p = 0; p < 12; p++) {
        if (((base + p) & 1) === 0) { if (!w[p].check) redAll = false; }
        else if (!w[p].check) blackAll = false;
      }
      if (redAll && blackAll) return { type: 'draw' };
      if (redAll) return { type: 'perpetual', winner: BLACK };
      if (blackAll) return { type: 'perpetual', winner: RED };
    }
  }

  /* 60 回合（120 半回合）无吃子判和 */
  if (history.length >= 120) {
    let quiet = true;
    for (let i = history.length - 120; i < history.length; i++) {
      if (history[i].capture) { quiet = false; break; }
    }
    if (quiet) return { type: 'draw' };
  }
  return null;
}

/* 局面序列化（存档 / 调试）：10 行 FEN 风格，K帅 A仕 B相 N马 R车 C炮 P兵，小写为黑 */
const LETTERS = { 1: 'K', 2: 'A', 3: 'B', 4: 'N', 5: 'R', 6: 'C', 7: 'P' };
const LETTER_TO_PIECE = { K: KING, A: ADVISOR, B: ELEPHANT, N: HORSE, R: CHARIOT, C: CANNON, P: PAWN };

function encodeBoard(board) {
  const rows = [];
  for (let r = 0; r < 10; r++) {
    let s = '', empty = 0;
    for (let c = 0; c < 9; c++) {
      const p = board[r * 9 + c];
      if (p === 0) { empty++; continue; }
      if (empty) { s += empty; empty = 0; }
      const t = p > 0 ? p : -p;
      s += p > 0 ? LETTERS[t] : LETTERS[t].toLowerCase();
    }
    if (empty) s += empty;
    rows.push(s);
  }
  return rows.join('/');
}

function decodeBoard(fen) {
  const b = new Int8Array(90);
  const rows = fen.trim().split('/');
  let redKing = -1, blackKing = -1;
  for (let r = 0; r < 10; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '9') { c += +ch; continue; }
      const piece = LETTER_TO_PIECE[ch.toUpperCase()];
      if (!piece) continue;
      b[r * 9 + c] = ch === ch.toUpperCase() ? piece : -piece;
      if (piece === KING) { if (ch === 'K') redKing = r * 9 + c; else blackKing = r * 9 + c; }
      c++;
    }
  }
  return { board: b, redKing, blackKing };
}

/* 从 FEN 局面构建 state（调试钩子用） */
function stateFromFen(fen, side) {
  const { board, redKing, blackKing } = decodeBoard(fen);
  return { board, side: side === BLACK ? BLACK : RED, redKing, blackKing };
}

const api = {
  RED, BLACK, KING, ADVISOR, ELEPHANT, HORSE, CHARIOT, CANNON, PAWN,
  initialBoard, newState, genMoves, makeMove, unmakeMove,
  isInCheck, isLegal, legalMoves, gameResult, posKey,
  encodeBoard, decodeBoard, stateFromFen,
};

if (typeof module !== 'undefined') module.exports = api;
if (typeof window !== 'undefined') window.Rules = api;

})();
