'use strict';

const {
  createDeck,
  shuffleDeck,
  canBeat,
  sortHand,
  formatCard,
  checkInstantWin,
  compareInstantWins,
  SUIT_BY_ID
} = require('./cards');

const MULTIPLIERS = {
  instantWin: 12,
  tungWin: 8,
  deadAcePenalty: 2,
  normalDeadLoss: 2,
  normalAliveLoss: 1
};

function createGameState(players, options = {}) {
  const bet = Number(options.bet) || 100;
  const previousWinnerId = options.previousWinnerId || null;

  const deck = shuffleDeck(createDeck());
  const seatCount = players.length;

  const statePlayers = players.map((p, idx) => {
    const hand = sortHand(deck.slice(idx * 6, idx * 6 + 6));
    return {
      id: p.id,
      seatIndex: idx,
      name: p.name,
      avatar: p.avatar,
      isBot: Boolean(p.isBot),
      botLevel: p.botLevel || 'medium',
      hand,
      wonTricks: [],        // { round, card } — các lá Tồn giành được ở vòng 1-4
      foldedCards: [],      // { round, card } — các lá đã úp (để lật xem cuối ván)
      playedHistory: [],    // lịch sử đánh theo vòng
      eliminated: false,    // Gục tùng sau vòng 4
      lastAction: null,     // { type: 'play'|'fold'|'chung'|'showdown'|'tung_out', round, cardId? }
      instantWin: checkInstantWin(hand)
    };
  });

  // Chọn người đi đầu: người thắng ván trước (nếu còn trong bàn) hoặc ngẫu nhiên
  let leaderIdx = Math.floor(Math.random() * seatCount);
  if (previousWinnerId) {
    const found = statePlayers.findIndex((p) => p.id === previousWinnerId);
    if (found !== -1) leaderIdx = found;
  }

  const state = {
    bet,
    phase: 'playing',       // 'playing' | 'chung' | 'showdown' | 'ended'
    round: 1,               // 1..6
    leaderIndex: leaderIdx,
    currentPlayerIndex: leaderIdx,
    turnOrder: buildTurnOrder(statePlayers, leaderIdx),
    turnCursor: 0,
    tablePlays: [],         // [{ playerId, seatIndex, card, faceDown, isBest, round }]
    leadSuit: null,
    highestPlay: null,      // { playerId, seatIndex, card }
    chungLeaderId: null,
    chungCard: null,
    revealedShowdown: [],   // [{ playerId, name, card, beatChung, isLeader }]
    discardedCards: [],     // all face-up played cards across rounds (for AI memory)
    lastRoundSummary: null,
    result: null,           // summary object when phase === 'ended'
    actionLog: [],
    turnDeadline: null,
    startedAt: Date.now()
  };

  // Xét Tới Trắng ngay sau khi chia bài
  const instantWinners = statePlayers.filter((p) => p.instantWin);
  if (instantWinners.length > 0) {
    instantWinners.sort((a, b) => compareInstantWins(b.instantWin, a.instantWin));
    const winner = instantWinners[0];
    finalizeInstantWin(state, statePlayers, winner);
    return { state, players: statePlayers };
  }

  addLog(state, `Ván mới bắt đầu! ${statePlayers[leaderIdx].name} được quyền đi đầu.`);
  return { state, players: statePlayers };
}

function buildTurnOrder(players, leaderIndex) {
  const order = [];
  const n = players.length;
  for (let i = 0; i < n; i++) {
    const idx = (leaderIndex + i) % n;
    if (!players[idx].eliminated) {
      order.push(idx);
    }
  }
  return order;
}

function addLog(state, message) {
  state.actionLog.push({
    ts: Date.now(),
    round: state.round,
    message
  });
  if (state.actionLog.length > 24) {
    state.actionLog.shift();
  }
}

