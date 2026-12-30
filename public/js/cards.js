// Crisp SVG playing card renderer with custom Vietnamese highland brocade card back
(function () {
  const SUIT_META = {
    spades: { symbol: '♠', name: 'Bích', color: '#1b2226' },
    clubs: { symbol: '♣', name: 'Chuồn', color: '#1b2226' },
    diamonds: { symbol: '♦', name: 'Rô', color: '#c4322a' },
    hearts: { symbol: '♥', name: 'Cơ', color: '#c4322a' }
  };

  const COURT_EMBLEM = {
    J: '🗡️',
    Q: '🌺',
    K: '👑',
    A: null
  };

  function suitPath(suit, size) {
    // Crisp unicode vector rendering ensures sharp edges across DPRs
    const s = SUIT_META[suit];
    return `<text x="50" y="79" text-anchor="middle" font-size="${size}" font-family="Georgia, 'Times New Roman', serif" fill="${s.color}">${s.symbol}</text>`;
  }

  function renderCardFace(card, sizeClass = '') {
    if (!card) return renderCardBack(sizeClass);
    const meta = SUIT_META[card.suit] || SUIT_META.spades;
    const isTen = card.label === '10';
    const isFace = ['J', 'Q', 'K'].includes(card.label);
    const isAce = card.label === 'A';
    const cornerSize = isTen ? 22 : 25;

    let centerGraphic = '';
    if (isAce) {
      centerGraphic = `
        <circle cx="50" cy="74" r="24" fill="none" stroke="${meta.color}" stroke-opacity="0.22" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="50" y="89" text-anchor="middle" font-size="48" font-family="Georgia, serif" fill="${meta.color}">${meta.symbol}</text>
      `;
    } else if (isFace) {
      centerGraphic = `
        <rect x="20" y="34" width="60" height="74" rx="7" fill="${meta.color}" fill-opacity="0.06" stroke="${meta.color}" stroke-opacity="0.32" stroke-width="1.5"/>
        <text x="50" y="70" text-anchor="middle" font-size="34" font-weight="800" font-family="'Playfair Display', Georgia, serif" fill="${meta.color}">${card.label}</text>
        <text x="50" y="96" text-anchor="middle" font-size="22" font-family="Georgia, serif" fill="${meta.color}">${meta.symbol}</text>
        <text x="50" y="49" text-anchor="middle" font-size="14" fill="${meta.color}" fill-opacity="0.8">${COURT_EMBLEM[card.label]}</text>
      `;
    } else {
      centerGraphic = suitPath(card.suit, 46);
    }

    return `
      <div class="pcard ${sizeClass}" data-card-id="${card.id}" aria-label="${card.label} ${meta.name}">
        <svg viewBox="0 0 100 142" xmlns="http://www.w3.org/2000/svg">
          <rect x="1.5" y="1.5" width="97" height="139" rx="8" fill="#fdf8ee" stroke="#d8c9ab" stroke-width="2"/>
          <rect x="6" y="6" width="88" height="130" rx="5.5" fill="none" stroke="#e8dcc4" stroke-width="1"/>
          <!-- Top-left corner -->
          <text x="${isTen ? 16 : 16}" y="26" text-anchor="middle" font-size="${cornerSize}" font-weight="800" font-family="'Be Vietnam Pro', Arial, sans-serif" fill="${meta.color}">${card.label}</text>
          <text x="16" y="45" text-anchor="middle" font-size="19" font-family="Georgia, serif" fill="${meta.color}">${meta.symbol}</text>
          <!-- Center -->
          ${centerGraphic}
          <!-- Bottom-right corner rotated -->
          <g transform="rotate(180 50 71)">
            <text x="16" y="26" text-anchor="middle" font-size="${cornerSize}" font-weight="800" font-family="'Be Vietnam Pro', Arial, sans-serif" fill="${meta.color}">${card.label}</text>
            <text x="16" y="45" text-anchor="middle" font-size="19" font-family="Georgia, serif" fill="${meta.color}">${meta.symbol}</text>
          </g>
        </svg>
      </div>
    `;
  }

  function renderCardBack(sizeClass = '') {
    return `
      <div class="pcard back ${sizeClass}" aria-label="Bài úp">
        <svg viewBox="0 0 100 142" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="bkGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#9e392d"/>
              <stop offset="50%" stop-color="#6b2320"/>
              <stop offset="100%" stop-color="#2c3e44"/>
            </linearGradient>
          </defs>
          <rect x="1.5" y="1.5" width="97" height="139" rx="8" fill="#fdf6e7" stroke="#c89643" stroke-width="2"/>
          <rect x="7" y="7" width="86" height="128" rx="5" fill="url(#bkGrad)"/>
          <rect x="12" y="12" width="76" height="118" rx="3" fill="none" stroke="#f0c168" stroke-width="1.3" stroke-opacity="0.7"/>
          <!-- Brocade diamond lattice -->
          <g stroke="#f4ca76" stroke-opacity="0.45" stroke-width="1.2" fill="none">
            <polygon points="50,24 78,71 50,118 22,71"/>
            <polygon points="50,36 69,71 50,106 31,71"/>
            <line x1="22" y1="24" x2="78" y2="24"/>
            <line x1="22" y1="118" x2="78" y2="118"/>
          </g>
          <!-- Center highland star -->
          <polygon points="50,55 56,67 68,71 56,75 50,87 44,75 32,71 44,67" fill="#f3c569"/>
          <circle cx="50" cy="71" r="4.5" fill="#6b2320"/>
        </svg>
      </div>
    `;
  }

  function renderCardMini(card) {
    if (!card) return renderCardBack('mini');
    const meta = SUIT_META[card.suit] || SUIT_META.spades;
    return `<div class="pcard mini" style="color:${meta.color}" aria-label="${card.label} ${meta.name}"><b>${card.label}</b><i>${meta.symbol}</i></div>`;
  }

  function formatCardShort(card) {
    if (!card) return '';
    const s = SUIT_META[card.suit];
    return `${card.label}${s ? s.symbol : ''}`;
  }

  window.CardUI = {
    SUIT_META,
    renderCardFace,
    renderCardBack,
    renderCardMini,
    formatCardShort
  };
})();
