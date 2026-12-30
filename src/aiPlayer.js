'use strict';

const { getValidActions } = require('./gameEngine');
const { canBeat } = require('./cards');

/**
 * Đếm xem một lá bài có "bất bại" (không còn lá cao hơn cùng chất nào chưa ra ngoài tay AI) hay không.
 */
function countHigherUnseen(card, myHand, discardedCards) {
  let unseen = 0;
  const known = new Set([...myHand, ...discardedCards].map((c) => `${c.rank}_${c.suit}`));
  for (let r = card.rank + 1; r <= 14; r++) {
    if (!known.has(`${r}_${card.suit}`)) unseen++;
  }
  return unseen;
}

/**
 * Đánh giá điểm sức mạnh giữ lá bài trên tay (càng cao càng đáng giữ cho vòng sau / vòng 5-6).
 */
function cardKeepValue(card, myHand, discardedCards, round) {
  let score = card.rank * 2;
  if (card.rank === 14) score += 16; // Át cực mạnh
  else if (card.rank === 13) score += 8;
  else if (card.rank === 12) score += 4;

  const higherUnseen = countHigherUnseen(card, myHand, discardedCards);
  if (higherUnseen === 0) score += 18; // Lá "trùm" chất này!
  else if (higherUnseen === 1) score += 6;

  // Có đồng chất giữ kèm cũng có lợi thế phòng thủ
  const sameSuitCount = myHand.filter((c) => c.suit === card.suit).length;
  if (sameSuitCount >= 2 && round <= 3) score += 2.5;
  return score;
}

/**
 * Chọn hành động AI theo 3 cấp độ: 'easy' | 'medium' | 'hard'
 */
