/* 规则引擎单元测试（Node 运行：node tests/rules.test.js） */
'use strict';
const R = require('../js/rules');

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.error('  ✗ ' + name); }
}
function eq(a, b, name) {
  const s = JSON.stringify(a) === JSON.stringify(b);
  ok(s, name + (s ? '' : ` （期望 ${JSON.stringify(b)}，实际 ${JSON.stringify(a)}）`));
}
function section(name) { console.log('\n[' + name + ']'); }

/* FEN 便捷构造：10 行自上而下（行 0 = 黑方底线） */
function fenState(fen, side) { return R.stateFromFen(fen, side); }

/* 收集某格棋子的伪合法着法目标 */
function targetsFrom(state, sq) {
  const buf = new Int32Array(128);
  const n = R.genMoves(state, false, buf);
  const out = [];
  for (let i = 0; i < n; i++) if (buf[i] >> 7 === sq) out.push(buf[i] & 127);
  return out.sort((a, b) => a - b);
}
function sq(row, col) { return row * 9 + col; }

/* ---------- 1. 开局 ---------- */
section('开局');
{
  const s = R.newState();
  eq(R.legalMoves(s).length, 44, '红方开局合法着法数 = 44');
}

/* ---------- 2. 蹩马腿 ---------- */
section('蹩马腿');
{
  // 马(9,1)，马腿(8,1)有红兵；黑将在(0,3)避开对脸
  const s = fenState('3k5/9/9/9/9/9/9/9/1P7/1N2K4', R.RED);
  eq(targetsFrom(s, sq(9, 1)), [sq(8, 3)], '马腿被塞后只能横跳(8,3)');
  const s2 = fenState('3k5/9/9/9/9/9/9/9/9/1N2K4', R.RED);
  eq(targetsFrom(s2, sq(9, 1)), [sq(7, 0), sq(7, 2), sq(8, 3)].sort((a, b) => a - b), '无马腿阻挡时可跳(7,0)(7,2)(8,3)');
}

/* ---------- 3. 塞象眼 ---------- */
section('塞象眼');
{
  // 相(9,2)，象眼(8,3)有红兵
  const s = fenState('3k5/9/9/9/9/9/9/9/3P5/2B1K4', R.RED);
  eq(targetsFrom(s, sq(9, 2)), [sq(7, 0)], '象眼被塞后只能飞(7,0)');
}

/* ---------- 4. 炮架吃子 ---------- */
section('炮架');
{
  // 炮(7,1)，红兵(4,1)为炮架，黑卒(0,1)为目标
  const s = fenState('1p1k5/9/9/9/1P7/9/9/1C6/9/4K4', R.RED);
  const t = targetsFrom(s, sq(7, 1));
  ok(t.includes(sq(0, 1)), '隔炮架吃黑卒(0,1)');
  ok(!t.includes(sq(4, 1)), '不能吃自己的炮架');
  ok(!t.includes(sq(3, 1)) && !t.includes(sq(2, 1)) && !t.includes(sq(1, 1)),
    '炮架后的空格不可直达');
  eq(t.length, 13, '该局面炮的着法总数 = 13');
}

/* ---------- 5. 过河兵横走 ---------- */
section('过河兵');
{
  const s = fenState('3k5/9/9/9/4P4/9/4P4/9/9/3K5', R.RED);
  eq(targetsFrom(s, sq(4, 4)), [sq(3, 4), sq(4, 3), sq(4, 5)].sort((a, b) => a - b),
    '过河兵可进可横');
  eq(targetsFrom(s, sq(6, 4)), [sq(5, 4)], '未过河兵只能前进');
}

/* ---------- 6. 将帅对脸 ---------- */
section('将帅对脸');
{
  const s = fenState('4k4/9/9/9/9/9/9/9/9/4K4', R.RED);
  ok(R.isInCheck(s, R.RED), '对脸判红方被将');
  const escapes = R.legalMoves(s).map(m => m & 127).sort((a, b) => a - b);
  eq(escapes, [sq(9, 3), sq(9, 5)].sort((a, b) => a - b), '对脸时帅只能横移脱脸');
}