function getValidActions(state, player) {
  if (!state || !player) return { canPlay: [], canFold: [], mustLead: false, phase: null };
  if (state.phase === 'ended' || state.phase === 'showdown') {
    return { canPlay: [], canFold: [], mustLead: false, phase: state.phase };
  }
  const current = state.turnOrder[state.turnCursor];
  if (current !== player.seatIndex || player.eliminated) {
    return { canPlay: [], canFold: [], mustLead: false, phase: state.phase };
  }

  const handIds = player.hand.map((c) => c.id);
  const isLeader = state.turnCursor === 0;

  // Vòng 1–4
  if (state.phase === 'playing') {
    if (isLeader) {
      return { canPlay: handIds, canFold: [], mustLead: true, phase: 'playing' };
    }
    const beats = player.hand
      .filter((c) => canBeat(c, state.highestPlay.card))
      .map((c) => c.id);
    return { canPlay: beats, canFold: handIds, mustLead: false, phase: 'playing' };
  }

  // Vòng 5 (Chưng): leader chọn 1 lá chưng ngửa, người khác bắt buộc úp 1 lá
  if (state.phase === 'chung') {
    if (isLeader) {
      return { canPlay: handIds, canFold: [], mustLead: true, phase: 'chung' };
    }
    return { canPlay: [], canFold: handIds, mustLead: false, phase: 'chung' };
  }

  return { canPlay: [], canFold: [], mustLead: false, phase: state.phase };
}

/**
 * Thực hiện 1 nước đi. Trả về { ok, error?, events: [] }
 * events giúp server gửi hiệu ứng/âm thanh chính xác tới client.
 */
