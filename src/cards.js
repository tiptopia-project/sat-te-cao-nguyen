'use strict';

// Thứ tự chất: Bích (0) < Chuồn/Nhép (1) < Rô (2) < Cơ (3)
const SUITS = [
  { id: 'spades', symbol: '♠', name: 'Bích', power: 0, color: 'black' },
  { id: 'clubs', symbol: '♣', name: 'Chuồn', power: 1, color: 'black' },
  { id: 'diamonds', symbol: '♦', name: 'Rô', power: 2, color: 'red' },
  { id: 'hearts', symbol: '♥', name: 'Cơ', power: 3, color: 'red' }
];

const SUIT_BY_ID = Object.fromEntries(SUITS.map((s) => [s.id, s]));

// Giá trị lá bài: 2..10, J(11), Q(12), K(13), A(14)
const RANKS = [
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
  { value: 6, label: '6' },
  { value: 7, label: '7' },
  { value: 8, label: '8' },
  { value: 9, label: '9' },
  { value: 10, label: '10' },
  { value: 11, label: 'J' },
  { value: 12, label: 'Q' },
  { value: 13, label: 'K' },
  { value: 14, label: 'A' }
];

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank.label}_${suit.id}`,
        suit: suit.id,
        rank: rank.value,
        label: rank.label
      });
    }
  }
  return deck;
}

function shuffleDeck(deck) {
  const arr = deck.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function suitPower(suitId) {
  return SUIT_BY_ID[suitId] ? SUIT_BY_ID[suitId].power : -1;
}

function compareCardsFull(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  return suitPower(a.suit) - suitPower(b.suit);
}

// So sánh khi bắt bài (cùng chất và lớn hơn)
function canBeat(candidate, currentBest) {
  if (!candidate || !currentBest) return false;
  return candidate.suit === currentBest.suit && candidate.rank > currentBest.rank;
}

function sortHand(hand) {
  return hand.slice().sort((a, b) => {
    const sp = suitPower(a.suit) - suitPower(b.suit);
    if (sp !== 0) return sp;
    return a.rank - b.rank;
  });
}

function formatCard(card) {
  if (!card) return '';
  const suit = SUIT_BY_ID[card.suit];
  return `${card.label}${suit ? suit.symbol : ''}`;
}

/**
 * Kiểm tra Tới Trắng trong Sắt Tê 6 lá:
 *  - tier 3: Tứ quý (4 lá cùng số)
 *  - tier 2: 6 lá cùng chất (Đồng hoa)
 *  - tier 1: 6 lá nhỏ hơn 6 (2..5)
 */
function checkInstantWin(hand) {
  if (!Array.isArray(hand) || hand.length !== 6) return null;

  // 1. Tứ quý
  const rankCounts = new Map();
  for (const c of hand) {
    rankCounts.set(c.rank, (rankCounts.get(c.rank) || 0) + 1);
  }
  for (const [rank, count] of rankCounts.entries()) {
    if (count >= 4) {
      const rankLabel = RANKS.find((r) => r.value === rank)?.label || String(rank);
      return {
        type: 'tu_quy',
        name: `Tứ quý ${rankLabel}`,
        tier: 3,
        highRank: rank,
        highSuit: 3 // Tứ quý đủ 4 chất
      };
    }
  }

  // 2. 6 lá cùng chất
  const firstSuit = hand[0].suit;
  if (hand.every((c) => c.suit === firstSuit)) {
    const sorted = hand.slice().sort(compareCardsFull);
    const highest = sorted[sorted.length - 1];
    return {
      type: 'dong_chat',
      name: `6 lá cùng chất ${SUIT_BY_ID[firstSuit].name}`,
      tier: 2,
      highRank: highest.rank,
      highSuit: suitPower(highest.suit)
    };
  }

  // 3. 6 lá nhỏ hơn 6
  if (hand.every((c) => c.rank < 6)) {
    const sorted = hand.slice().sort(compareCardsFull);
    const highest = sorted[sorted.length - 1];
    return {
      type: 'nho_hon_6',
      name: '6 lá nhỏ hơn 6',
      tier: 1,
      highRank: highest.rank,
      highSuit: suitPower(highest.suit)
    };
  }

  return null;
}

function compareInstantWins(a, b) {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.highRank !== b.highRank) return a.highRank - b.highRank;
  return a.highSuit - b.highSuit;
}

module.exports = {
  SUITS,
  SUIT_BY_ID,
  RANKS,
  createDeck,
  shuffleDeck,
  suitPower,
  compareCardsFull,
  canBeat,
  sortHand,
  formatCard,
  checkInstantWin,
  compareInstantWins
};
