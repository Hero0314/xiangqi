/* AI 单步耗时基准（Node 运行：node tests/bench.js）
 * 用一个典型中局局面测各难度档的搜索耗时，验证挑战档单步 <400ms 目标
 * （Node 比手机 Safari 快约 2-3 倍，iPhone 真机预期为这里的 2-3 倍）
 */
'use strict';
const R = require('../js/rules');
const AI = require('../js/ai');

/* 中局局面：双方大量子力在场、有交换机会 */
const MIDGAME = 'r3ka2r/4a4/2n1b4/p1p1C1c1p/9/2P6/P3P1R1P/2N1C4/9/RNBAKAB2';

const state = R.stateFromFen(MIDGAME, R.BLACK);
console.log('中局局面基准（每档 3 次取中位）:\n');
for (const level of ['easy', 'normal', 'hard']) {
  const times = [];
  let depth = 0, nodes = 0;
  for (let i = 0; i < 3; i++) {
    const s = { ...state, board: Int8Array.from(state.board), side: state.side, redKing: state.redKing, blackKing: state.blackKing };
    const r = AI.search(s, { level });
    times.push(r.timeMs); depth = r.depth; nodes = r.nodes;
  }
  times.sort((a, b) => a - b);
  console.log(`  ${level}: 中位 ${times[1].toFixed(0)}ms（深度 ${depth}，节点 ${nodes}）`);
}