function applyAction(state, players, playerId, actionType, cardId) {
  if (state.phase === 'ended' || state.phase === 'showdown') {
    return { ok: false, error: 'Ván bài đã kết thúc hoặc đang xổ bài.' };
  }

  const player = players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Không tìm thấy người chơi.' };
  if (player.eliminated) return { ok: false, error: 'Bạn đã gục tùng.' };

  const expectedSeat = state.turnOrder[state.turnCursor];
  if (player.seatIndex !== expectedSeat) {
    return { ok: false, error: 'Chưa đến lượt của bạn.' };
  }

  const cardIdx = player.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return { ok: false, error: 'Lá bài không có trên tay.' };

  const valid = getValidActions(state, player);
  const events = [];

  if (actionType === 'play') {
    if (!valid.canPlay.includes(cardId)) {
      return { ok: false, error: 'Lá bài này không thể đánh đè lá hiện tại.' };
    }
    const [card] = player.hand.splice(cardIdx, 1);

    if (state.phase === 'chung') {
      state.leadSuit = card.suit;
      state.chungLeaderId = player.id;
      state.chungCard = card;
      state.highestPlay = { playerId: player.id, seatIndex: player.seatIndex, card };
      state.tablePlays.push({
        playerId: player.id,
        seatIndex: player.seatIndex,
        card,
        faceDown: false,
        isBest: true,
        isChung: true,
        round: state.round
      });
      state.discardedCards.push(card);
      player.playedHistory.push({ round: state.round, card, faceDown: false });
      player.lastAction = { type: 'chung', round: state.round, card };
      addLog(state, `${player.name} chưng ${formatCard(card)}!`);
      events.push({ type: 'card_chung', playerId: player.id, card });
    } else {
      const isLeader = state.turnCursor === 0;
      if (isLeader) {
        state.leadSuit = card.suit;
      }
      // Cập nhật lá cao nhất
      for (const tp of state.tablePlays) tp.isBest = false;
      state.highestPlay = { playerId: player.id, seatIndex: player.seatIndex, card };
      state.tablePlays.push({
        playerId: player.id,
        seatIndex: player.seatIndex,
        card,
        faceDown: false,
        isBest: true,
        round: state.round
      });
      state.discardedCards.push(card);
      player.playedHistory.push({ round: state.round, card, faceDown: false });
      player.lastAction = { type: 'play', round: state.round, card };
      const suitName = SUIT_BY_ID[card.suit]?.name || '';
      if (isLeader) {
        addLog(state, `${player.name} ra ${formatCard(card)} (dẫn chất ${suitName}).`);
      } else {
        addLog(state, `${player.name} bắt ${formatCard(card)}!`);
      }
      events.push({ type: 'card_play', playerId: player.id, card, isBeat: !isLeader });
    }
  } else if (actionType === 'fold') {
    if (!valid.canFold.includes(cardId)) {
      return { ok: false, error: 'Bạn phải đánh ra 1 lá bài hợp lệ khi đi đầu.' };
    }
    const [card] = player.hand.splice(cardIdx, 1);
    player.foldedCards.push({ round: state.round, card });
    player.playedHistory.push({ round: state.round, card, faceDown: true });
    player.lastAction = { type: 'fold', round: state.round };
    state.tablePlays.push({
      playerId: player.id,
      seatIndex: player.seatIndex,
      card, // ẩn khi serialize cho người khác
      faceDown: true,
      isBest: false,
      round: state.round
    });
    // Vòng 5: lá cùng chất và lớn hơn thì giành quyền chưng đầu
    if (state.phase === 'chung' && canBeat(card, state.chungCard)) {
      state.chungLeaderId = player.id;
      state.chungCard = card;
      state.leadSuit = card.suit;
      state.highestPlay = { playerId: player.id, seatIndex: player.seatIndex, card };
    }
    addLog(state, state.phase === 'chung'
      ? `${player.name} chưng ${formatCard(card)}.`
      : `${player.name} úp 1 lá.`);
    events.push({ type: 'card_fold', playerId: player.id, round: state.round });
  } else {
    return { ok: false, error: 'Hành động không hợp lệ.' };
  }

  // Tiến lượt
  state.turnCursor += 1;

  // Chưa hết vòng hiện tại
  if (state.turnCursor < state.turnOrder.length) {
    state.currentPlayerIndex = state.turnOrder[state.turnCursor];
    return { ok: true, events, stepCompleted: false };
  }

  // Kết thúc vòng hiện tại -> báo server tạm dừng ngắn rồi resolve
  if (state.phase === 'playing') {
    const winnerPlay = state.highestPlay;
    const winner = players.find((p) => p.id === winnerPlay.playerId);
    winner.wonTricks.push({ round: state.round, card: winnerPlay.card });
    state.lastRoundSummary = {
      round: state.round,
      winnerId: winner.id,
      winnerName: winner.name,
      winningCard: winnerPlay.card
    };
    addLog(state, `${winner.name} giữ Tồn vòng ${state.round} với ${formatCard(winnerPlay.card)}!`);
    events.push({
      type: 'trick_won',
      round: state.round,
      winnerId: winner.id,
      winnerName: winner.name,
      card: winnerPlay.card
    });

    if (state.round < 4) {
      return {
        ok: true,
        events,
        stepCompleted: true,
        nextStep: { type: 'next_round', nextRound: state.round + 1, nextLeaderIndex: winner.seatIndex }
      };
    }

    // Sau vòng 4: xét Tùng
    return {
      ok: true,
      events,
      stepCompleted: true,
      nextStep: { type: 'evaluate_tung', lastWinnerIndex: winner.seatIndex }
    };
  }

  if (state.phase === 'chung') {
    addLog(state, `Tất cả đã chưng bài vòng 5! Chuẩn bị Xổ bài vòng 6...`);
    events.push({ type: 'chung_complete' });
    return {
      ok: true,
      events,
      stepCompleted: true,
      nextStep: { type: 'start_showdown' }
    };
  }

  return { ok: true, events, stepCompleted: false };
}

function advanceToNextRound(state, players, nextRound, nextLeaderIndex) {
  state.round = nextRound;
  state.leaderIndex = nextLeaderIndex;
  state.turnOrder = buildTurnOrder(players, nextLeaderIndex);
  state.turnCursor = 0;
  state.currentPlayerIndex = state.turnOrder[0];
  state.tablePlays = [];
  state.leadSuit = null;
  state.highestPlay = null;
  for (const p of players) {
    if (!p.eliminated) p.lastAction = null;
  }
  addLog(state, `Bắt đầu vòng ${nextRound} — ${players[nextLeaderIndex].name} đi đầu.`);
}