/* ---------- 7. 马将军腿位（腿相对马算） ---------- */
section('马将军');
{
  // 红马(2,3)攻黑将(0,4)，马腿(1,3)
  const base = '4k4/9/3N5/9/9/9/9/9/9/3K5';
  ok(R.isInCheck(fenState(base, R.BLACK), R.BLACK), '马腿空 → 黑被将军');
  const blocked = '4k4/3P5/3N5/9/9/9/9/9/9/3K5';
  ok(!R.isInCheck(fenState(blocked, R.BLACK), R.BLACK), '马腿(1,3)有子 → 不构成将军');
}

/* ---------- 8. 绝杀 ---------- */
section('绝杀');
{
  // 黑将(0,4) 双仕(0,3)(0,5)；红马(1,2) 车双杀
  const s = fenState('R2aka1R1/2N6/4R4/9/9/9/9/9/9/3K5', R.BLACK);
  const res = R.gameResult(s, []);
  eq(res && res.type, 'checkmate', '绝杀');
  eq(res && res.winner, R.RED, '红方胜');
}

/* ---------- 9. 困毙 ---------- */
section('困毙');
{
  // 黑将(0,4)被双车控制全部出口但未被将军
  const s = fenState('4k4/3R1R4/9/9/9/9/9/9/9/3K5', R.BLACK);
  const res = R.gameResult(s, []);
  eq(res && res.type, 'stalemate', '困毙（无子可动且未被将）');
  eq(res && res.winner, R.RED, '困毙判负 → 红方胜');
}

/* ---------- 10. 炮将军（炮架判定） ---------- */
section('炮将军');
{
  const withScreen = '4k4/9/4p4/9/4C4/9/9/9/9/K9';
  ok(R.isInCheck(fenState(withScreen, R.BLACK), R.BLACK), '隔炮架 → 将军');
  const noScreen = '4k4/9/9/9/4C4/9/9/9/9/K9';
  ok(!R.isInCheck(fenState(noScreen, R.BLACK), R.BLACK), '无炮架 → 不构成将军');
  const rowScreen = '1C1pk4/9/9/9/9/9/9/9/9/K9';
  ok(R.isInCheck(fenState(rowScreen, R.BLACK), R.BLACK), '横线隔炮架 → 将军');
}

/* ---------- 11. 长将判负 ---------- */
section('长将');
{
  const s = R.newState();
  const key = () => 'k';
  const hist = [];
  for (let i = 0; i < 12; i++) {
    hist.push({ key: 'cycle' + (i % 4), check: ((base) => (base + i) % 2 === 0)(0), capture: false });
  }
  // base=0：偶数位为红方行棋，红方每步将军 → 红长将判负
  const res = R.gameResult(s, hist);
  eq(res && res.type, 'perpetual', '长将判负');
  eq(res && res.winner, R.BLACK, '红方长将 → 黑方胜');

  // 双方都长将 → 和棋
  const hist2 = hist.map(h => ({ ...h, check: true }));
  eq(R.gameResult(s, hist2) && R.gameResult(s, hist2).type, 'draw', '双方长将判和');
}

/* ---------- 12. FEN 编解码往返 ---------- */
section('FEN');
{
  const s = R.newState();
  const fen = R.encodeBoard(s.board);
  const back = R.decodeBoard(fen);
  let same = back.redKing === s.redKing && back.blackKing === s.blackKing;
  for (let i = 0; i < 90; i++) if (back.board[i] !== s.board[i]) same = false;
  ok(same, '开局 FEN 往返一致：' + fen);
}

/* ---------- 13. make/unmake 往返 ---------- */
section('走子回退');
{
  const s = R.newState();
  const orig = Array.from(s.board);
  const stack = [];
  for (let i = 0; i < 40; i++) {
    const ms = R.legalMoves(s);
    if (!ms.length) break;
    const m = ms[(Math.random() * ms.length) | 0];
    stack.push([m, R.makeMove(s, m)]);
  }
  while (stack.length) {
    const [m, cap] = stack.pop();
    R.unmakeMove(s, m, cap);
  }
  let same = s.side === R.RED;
  for (let i = 0; i < 90; i++) if (s.board[i] !== orig[i]) same = false;
  ok(same, '40 步随机走子后完全回退');
}

console.log(`\n结果：${passed} 通过，${failed} 失败`);
process.exit(failed ? 1 : 0);
