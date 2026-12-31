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

  // ===== Bộ bài Admin phát hành =====
  let deckData = { defaultStyleId: 'classic', styles: [{ id: 'classic', name: 'Cổ Điển', numberStyle: 'classic', cards: {} }] };
  let chosenId = null;
  try { chosenId = localStorage.getItem('satte_deck'); } catch (_) {}

  const currentDeck = () =>
    deckData.styles.find((s) => s.id === chosenId) ||
    deckData.styles.find((s) => s.id === deckData.defaultStyleId) ||
    deckData.styles[0];

  const changed = () => document.dispatchEvent(new Event('deckchange'));

  async function loadDecks() {
    try {
      const res = await fetch('/api/decks');
      if (!res.ok) return;
      const before = JSON.stringify(deckData);
      deckData = await res.json();
      if (JSON.stringify(deckData) !== before) changed();
    } catch (_) {} // giữ bài đang dùng nếu mất mạng
  }

  function setDeck(id) {
    chosenId = id;
    try { localStorage.setItem('satte_deck', id); } catch (_) {}
    changed();
  }

  // Chỉ nhận URL ảnh Cloudinary, thu nhỏ sẵn cho nhẹ
  function imageUrl(deck, key) {
    const url = deck.cards[key];
    if (typeof url !== 'string' || !/^https:\/\/res\.cloudinary\.com\/[^"'<>()\s]+$/.test(url)) return null;
    return url.replace('/image/upload/', '/image/upload/c_fill,w_312,h_450,f_auto,q_auto:best/');
  }

  const isNumber = (card) => !['J', 'Q', 'K', 'A'].includes(card.label); // gồm cả quân 2

  // Ảnh của một lá: J, Q, K, A có tranh riêng; 2–10 chỉ dùng nền chung num_*
  function faceArt(card) {
    const deck = currentDeck();
    if (!isNumber(card)) return { full: imageUrl(deck, `${card.label.toLowerCase()}_${card.suit}`) };
    if (deck.numberStyle !== 'own') return {};
    return { bg: imageUrl(deck, `num_${card.suit}`) || imageUrl(deck, 'num_all') };
  }

  const svgImage = (url) => `<image href="${url}" width="100" height="142" preserveAspectRatio="xMidYMid slice"/>`;

  function renderCardFace(card, sizeClass = '') {
    if (!card) return renderCardBack(sizeClass);
    const meta = SUIT_META[card.suit] || SUIT_META.spades;
    const isTen = card.label === '10';
    const isFace = ['J', 'Q', 'K'].includes(card.label);
    const isAce = card.label === 'A';
    const cornerSize = isTen ? 22 : 25;
    const art = faceArt(card);
    const deck = currentDeck();
    const moon = (isNumber(card) ? deck.numberStyle : deck.id) === 'moonlit';
    const color = moon ? (['hearts', 'diamonds'].includes(card.suit) ? '#ff8e7a' : '#dcebfa') : meta.color;

    if (art.bg) {
      // Admin tick "Nền đen": ♠♣ trắng, ♦♥ cam; ngược lại đen / đỏ. Không viền chữ.
      const red = card.suit === 'hearts' || card.suit === 'diamonds';
      const ink = deck.darkBg ? (red ? '#e8670c' : '#fff') : (red ? '#d8101f' : '#000');
      return `
      <div class="pcard ${sizeClass}" data-card-id="${card.id}" aria-label="${card.label} ${meta.name}">
        <svg viewBox="0 0 100 142" xmlns="http://www.w3.org/2000/svg">
          <rect width="100" height="142" fill="#fdf8ee"/>
          ${svgImage(art.bg)}
          <g fill="${ink}" text-anchor="middle" font-family="'Playfair Display', Georgia, serif" style="font-variant-numeric: lining-nums">
            <text x="12" y="19" font-size="${isTen ? 17 : 19}" font-weight="900">${card.label}</text>
            <text x="12" y="34" font-size="16">${meta.symbol}</text>
          </g>
        </svg>
      </div>`;
    }

    let centerGraphic = '';
    if (isAce) {
      centerGraphic = `
        <circle cx="50" cy="74" r="24" fill="none" stroke="${color}" stroke-opacity="0.22" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="50" y="89" text-anchor="middle" font-size="48" font-family="Georgia, serif" fill="${color}">${meta.symbol}</text>
      `;
    } else if (isFace) {
      centerGraphic = `
        <rect x="20" y="34" width="60" height="74" rx="7" fill="${color}" fill-opacity="0.06" stroke="${color}" stroke-opacity="0.32" stroke-width="1.5"/>
        <text x="50" y="70" text-anchor="middle" font-size="34" font-weight="800" font-family="'Playfair Display', Georgia, serif" fill="${color}">${card.label}</text>
        <text x="50" y="96" text-anchor="middle" font-size="22" font-family="Georgia, serif" fill="${color}">${meta.symbol}</text>
        <text x="50" y="49" text-anchor="middle" font-size="14" fill="${color}" fill-opacity="0.8">${COURT_EMBLEM[card.label]}</text>
      `;
    } else {
      centerGraphic = suitPath(card.suit, 46).replace(meta.color, color);
    }

    return `
      <div class="pcard ${sizeClass}" data-card-id="${card.id}" aria-label="${card.label} ${meta.name}">
        <svg viewBox="0 0 100 142" xmlns="http://www.w3.org/2000/svg">
          <rect x="1.5" y="1.5" width="97" height="139" rx="8" fill="${moon ? '#16233a' : '#fdf8ee'}" stroke="#d8c9ab" stroke-width="2"/>
          <rect x="6" y="6" width="88" height="130" rx="5.5" fill="none" stroke="${moon ? '#4b5f80' : '#e8dcc4'}" stroke-width="1"/>
          <!-- Top-left corner -->
          <text x="${isTen ? 16 : 16}" y="26" text-anchor="middle" font-size="${cornerSize}" font-weight="800" font-family="'Be Vietnam Pro', Arial, sans-serif" fill="${color}">${card.label}</text>
          <text x="16" y="45" text-anchor="middle" font-size="19" font-family="Georgia, serif" fill="${color}">${meta.symbol}</text>
          <!-- Center -->
          ${centerGraphic}
          <!-- Bottom-right corner rotated -->
          <g transform="rotate(180 50 71)">
            <text x="16" y="26" text-anchor="middle" font-size="${cornerSize}" font-weight="800" font-family="'Be Vietnam Pro', Arial, sans-serif" fill="${color}">${card.label}</text>
            <text x="16" y="45" text-anchor="middle" font-size="19" font-family="Georgia, serif" fill="${color}">${meta.symbol}</text>
          </g>
          ${art.full ? svgImage(art.full) : ''}
        </svg>
      </div>
    `;
  }

  function renderCardBack(sizeClass = '') {
    const back = imageUrl(currentDeck(), 'back');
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
          ${back ? svgImage(back) : ''}
        </svg>
      </div>
    `;
  }

  // Lá trên bàn vẽ y như lá trên tay (giống tiến lên), chỉ khác kích thước
  function renderCardMini(card) {
    return card ? renderCardFace(card, 'table') : renderCardBack('table');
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
    formatCardShort,
    loadDecks,
    setDeck,
    getDecks: () => deckData.styles,
    getDeckId: () => currentDeck().id
  };
  loadDecks();
})();