function evaluateAfterRound4(state, players, lastWinnerIndex) {
  const events = [];
  const alive = [];
  const eliminatedNames = [];

  for (const p of players) {
    if (p.wonTricks.length === 0) {
      p.eliminated = true;
      p.lastAction = { type: 'tung_out', round: 4 };
      eliminatedNames.push(p.name);
      events.push({ type: 'player_tung_out', playerId: p.id, name: p.name });
    } else {
      alive.push(p);
    }
  }

  if (eliminatedNames.length > 0) {
    addLog(state, `Gục tùng sau vòng 4: ${eliminatedNames.join(', ')}!`);
  }

  // Thắng tùng: chỉ còn đúng 1 người giữ được Tồn
  if (alive.length === 1) {
    const winner = alive[0];
    finalizeTungWin(state, players, winner);
    events.push({ type: 'game_ended', reason: 'tung_win', winnerId: winner.id });
    return { finished: true, events };
  }

  // Vào vòng 5: Chưng bài
  state.phase = 'chung';
  state.round = 5;
  state.leaderIndex = lastWinnerIndex;
  state.turnOrder = buildTurnOrder(players, lastWinnerIndex);
  state.turnCursor = 0;
  state.currentPlayerIndex = state.turnOrder[0];
  state.tablePlays = [];
  state.leadSuit = null;
  state.highestPlay = null;
  for (const p of alive) p.lastAction = null;
  addLog(state, `Vòng 5 (Chưng): ${players[lastWinnerIndex].name} chưng trước, mỗi người chưng ngửa 1 lá!`);
  events.push({ type: 'phase_chung', leaderId: players[lastWinnerIndex].id });
  return { finished: false, events };
}

function executeShowdown(state, players) {
  state.phase = 'showdown';
  state.round = 6;
  const chungLeader = players.find((p) => p.id === state.chungLeaderId);
  const chungCard = state.chungCard;
  const survivors = players.filter((p) => !p.eliminated);

  // Vòng 6: so lá cuối của từng người với lá cuối của người chưng đầu
  const refCard = chungLeader.hand[0];
  let bestPlayer = chungLeader;
  let bestCard = refCard;
  let snatched = false;

  const reveals = survivors.map((p) => {
    const lastCard = p.hand[0]; // còn đúng 1 lá
    const isLeader = p.id === chungLeader.id;
    let beatsChung = false;
    if (!isLeader && lastCard && canBeat(lastCard, refCard)) {
      beatsChung = true;
      if (!snatched || canBeat(lastCard, bestCard)) {
        bestPlayer = p;
        bestCard = lastCard;
        snatched = true;
      }
    }
    p.lastAction = { type: 'showdown', round: 6, card: lastCard };
    return {
      playerId: p.id,
      seatIndex: p.seatIndex,
      name: p.name,
      avatar: p.avatar,
      card: lastCard,
      isLeader,
      beatsChung
    };
  });

  state.revealedShowdown = reveals.map((r) => ({
    ...r,
    isWinner: r.playerId === bestPlayer.id
  }));

  if (snatched) {
    addLog(state, `Xổ bài vòng 6: ${bestPlayer.name} CƯỚP CHƯNG thành công bằng ${formatCard(bestCard)}!`);
  } else {
    addLog(state, `Xổ bài vòng 6: ${bestPlayer.name} GIỮ CHƯNG chiến thắng với ${formatCard(refCard)}!`);
  }

  // Kết toán Xu
  finalizeNormalWin(state, players, bestPlayer, bestCard, chungLeader, refCard, snatched);

  return {
    winnerId: bestPlayer.id,
    snatched,
    reveals: state.revealedShowdown
  };
}

function finalizeInstantWin(state, players, winner) {
  state.phase = 'ended';
  state.currentPlayerIndex = -1;
  const bet = state.bet;
  const deltas = {};
  let totalWon = 0;

  for (const p of players) {
    if (p.id === winner.id) continue;
    const loss = bet * MULTIPLIERS.instantWin;
    deltas[p.id] = {
      delta: -loss,
      reason: 'Thua tới trắng',
      foldedCards: p.foldedCards,
      remainingCards: p.hand
    };
    totalWon += loss;
  }
  deltas[winner.id] = {
    delta: totalWon,
    reason: `Tới trắng: ${winner.instantWin.name}`,
    foldedCards: winner.foldedCards,
    remainingCards: winner.hand
  };

  state.result = {
    type: 'instant_win',
    title: 'TỚI TRẮNG!',
    subtitle: `${winner.name} thắng tuyệt đối (${winner.instantWin.name})`,
    winnerId: winner.id,
    winnerName: winner.name,
    winnerAvatar: winner.avatar,
    instantWin: winner.instantWin,
    deltas,
    playersReveal: buildPlayersReveal(players, winner.id)
  };
  addLog(state, `TỚI TRẮNG! ${winner.name} sở hữu ${winner.instantWin.name}!`);
}