function chooseBotAction(state, players, bot) {
  const valid = getValidActions(state, bot);
  const level = bot.botLevel || 'medium';
  const hand = bot.hand;

  if (hand.length === 0) return null;

  // 1. Vòng 5 (Chưng bài)
  if (state.phase === 'chung') {
    if (valid.mustLead) {
      // Người đi đầu chọn 1 trong 2 lá để chưng ngửa
      const [c1, c2] = hand;
      if (!c2) return { actionType: 'play', cardId: c1.id };

      if (level === 'easy') {
        const pick = Math.random() < 0.5 ? c1 : c2;
        return { actionType: 'play', cardId: pick.id };
      }

      const u1 = countHigherUnseen(c1, hand, state.discardedCards);
      const u2 = countHigherUnseen(c2, hand, state.discardedCards);

      // Chưng lá khó bị cướp nhất (ít lá cao hơn chưa lộ nhất)
      if (level === 'hard') {
        if (u1 !== u2) return { actionType: 'play', cardId: u1 < u2 ? c1.id : c2.id };
        // Bằng nhau thì chưng lá rank cao hơn
        return { actionType: 'play', cardId: c1.rank >= c2.rank ? c1.id : c2.id };
      }

      // Medium: ưu tiên rank cao hơn
      const pick = c1.rank >= c2.rank ? c1 : c2;
      return { actionType: 'play', cardId: pick.id };
    } else {
      // Người úp bài vòng 5: nếu có lá bắt được lá chưng, GIỮ lá đó để Xổ vòng 6!
      const [c1, c2] = hand;
      if (!c2) return { actionType: 'fold', cardId: c1.id };

      const chungCard = state.chungCard;
      const b1 = canBeat(c1, chungCard);
      const b2 = canBeat(c2, chungCard);

      if (level !== 'easy') {
        if (b1 && !b2) return { actionType: 'fold', cardId: c2.id }; // úp c2, giữ c1 cướp chưng!
        if (b2 && !b1) return { actionType: 'fold', cardId: c1.id }; // úp c1, giữ c2 cướp chưng!
        if (b1 && b2) {
          // Cả 2 đều bắt được -> giữ lá lớn hơn
          return { actionType: 'fold', cardId: c1.rank <= c2.rank ? c1.id : c2.id };
        }
      }
      // Không bắt được -> úp lá lớn hơn hay nhỏ hơn không đổi kết quả, cứ úp lá nhỏ cho đẹp
      return { actionType: 'fold', cardId: c1.rank <= c2.rank ? c1.id : c2.id };
    }
  }

  // 2. Vòng 1–4
  const beatingCards = hand.filter((c) => valid.canPlay.includes(c.id));
  const needsTon = bot.wonTricks.length === 0;
  const remainingRoundsToGetTon = 4 - state.round + 1;
  const urgentForTon = needsTon && remainingRoundsToGetTon <= 2;
  const isLastToAct = state.turnCursor === state.turnOrder.length - 1;

  // Dễ: hơi ngẫu nhiên
  if (level === 'easy') {
    if (valid.mustLead) {
      const pick = hand[Math.floor(Math.random() * hand.length)];
      return { actionType: 'play', cardId: pick.id };
    }
    if (beatingCards.length > 0 && (needsTon || Math.random() < 0.6)) {
      const pick = beatingCards[Math.floor(Math.random() * beatingCards.length)];
      return { actionType: 'play', cardId: pick.id };
    }
    const lowest = hand.slice().sort((a, b) => a.rank - b.rank)[0];
    return { actionType: 'fold', cardId: lowest.id };
  }

  // Đi đầu vòng 1–4
  if (valid.mustLead) {
    const scored = hand.map((c) => {
      const unseen = countHigherUnseen(c, hand, state.discardedCards);
      return { card: c, unseen, keep: cardKeepValue(c, hand, state.discardedCards, state.round) };
    });

    if (level === 'hard') {
      // Vòng 4 nếu chưa có Tồn -> tung lá chắc thắng nhất!
      if (state.round === 4 && needsTon) {
        scored.sort((a, b) => a.unseen - b.unseen || b.card.rank - a.card.rank);
        return { actionType: 'play', cardId: scored[0].card.id };
      }
      // Vòng 1-3: nếu đã có Tồn, xả lá trung bình hoặc lá dẫn dụ để giữ Át/trùm
      if (!needsTon && state.round < 4) {
        scored.sort((a, b) => a.keep - b.keep);
        return { actionType: 'play', cardId: scored[0].card.id };
      }
      // Chưa có Tồn: vòng 1-2 ưu tiên lá trùm nhỏ/vừa hoặc Q/K để ăn Tồn sớm
      const bossCards = scored.filter((s) => s.unseen === 0 && s.card.rank < 14);
      if (bossCards.length > 0) {
        bossCards.sort((a, b) => a.card.rank - b.card.rank);
        return { actionType: 'play', cardId: bossCards[0].card.id };
      }
      // Ưu tiên lá rank cao (nhưng giữ lại Át nếu đang ở vòng 1-2 và có lựa chọn khác tốt)
      const nonAce = scored.filter((s) => s.card.rank < 14 && s.card.rank >= 10);
      if (state.round <= 2 && nonAce.length > 0) {
        nonAce.sort((a, b) => a.unseen - b.unseen || b.card.rank - a.card.rank);
        return { actionType: 'play', cardId: nonAce[0].card.id };
      }
      scored.sort((a, b) => a.unseen - b.unseen || b.card.rank - a.card.rank);
      return { actionType: 'play', cardId: scored[0].card.id };
    }

    // Medium
    if (needsTon) {
      scored.sort((a, b) => b.card.rank - a.card.rank);
      return { actionType: 'play', cardId: scored[0].card.id };
    }
    scored.sort((a, b) => a.card.rank - b.card.rank);
    return { actionType: 'play', cardId: scored[0].card.id };
  }

  // Theo vòng (có thể đè hoặc úp)
  if (beatingCards.length > 0) {
    const sortedBeats = beatingCards.slice().sort((a, b) => a.rank - b.rank);
    const smallestBeat = sortedBeats[0];
    const biggestBeat = sortedBeats[sortedBeats.length - 1];

    // Bắt buộc cố lấy Tồn nếu sắp chết tùng hoặc đã ở vòng 4 chưa có Tồn
    if (urgentForTon || state.round === 4 && needsTon) {
      if (isLastToAct) {
        // Người cuối: dùng lá nhỏ nhất đủ bắt để tiết kiệm bài to!
        return { actionType: 'play', cardId: smallestBeat.id };
      }
      // Cao thủ ở vòng 4 chưa có Tồn -> ra luôn lá lớn nhất để khỏi bị đè
      return { actionType: 'play', cardId: (level === 'hard' && state.round === 4) ? biggestBeat.id : smallestBeat.id };
    }

    // Nếu đã có Tồn: chỉ đè bằng lá nhỏ hơn Át, hoặc khi là người cuối muốn phá Tồn đối thủ ở vòng 4!
    if (!needsTon) {
      if (state.round === 4 && level === 'hard') {
        // Giữ bài tốt cho vòng 5-6 trừ khi có lá trùm thấp hơn đối thủ
        const nonAceBeat = sortedBeats.filter((c) => c.rank < 14);
        if (nonAceBeat.length > 0 && isLastToAct) {
          return { actionType: 'play', cardId: nonAceBeat[0].id };
        }
        // Đã có Tồn -> có thể úp rác để giữ Át chưng/cướp chưng vòng 5-6!
        const foldPick = pickBestFold(hand, state, level);
        return { actionType: 'fold', cardId: foldPick.id };
      }
      if (smallestBeat.rank <= 11 || isLastToAct) {
        return { actionType: 'play', cardId: smallestBeat.id };
      }
      // Tiết kiệm Q/K/A nếu đã có Tồn
      const foldPick = pickBestFold(hand, state, level);
      return { actionType: 'fold', cardId: foldPick.id };
    }

    // Chưa có Tồn ở vòng 1-2: ưu tiên lấy Tồn bằng lá nhỏ nhất có thể
    return { actionType: 'play', cardId: smallestBeat.id };
  }

  // Không có lá bắt -> úp lá yếu nhất (giữ Át & lá trùm!)
  const foldPick = pickBestFold(hand, state, level);
  return { actionType: 'fold', cardId: foldPick.id };
}

function pickBestFold(hand, state, level) {
  if (level === 'easy') {
    return hand.slice().sort((a, b) => a.rank - b.rank)[0];
  }
  const scored = hand.map((c) => ({
    card: c,
    keep: cardKeepValue(c, hand, state.discardedCards, state.round)
  }));
  scored.sort((a, b) => a.keep - b.keep);
  return scored[0].card;
}

module.exports = { chooseBotAction };
