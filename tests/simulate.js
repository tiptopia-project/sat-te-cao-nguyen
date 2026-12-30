'use strict';

const assert = require('assert');
const {
  createGameState,
  applyAction,
  advanceToNextRound,
  evaluateAfterRound4,
  executeShowdown,
  serializeForViewer
} = require('../src/gameEngine');
const { chooseBotAction } = require('../src/aiPlayer');
const { checkInstantWin, compareCardsFull, canBeat } = require('../src/cards');

// 1. Unit checks for cards & Tới Trắng
assert.strictEqual(canBeat({ rank: 10, suit: 'hearts' }, { rank: 9, suit: 'hearts' }), true);
assert.strictEqual(canBeat({ rank: 14, suit: 'spades' }, { rank: 2, suit: 'hearts' }), false);

const tuQuy = [
  { id: 'A_s', rank: 14, suit: 'spades', label: 'A' },
  { id: 'A_c', rank: 14, suit: 'clubs', label: 'A' },
  { id: 'A_d', rank: 14, suit: 'diamonds', label: 'A' },
  { id: 'A_h', rank: 14, suit: 'hearts', label: 'A' },
  { id: '2_s', rank: 2, suit: 'spades', label: '2' },
  { id: '3_c', rank: 3, suit: 'clubs', label: '3' }
];
assert.strictEqual(checkInstantWin(tuQuy)?.type, 'tu_quy');

const dongChat = [2, 4, 6, 8, 10, 12].map((r) => ({ id: `${r}_h`, rank: r, suit: 'hearts', label: String(r) }));
assert.strictEqual(checkInstantWin(dongChat)?.type, 'dong_chat');

const nho6 = [
  { id: '2_s', rank: 2, suit: 'spades', label: '2' },
  { id: '2_c', rank: 2, suit: 'clubs', label: '2' },
  { id: '3_d', rank: 3, suit: 'diamonds', label: '3' },
  { id: '4_h', rank: 4, suit: 'hearts', label: '4' },
  { id: '5_s', rank: 5, suit: 'spades', label: '5' },
  { id: '5_c', rank: 5, suit: 'clubs', label: '5' }
];
assert.strictEqual(checkInstantWin(nho6)?.type, 'nho_hon_6');
assert.ok(compareCardsFull({ rank: 14, suit: 'hearts' }, { rank: 14, suit: 'diamonds' }) > 0);

// 2. Simulate 300 full games across 2..6 players and all bot levels
const counts = { instant_win: 0, tung_win: 0, snatch_win: 0, hold_win: 0 };
const levels = ['easy', 'medium', 'hard'];

for (let i = 0; i < 300; i++) {
  const n = 2 + (i % 5); // 2..6 players
  const playersInput = Array.from({ length: n }, (_, idx) => ({
    id: `p${idx}`,
    name: `Bot ${idx}`,
    avatar: '⛰️',
    isBot: true,
    botLevel: levels[(i + idx) % levels.length]
  }));

  const { state, players } = createGameState(playersInput, { bet: 100 });
  let safety = 0;

  while (state.phase !== 'ended' && safety < 200) {
    safety++;
    // Verify opponent hand privacy during active play
    const view = serializeForViewer(state, players, 'p0');
    for (const vp of view.players) {
      if (vp.id !== 'p0' && state.phase !== 'showdown' && state.phase !== 'ended') {
        assert.strictEqual(vp.hand, undefined, 'Opponent hand must stay hidden!');
        assert.strictEqual(vp.foldedCards, undefined, 'Opponent folded cards must stay hidden!');
      }
    }

    const active = players[state.turnOrder[state.turnCursor]];
    assert.ok(active, 'Active player must exist');
    const move = chooseBotAction(state, players, active);
    assert.ok(move, 'AI must always return a move');

    const res = applyAction(state, players, active.id, move.actionType, move.cardId);
    assert.strictEqual(res.ok, true, `Action failed: ${res.error}`);

    if (res.stepCompleted) {
      if (res.nextStep.type === 'next_round') {
        advanceToNextRound(state, players, res.nextStep.nextRound, res.nextStep.nextLeaderIndex);
      } else if (res.nextStep.type === 'evaluate_tung') {
        evaluateAfterRound4(state, players, res.nextStep.lastWinnerIndex);
      } else if (res.nextStep.type === 'start_showdown') {
        executeShowdown(state, players);
      }
    }
  }

  assert.strictEqual(state.phase, 'ended', `Game ${i} did not finish!`);
  assert.ok(state.result, 'Result must exist');
  counts[state.result.type] = (counts[state.result.type] || 0) + 1;

  // Verify zero-sum coin deltas
  const sum = Object.values(state.result.deltas).reduce((acc, d) => acc + d.delta, 0);
  assert.strictEqual(sum, 0, `Coin deltas must be zero-sum, got ${sum}`);
}

console.log('ALL 300 SIMULATIONS PASSED!', counts);