function finalizeTungWin(state, players, winner) {
  state.phase = 'ended';
  state.currentPlayerIndex = -1;
  const bet = state.bet;
  const deltas = {};
  let totalWon = 0;

  for (const p of players) {
    if (p.id === winner.id) continue;
    // Phạt thêm nếu chết tùng còn giữ Át
    const aceCount = p.hand.filter((c) => c.rank === 14).length +
      p.foldedCards.filter((f) => f.card.rank === 14).length;
    const lossMult = MULTIPLIERS.tungWin + (aceCount * MULTIPLIERS.deadAcePenalty);
    const loss = bet * lossMult;
    deltas[p.id] = {
      delta: -loss,
      reason: aceCount > 0 ? `Gục tùng (kẹt ${aceCount} Át)` : 'Gục tùng',
      acePenalty: aceCount,
      foldedCards: p.foldedCards,
      remainingCards: p.hand
    };
    totalWon += loss;
  }

  deltas[winner.id] = {
    delta: totalWon,
    reason: 'Thắng tùng',
    foldedCards: winner.foldedCards,
    remainingCards: winner.hand
  };

  state.result = {
    type: 'tung_win',
    title: 'THẮNG TÙNG!',
    subtitle: `${winner.name} duy nhất giữ được Tồn sau 4 vòng`,
    winnerId: winner.id,
    winnerName: winner.name,
    winnerAvatar: winner.avatar,
    deltas,
    playersReveal: buildPlayersReveal(players, winner.id)
  };
  addLog(state, `THẮNG TÙNG! ${winner.name} hạ gục toàn bàn sau vòng 4!`);
}

function finalizeNormalWin(state, players, winner, winningCard, chungLeader, chungCard, snatched) {
  state.phase = 'ended';
  state.currentPlayerIndex = -1;
  const bet = state.bet;
  const deltas = {};
  let totalWon = 0;

  for (const p of players) {
    if (p.id === winner.id) continue;
    const mult = p.eliminated ? MULTIPLIERS.normalDeadLoss : MULTIPLIERS.normalAliveLoss;
    const loss = bet * mult;
    deltas[p.id] = {
      delta: -loss,
      reason: p.eliminated ? 'Gục tùng' : (snatched && p.id === chungLeader.id ? 'Bị cướp chưng' : 'Thua vòng xổ'),
      foldedCards: p.foldedCards,
      remainingCards: p.hand
    };
    totalWon += loss;
  }

  deltas[winner.id] = {
    delta: totalWon,
    reason: snatched ? `Cướp chưng (${formatCard(winningCard)})` : `Giữ chưng (${formatCard(chungCard)})`,
    foldedCards: winner.foldedCards,
    remainingCards: winner.hand
  };

  state.result = {
    type: snatched ? 'snatch_win' : 'hold_win',
    title: snatched ? 'CƯỚP CHƯNG!' : 'GIỮ CHƯNG THẮNG!',
    subtitle: snatched
      ? `${winner.name} lật ${formatCard(winningCard)} cướp chưng của ${chungLeader.name} (${formatCard(chungCard)})`
      : `${winner.name} giữ chưng thắng với lá ${formatCard(chungCard)}`,
    winnerId: winner.id,
    winnerName: winner.name,
    winnerAvatar: winner.avatar,
    winningCard,
    chungCard,
    chungLeaderId: chungLeader.id,
    deltas,
    playersReveal: buildPlayersReveal(players, winner.id)
  };
}

