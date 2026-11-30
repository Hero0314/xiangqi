/* AI 自对弈合法性验证（Node 运行）
 * 用法：node tests/selfplay.js [局数，默认 8]
 * 断言：每步着法合法；对局在 400 半回合内结束；挑战档对入门档保持高胜率
 */
'use strict';
const R = require('../js/rules');
const E = require('../js/eval');
const AI = require('../js/ai');

const games = parseInt(process.argv[2], 10) || 8;

function playGame(blackLevel, redLevel, maxPlies = 400) {
  const state = R.newState();
  const history = [];
  let result = null;

  for (let ply = 0; ply < maxPlies; ply++) {
    const level = state.side === R.RED ? redLevel : blackLevel;
    const { move } = AI.search(state, { level });
    if (!move || !R.isLegal(state, move)) {
      throw new Error(`第 ${ply} 半回合：${level} 档产生非法着法 ${move}`);
    }
    const cap = R.makeMove(state, move);
    history.push({
      key: R.posKey(state),
      check: R.isInCheck(state, state.side),
      capture: cap !== 0,
    });
    result = R.gameResult(state, history);
    if (result) break;
  }
  return result;
}

console.log(`自对弈 ${games} 局：挑战(红或黑轮换) vs 入门 …`);
let hardWins = 0, decided = 0;
const t0 = Date.now();

for (let i = 0; i < games; i++) {
  const hardAsRed = i % 2 === 0;
  /* playGame(blackLevel, redLevel)：挑战档执红时黑方用入门档，反之亦然 */
  const res = playGame(hardAsRed ? 'easy' : 'hard', hardAsRed ? 'hard' : 'easy');
  decided++;
  const hardWon = res.winner === (hardAsRed ? R.RED : R.BLACK);
  if (hardWon) hardWins++;
  const desc = res.type === 'draw' ? '和棋'
    : `${res.type}，${res.winner === R.RED ? '红' : '黑'}胜`;
  console.log(`  局 ${i + 1}: ${desc} → 挑战档${hardWon ? '胜' : '负'}`);
}

const rate = hardWins / decided;
console.log(`\n用时 ${(Date.now() - t0) / 1000}s；挑战档胜率 ${(rate * 100).toFixed(0)}% (${hardWins}/${decided})`);
if (rate < 0.7) {
  console.error('✗ 挑战档胜率不足 70%');
  process.exit(1);
}
console.log('✓ 自对弈验证通过');