function buildPlayersReveal(players, winnerId) {
  return players.map((p) => ({
    id: p.id,
    seatIndex: p.seatIndex,
    name: p.name,
    avatar: p.avatar,
    isWinner: p.id === winnerId,
    eliminated: p.eliminated,
    wonTricks: p.wonTricks.map((t) => t.card),
    foldedCards: p.foldedCards.map((f) => ({ round: f.round, card: f.card })),
    remainingCards: p.hand
  }));
}

/**
 * Chọn nước đi mặc định khi hết thời gian lượt.
 */
function pickTimeoutAction(state, player) {
  const valid = getValidActions(state, player);
  if (valid.mustLead && valid.canPlay.length > 0) {
    // Chọn lá đầu tiên (nhỏ nhất theo thứ tự đã sort)
    return { actionType: 'play', cardId: valid.canPlay[0] };
  }
  if (valid.canFold.length > 0) {
    // Ưu tiên úp lá nhỏ nhất
    const lowest = player.hand.slice().sort((a, b) => a.rank - b.rank)[0];
    return { actionType: 'fold', cardId: lowest.id };
  }
  return null;
}

/**
 * Serialize trạng thái bàn chơi riêng cho từng viewer (che bài kín đối thủ).
 */
function serializeForViewer(state, players, viewerId) {
  const revealAll = state.phase === 'ended' || state.phase === 'showdown';
  const viewer = players.find((p) => p.id === viewerId);

  const safePlayers = players.map((p) => {
    const isSelf = p.id === viewerId;
    return {
      id: p.id,
      seatIndex: p.seatIndex,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      eliminated: p.eliminated,
      cardCount: p.hand.length,
      hand: (isSelf || revealAll) ? p.hand : undefined,
      wonTricks: p.wonTricks,
      playedHistory: p.playedHistory.map((h) => ({
        round: h.round,
        faceDown: h.faceDown,
        card: h.faceDown && !isSelf && !revealAll ? null : h.card
      })),
      foldedCount: p.foldedCards.length,
      chungShow: p.playedHistory.find((h) => h.round === 5)?.card || null,
      foldedCards: (isSelf || revealAll) ? p.foldedCards : undefined,
      lastAction: p.lastAction
        ? {
            type: p.lastAction.type,
            round: p.lastAction.round,
            card: p.lastAction.type === 'fold' && !isSelf && !revealAll ? null : p.lastAction.card || null
          }
        : null,
      instantWin: revealAll ? p.instantWin : null
    };
  });

  const safeTablePlays = state.tablePlays.map((tp) => {
    const isSelf = tp.playerId === viewerId;
    const hideCard = tp.faceDown && !isSelf && !revealAll;
    return {
      playerId: tp.playerId,
      seatIndex: tp.seatIndex,
      faceDown: tp.faceDown,
      isBest: tp.isBest,
      isChung: Boolean(tp.isChung),
      round: tp.round,
      card: hideCard ? null : tp.card
    };
  });

  return {
    bet: state.bet,
    phase: state.phase,
    round: state.round,
    leaderIndex: state.leaderIndex,
    currentPlayerIndex: state.currentPlayerIndex,
    currentPlayerId:
      state.currentPlayerIndex >= 0 && players[state.currentPlayerIndex]
        ? players[state.currentPlayerIndex].id
        : null,
    turnOrder: state.turnOrder,
    turnCursor: state.turnCursor,
    leadSuit: state.leadSuit,
    highestPlay: state.highestPlay,
    chungLeaderId: state.chungLeaderId,
    chungCard: state.chungCard,
    tablePlays: safeTablePlays,
    revealedShowdown: state.revealedShowdown,
    lastRoundSummary: state.lastRoundSummary,
    result: state.result,
    actionLog: state.actionLog.slice(-10),
    turnDeadline: state.turnDeadline,
    players: safePlayers,
    validActions: viewer ? getValidActions(state, viewer) : { canPlay: [], canFold: [], mustLead: false, phase: null }
  };
}

module.exports = {
  MULTIPLIERS,
  createGameState,
  getValidActions,
  applyAction,
  advanceToNextRound,
  evaluateAfterRound4,
  executeShowdown,
  pickTimeoutAction,
  serializeForViewer
};
