// Sắt Tê Cao Nguyên — Client App
(function () {
  const socket = io();

  const AVATARS = ['⛰️', '🧣', '🎶', '🌸', '🪵', '🌾', '🔥', '🍶', '🦅', '🌿', '🎴', '🏮'];

  // Client state
  const state = {
    name: localStorage.getItem('satte_name') || '',
    avatar: localStorage.getItem('satte_avatar') || '⛰️',
    bg: localStorage.getItem('satte_bg') || 'highland',
    soloCount: 4,
    soloLevel: 'medium',
    soloBet: 100,
    room: null,
    selectedCardId: null,
    turnTickTimer: null,
    lastTurnNotifyKey: null,
    lastToastTimer: null,
    lastResultIdShown: null,
    flights: new Map(),
    zaps: new Map(),
    shownPlays: new Set()
  };

  // Thời gian hiệu ứng đánh bài (ms): tăng lên nếu muốn chậm hơn
  const FLIGHT_MS = 1200;
  // Sét đánh bài úp: cộng với FLIGHT_MS phải ngắn hơn pauseMs trong server.js
  const ZAP_MS = 1300;
  // Xổ bài: nghỉ trước lá đầu và khoảng cách giữa hai người (ms)
  const REVEAL_START_MS = 500;
  const REVEAL_STEP_MS = 1000;
  // Chia bài đầu ván (ms)
  const DEAL_MS = 1800;
  const DEAL_FLY_MS = 350;

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  // ==================== INIT ====================
  function init() {
    applyBackground(state.bg);
    updateSoundIcon();

    // Name & avatar
    if (!state.name) {
      state.name = `Khách ${Math.floor(100 + Math.random() * 899)}`;
    }
    $('playerNameInput').value = state.name;
    $('avatarSelectedBtn').textContent = state.avatar;
    buildAvatarPicker();

    bindLobbyEvents();
    bindWaitingEvents();
    bindGameEvents();
    bindGlobalEvents();
    bindSocketEvents();

    // Auto-fill invite code from URL ?room=XXXXX
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode) {
      switchLobbyTab('multi');
      $('joinCodeInput').value = inviteCode.toUpperCase().slice(0, 6);
      showToast(`Đã điền mã bàn mời: ${inviteCode.toUpperCase()}. Bấm "Vào Bàn"!`);
    }

    window.addEventListener('resize', () => {
      if (!$('resultModal').classList.contains('hidden')) placeResult();
    });

    // Smooth turn countdown ring ticker
    state.turnTickTimer = setInterval(updateTurnRings, 200);
  }

  function applyBackground(bg) {
    state.bg = bg === 'reference' ? 'reference' : 'highland';
    document.body.classList.remove('bg-highland', 'bg-reference');
    document.body.classList.add(state.bg === 'reference' ? 'bg-reference' : 'bg-highland');
    $('bgLabel').textContent = state.bg === 'reference' ? 'Ảnh gốc' : 'Tranh';
    localStorage.setItem('satte_bg', state.bg);
  }

  function updateSoundIcon() {
    $('soundIcon').textContent = window.SoundFX.isMuted() ? '🔇' : '🔊';
  }

  function showToast(msg, duration = 2600) {
    const el = $('globalToast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(state.lastToastTimer);
    state.lastToastTimer = setTimeout(() => el.classList.add('hidden'), duration);
  }

  function showView(viewId) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    $(viewId).classList.add('active');
  }

  function getProfile() {
    const name = $('playerNameInput').value.trim() || state.name || 'Khách Cao Nguyên';
    state.name = name.slice(0, 18);
    localStorage.setItem('satte_name', state.name);
    localStorage.setItem('satte_avatar', state.avatar);
    return { name: state.name, avatar: state.avatar };
  }

  function formatCoins(n) {
    return Number(n || 0).toLocaleString('vi-VN');
  }

  function buildAvatarPicker() {
    const wrap = $('avatarDropdown');
    wrap.innerHTML = AVATARS.map(
      (emoji) => `<button type="button" class="avatar-opt" data-emoji="${emoji}">${emoji}</button>`
    ).join('');
    wrap.addEventListener('click', (e) => {
      const btn = e.target.closest('.avatar-opt');
      if (!btn) return;
      state.avatar = btn.dataset.emoji;
      $('avatarSelectedBtn').textContent = state.avatar;
      localStorage.setItem('satte_avatar', state.avatar);
      wrap.classList.add('hidden');
      window.SoundFX.click();
    });
  }

  // ==================== GLOBAL EVENTS ====================
  function bindGlobalEvents() {
    $('btnToggleBg').addEventListener('click', () => {
      applyBackground(state.bg === 'highland' ? 'reference' : 'highland');
      window.SoundFX.click();
    });

    $('btnToggleSound').addEventListener('click', () => {
      window.SoundFX.toggleMute();
      updateSoundIcon();
      window.SoundFX.click();
    });

    $('btnOpenRules').addEventListener('click', () => {
      $('rulesModal').classList.remove('hidden');
      window.SoundFX.click();
    });

    // Chọn style bài (chỉ đổi trên máy người chơi)
    const renderDeckList = () => {
      const list = $('deckList');
      list.textContent = '';
      window.CardUI.getDecks().forEach((deck) => {
        const btn = document.createElement('button');
        const active = deck.id === window.CardUI.getDeckId();
        btn.className = active ? 'btn-primary' : 'btn-secondary';
        btn.setAttribute('aria-pressed', String(active));
        btn.textContent = deck.name;
        btn.addEventListener('click', () => window.CardUI.setDeck(deck.id));
        list.appendChild(btn);
      });
      const preview = document.createElement('div');
      preview.className = 'deck-preview';
      preview.innerHTML = [['A', 'spades'], ['K', 'hearts'], ['2', 'diamonds']]
        .map(([label, suit]) => window.CardUI.renderCardFace({ id: `${label}_${suit}`, label, suit }))
        .join('') + window.CardUI.renderCardBack();
      list.appendChild(preview);
    };
    $('btnOpenDeck').addEventListener('click', () => {
      renderDeckList();
      $('deckModal').classList.remove('hidden');
      window.CardUI.loadDecks(); // lấy bộ Admin mới phát hành
    });
    $('btnCloseDeck').addEventListener('click', () => $('deckModal').classList.add('hidden'));
    $('deckModal').addEventListener('click', (e) => {
      if (e.target === $('deckModal')) $('deckModal').classList.add('hidden');
    });
    document.addEventListener('deckchange', () => {
      renderDeckList();
      if (state.room && $('viewGame').classList.contains('active')) renderGameRoom(state.room);
    });

    $('btnCloseRules').addEventListener('click', () => {
      $('rulesModal').classList.add('hidden');
      window.SoundFX.click();
    });

    $('rulesModal').addEventListener('click', (e) => {
      if (e.target === $('rulesModal')) $('rulesModal').classList.add('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.avatar-picker-wrap')) {
        $('avatarDropdown').classList.add('hidden');
      }
    });
  }

  // ==================== LOBBY ====================
  function switchLobbyTab(tab) {
    const isSolo = tab === 'solo';
    $('tabSolo').classList.toggle('active', isSolo);
    $('tabMulti').classList.toggle('active', !isSolo);
    $('panelSolo').classList.toggle('active', isSolo);
    $('panelMulti').classList.toggle('active', !isSolo);
    $('lobbyError').classList.add('hidden');
  }

  function showLobbyError(msg) {
    const el = $('lobbyError');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function bindPillGroup(groupId, onSelect) {
    const group = $(groupId);
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill');
      if (!btn) return;
      group.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      window.SoundFX.click();
      onSelect(btn.dataset.val);
    });
  }

  function bindLobbyEvents() {
    $('avatarSelectedBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      $('avatarDropdown').classList.toggle('hidden');
      window.SoundFX.click();
    });

    $('playerNameInput').addEventListener('change', () => {
      getProfile();
    });

    $('tabSolo').addEventListener('click', () => {
      switchLobbyTab('solo');
      window.SoundFX.click();
    });
    $('tabMulti').addEventListener('click', () => {
      switchLobbyTab('multi');
      window.SoundFX.click();
    });

    bindPillGroup('soloCountGroup', (val) => { state.soloCount = Number(val); });
    bindPillGroup('soloLevelGroup', (val) => { state.soloLevel = val; });
    bindPillGroup('soloBetGroup', (val) => { state.soloBet = Number(val); });

    $('btnStartSolo').addEventListener('click', () => {
      window.SoundFX.click();
      $('lobbyError').classList.add('hidden');
      const profile = getProfile();
      socket.emit(
        'room:create_solo',
        {
          ...profile,
          maxPlayers: state.soloCount,
          botLevel: state.soloLevel,
          bet: state.soloBet
        },
        (res) => {
          if (!res?.ok) showLobbyError(res?.error || 'Không thể tạo bàn chơi.');
        }
      );
    });

    $('btnCreateRoom').addEventListener('click', () => {
      window.SoundFX.click();
      $('lobbyError').classList.add('hidden');
      const profile = getProfile();
      socket.emit(
        'room:create',
        {
          ...profile,
          maxPlayers: Number($('multiMaxPlayers').value),
          bet: Number($('multiBet').value),
          isPublic: $('multiPublic').checked
        },
        (res) => {
          if (!res?.ok) showLobbyError(res?.error || 'Không thể tạo bàn mới.');
        }
      );
    });

    $('btnJoinCode').addEventListener('click', () => {
      window.SoundFX.click();
      const code = $('joinCodeInput').value.trim().toUpperCase();
      if (!code) {
        showLobbyError('Vui lòng nhập mã bàn.');
        return;
      }
      joinRoomByCode(code);
    });

    $('joinCodeInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('btnJoinCode').click();
    });
  }

  function joinRoomByCode(code) {
    $('lobbyError').classList.add('hidden');
    const profile = getProfile();
    socket.emit('room:join', { ...profile, code }, (res) => {
      if (!res?.ok) {
        showLobbyError(res?.error || 'Không thể vào bàn.');
      }
    });
  }

  function renderOpenRooms(list) {
    $('openRoomsCount').textContent = list.length;
    const container = $('openRoomsList');
    if (!list.length) {
      container.innerHTML = `<div class="empty-rooms">Chưa có bàn công khai nào đang chờ. Hãy tạo bàn đầu tiên!</div>`;
      return;
    }
    container.innerHTML = list
      .map(
        (r) => `
        <div class="room-row">
          <div class="room-row-info">
            <strong>Bàn ${escapeHtml(r.code)} · ${escapeHtml(r.hostName)}</strong>
            <span class="room-row-sub">${r.playerCount}/${r.maxPlayers} người · Cược ${formatCoins(r.bet)} Xu</span>
          </div>
          <button class="btn-secondary-sm" data-join="${escapeHtml(r.code)}">Vào</button>
        </div>`
      )
      .join('');
    container.querySelectorAll('[data-join]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.SoundFX.click();
        joinRoomByCode(btn.dataset.join);
      });
    });
  }

  // ==================== WAITING ROOM ====================
  function bindWaitingEvents() {
    $('btnCopyCode').addEventListener('click', () => {
      if (!state.room) return;
      copyText(state.room.code, `Đã sao chép mã bàn: ${state.room.code}`);
    });

    $('btnCopyLink').addEventListener('click', () => {
      if (!state.room) return;
      const url = `${window.location.origin}?room=${state.room.code}`;
      copyText(url, 'Đã sao chép link mời bạn bè!');
    });

    $('btnAddBot').addEventListener('click', () => {
      window.SoundFX.click();
      socket.emit('room:add_bot', {}, (res) => {
        if (!res?.ok && res?.error) showToast(res.error);
      });
    });

    $('btnStartGame').addEventListener('click', () => {
      window.SoundFX.click();
      socket.emit('game:start', {}, (res) => {
        if (!res?.ok && res?.error) showToast(res.error);
      });
    });

    $('waitBetSelect').addEventListener('change', (e) => {
      socket.emit('room:update_settings', { bet: Number(e.target.value) });
    });

    $('waitBotLevelSelect').addEventListener('change', (e) => {
      socket.emit('room:update_settings', { botLevel: e.target.value });
    });

    $('btnLeaveWaiting').addEventListener('click', leaveCurrentRoom);

    const sendWaitChat = () => {
      const input = $('waitChatInput');
      const text = input.value.trim();
      if (!text) return;
      socket.emit('room:chat', { text });
      input.value = '';
    };
    $('btnWaitChatSend').addEventListener('click', sendWaitChat);
    $('waitChatInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendWaitChat();
    });
  }

  function renderWaitingRoom(room) {
    $('waitRoomCode').textContent = room.code;
    $('waitRoomMeta').textContent = `Cược ${formatCoins(room.bet)} Xu · ${room.members.length}/${room.maxPlayers} người`;

    const isHost = room.hostId === room.myPlayerId;
    const grid = $('waitSeatsGrid');
    const slots = [];

    for (let i = 0; i < room.maxPlayers; i++) {
      const m = room.members[i];
      if (m) {
        const tag = m.isHost ? 'Chủ bàn' : m.isBot ? `Máy (${labelBotLevel(m.botLevel)})` : 'Người chơi';
        const removeBtn =
          isHost && m.isBot
            ? `<button class="wait-remove-bot" data-remove-bot="${m.id}" title="Gỡ máy">✕</button>`
            : '';
        slots.push(`
          <div class="wait-seat">
            ${removeBtn}
            <div class="wait-seat-avatar">${escapeHtml(m.avatar)}</div>
            <div class="wait-seat-name">${escapeHtml(m.name)}</div>
            <div class="wait-seat-tag">${tag} · ${formatCoins(m.coins)} Xu</div>
          </div>
        `);
      } else {
        slots.push(`<div class="wait-seat empty">Ghế trống</div>`);
      }
    }
    grid.innerHTML = slots.join('');
    grid.querySelectorAll('[data-remove-bot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        socket.emit('room:remove_bot', { botId: btn.dataset.removeBot });
      });
    });

    $('waitHostControls').classList.toggle('hidden', !isHost);
    $('waitGuestHint').classList.toggle('hidden', isHost);
    if (isHost) {
      $('waitBetSelect').value = String(room.bet);
      $('waitBotLevelSelect').value = room.botLevel || 'medium';
      $('btnAddBot').disabled = room.members.length >= room.maxPlayers;
      $('btnStartGame').disabled = room.members.length < 2;
    }

    renderChatLists(room.chat || []);
  }

  function labelBotLevel(lvl) {
    if (lvl === 'easy') return 'Dễ';
    if (lvl === 'hard') return 'Cao thủ';
    return 'Vừa';
  }

  // ==================== GAME TABLE ====================
  function bindGameEvents() {
    $('btnLeaveGame').addEventListener('click', leaveCurrentRoom);
    $('btnHudCopy').addEventListener('click', () => {
      if (!state.room) return;
      const url = `${window.location.origin}?room=${state.room.code}`;
      copyText(url, 'Đã sao chép link mời bạn bè!');
    });

    $('btnPlayCard').addEventListener('click', () => submitSelectedAction('play'));
    $('btnFoldCard').addEventListener('click', () => submitSelectedAction('fold'));

    $('btnToggleChat').addEventListener('click', () => {
      $('chatDrawer').classList.toggle('hidden');
      $('chatUnreadDot').classList.add('hidden');
      window.SoundFX.click();
    });
    $('btnCloseChat').addEventListener('click', () => {
      $('chatDrawer').classList.add('hidden');
    });

    $('quickEmotes').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-msg]');
      if (!btn) return;
      socket.emit('room:chat', { text: btn.dataset.msg, isEmote: true });
      window.SoundFX.click();
    });

    $('gameChatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('gameChatInput');
      const text = input.value.trim();
      if (!text) return;
      socket.emit('room:chat', { text });
      input.value = '';
    });

    $('btnResultLeave').addEventListener('click', () => {
      $('resultModal').classList.add('hidden');
      leaveCurrentRoom();
    });

    $('btnResultNext').addEventListener('click', () => {
      window.SoundFX.click();
      socket.emit('game:start', {}, (res) => {
        if (res?.ok) $('resultModal').classList.add('hidden');
        else if (res?.error) showToast(res.error);
      });
    });
  }

  function leaveCurrentRoom() {
    window.SoundFX.click();
    $('resultModal').classList.add('hidden');
    $('chatDrawer').classList.add('hidden');
    socket.emit('room:leave', () => {
      state.room = null;
      state.selectedCardId = null;
      state.lastResultIdShown = null;
      showView('viewLobby');
    });
  }

  function submitSelectedAction(actionType) {
    if (!state.selectedCardId || !state.room?.game) return;
    socket.emit(
      'game:action',
      { actionType, cardId: state.selectedCardId },
      (res) => {
        if (!res?.ok) {
          if (res?.error) showToast(res.error);
          return;
        }
        state.selectedCardId = null;
      }
    );
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg),
        () => showToast(`Mã: ${text}`)
      );
    } else {
      showToast(`Mã: ${text}`);
    }
  }

  // ==================== SEAT POSITIONS AROUND OVAL TABLE ====================
  function getSeatPositions(count) {
    // Index 0 luôn là chính mình ở đáy bàn (giữa)
    const layouts = {
      2: [
        { x: 50, y: 94 },
        { x: 50, y: 6 }
      ],
      3: [
        { x: 50, y: 94 },
        { x: 85, y: 24 },
        { x: 15, y: 24 }
      ],
      4: [
        { x: 50, y: 94 },
        { x: 93, y: 47 },
        { x: 50, y: 6 },
        { x: 7, y: 47 }
      ],
      5: [
        { x: 50, y: 94 },
        { x: 93, y: 50 },
        { x: 74, y: 9 },
        { x: 26, y: 9 },
        { x: 7, y: 50 }
      ],
      6: [
        { x: 50, y: 94 },
        { x: 93, y: 52 },
        { x: 86, y: 18 },
        { x: 50, y: 5 },
        { x: 14, y: 18 },
        { x: 7, y: 52 }
      ]
    };
    const list = layouts[count] || layouts[4];
    const wide = window.innerWidth >= 900;
    // Màn rộng: ghế dưới hai bên hạ thấp hơn; màn hẹp: nâng lên để chừa chỗ cho ghế của mình
    return list.map((p) => {
      if (p.y < 30 || p.y > 80) return p;
      return { x: p.x, y: wide ? p.y + (count === 6 ? 9 : 5) : p.y + (count === 6 ? 6 : count === 4 ? -3 : 0) };
    });
  }

  function renderGameRoom(room) {
    const g = room.game;
    if (!g) return;

    $('hudModeBadge').textContent = room.mode === 'solo' ? 'Đấu Máy' : 'Bàn';
    $('hudRoomCode').textContent = room.code;
    $('btnHudCopy').classList.toggle('hidden', room.mode === 'solo');

    // Round & phase HUD
    $('hudRoundPill').textContent = `Vòng ${Math.min(g.round, 6)}/6`;
    let phaseLabel = 'Lấy Tồn';
    if (g.phase === 'chung') phaseLabel = 'Chưng Bài';
    else if (g.phase === 'showdown') phaseLabel = 'Xổ Bài';
    else if (g.phase === 'ended') phaseLabel = 'Kết Thúc';
    $('hudPhasePill').textContent = phaseLabel;
    $('hudBetPill').textContent = `${formatCoins(g.bet)} Xu`;

    // Center suit / target card banner
    const suitBanner = $('centerSuitBanner');
    if (g.phase === 'playing' && g.highestPlay?.card) {
      const m = window.CardUI.SUIT_META[g.highestPlay.card.suit];
      const cls = g.highestPlay.card.suit === 'hearts' || g.highestPlay.card.suit === 'diamonds' ? 'suit-red' : 'suit-black';
      $('centerSuitLabel').innerHTML = `Cần bắt cao hơn:`;
      $('centerTargetCard').innerHTML = `<span class="${cls}">${g.highestPlay.card.label}${m.symbol}</span>`;
      suitBanner.classList.remove('hidden');
    } else if (g.chungCard && g.chungLeaderId === room.myPlayerId) {
      const m = window.CardUI.SUIT_META[g.chungCard.suit];
      const cls = g.chungCard.suit === 'hearts' || g.chungCard.suit === 'diamonds' ? 'suit-red' : 'suit-black';
      $('centerSuitLabel').innerHTML = `Lá Chưng:`;
      $('centerTargetCard').innerHTML = `<span class="${cls}">${g.chungCard.label}${m.symbol}</span>`;
      suitBanner.classList.remove('hidden');
    } else {
      suitBanner.classList.add('hidden');
    }

    // Seats rotated so viewer is at bottom index 0
    renderSeats(room);

    // My hand & action buttons
    renderMyHandAndControls(room);

    // Mini action log
    const logBox = $('miniLogBox');
    logBox.innerHTML = (g.actionLog || [])
      .slice(-4)
      .map((item) => `<div class="mini-log-line">${escapeHtml(item.message)}</div>`)
      .join('');

    // Chat
    renderChatLists(room.chat || []);

    // Quyền chủ bàn có thể đổi khi đang mở bảng kết quả
    const amHost = room.hostId === room.myPlayerId;
    $('btnResultNext').classList.toggle('hidden', !amHost);
    $('resultWaitHost').classList.toggle('hidden', amHost);

    // Result modal
    if (g.phase === 'ended' && g.result) {
      const resultKey = `${room.code}_${room.roundCount}_${g.result.winnerId}`;
      if (state.lastResultIdShown !== resultKey) {
        state.lastResultIdShown = resultKey;
        // Slight delay on showdown/tung so player appreciates the cards first
        // chờ thêm nếu còn đang đếm ngược
        const delay = g.revealedShowdown?.length ? revealTotal(room) + (state.sweep?.done ? 1800 : 5800) : g.result.type === 'instant_win' ? DEAL_MS + 800 : 1050;
        setTimeout(() => {
          if (state.room?.game?.phase === 'ended' && state.lastResultIdShown === resultKey) {
            renderResultModal(state.room);
          }
        }, delay);
      }
    } else {
      $('resultModal').classList.add('hidden');
    }
  }

  // Toàn bộ lá mỗi người đã đánh/úp trong ván, theo thứ tự vòng (trái -> phải)
  function renderSeatPlays(room, player) {
    const g = room.game;
    // Lá chưng (và lá cuối) vẫn là bài trên tay, không nằm trong dãy bài đã đánh
    const played = (player.playedHistory || []).filter(
      (h) => h.round < 5
    );
    const items = played.map((h) => {
      const classes = ['seat-play'];
      const key = `${room.code}_${room.roundCount}_${h.round}_${player.id}`;

      let beaten = false;
      if (!h.faceDown && h.round <= 4) {
        const keptTon = player.wonTricks.some((t) => t.round === h.round);
        const tp = (g.tablePlays || []).find((x) => x.playerId === player.id);
        const isTop = h.round === g.round && g.phase === 'playing' && tp?.isBest;
        if (isTop) classes.push('is-best');
        beaten = !keptTon && !isTop;
      }
      if (h.faceDown) classes.push('is-folded');

      // Vòng đã xong thì lá úp / bị bắt bị sét đánh rồi biến mất
      const done = g.players.some((x) => x.wonTricks.some((t) => t.round === h.round));
      let hide = '';
      if (done && (h.faceDown || beaten)) {
        const at = state.zaps.get(key);
        if (at && Date.now() - at >= ZAP_MS) return '';
        classes.push('is-zapped');
        if (at) hide = ' style="visibility:hidden"';
      }

      const face = h.card && !beaten && !h.faceDown ? window.CardUI.renderCardMini(h.card) : window.CardUI.renderCardBack('sm');
      const note = h.faceDown ? ' (úp)' : beaten ? ' (bị bắt)' : '';
      return `<div class="${classes.join(' ')}" data-fly="${key}"${hide} title="Vòng ${h.round}${note}">${face}</div>`;
    });

    return `<div class="seat-plays">${items.join('')}</div>`;
  }

  // Kéo lá chưng chỉ chạy một lần dù giao diện vẽ lại nhiều lần
  function revealDelay(room, playerId) {
    const at = startReveal(room);
    const turn = Math.max(0, revealOrder(room).indexOf(playerId));
    return `${(REVEAL_START_MS + turn * REVEAL_STEP_MS - (Date.now() - at)) / 1000}s`;
  }

  // Thứ tự xổ theo vòng đánh, bắt đầu từ người đi đầu vòng chưng
  function revealOrder(room) {
    const g = room.game;
    const n = g.players.length;
    const first = g.players.find((p) => p.id === g.chungLeaderId)?.seatIndex || 0;
    const turn = (x) => (x.seatIndex - first + n) % n;
    return [...(g.revealedShowdown || [])].sort((a, b) => turn(a) - turn(b)).map((x) => x.playerId);
  }

  // Thời điểm lá cuối cùng lật xong
  function revealTotal(room) {
    return REVEAL_START_MS + Math.max(0, revealOrder(room).length - 1) * REVEAL_STEP_MS + 600;
  }

  // Ghi giờ bắt đầu xổ; xổ xong thì vẽ lại để hiện người thắng
  function startReveal(room) {
    const key = `${room.code}_${room.roundCount}`;
    if (state.reveal?.key !== key) {
      state.reveal = { key, at: Date.now() };
      setTimeout(() => {
        if (state.reveal?.key === key && state.room?.game?.phase === 'ended') renderGameRoom(state.room);
      }, revealTotal(room) + 30);
    }
    return state.reveal.at;
  }

  // Còn đang xổ thì chưa được lộ người thắng và tiền thắng thua
  function revealing(room) {
    const g = room.game;
    if (g.phase !== 'ended' || !g.revealedShowdown?.length) return false;
    return Date.now() - startReveal(room) < revealTotal(room);
  }

  // Bài trên tay đối thủ: lá chưng ngửa che lá cuối, khi xổ thì kéo xuống
  function renderSeatHeld(room, playerId, side) {
    const g = room.game;
    const front = g.players.find((x) => x.id === playerId)?.chungShow;
    if (!front) return '';

    const shown = (g.revealedShowdown || []).find((x) => x.playerId === playerId);
    const last = shown?.card ? window.CardUI.renderCardMini(shown.card) : window.CardUI.renderCardBack('sm');
    const win = shown?.isWinner ? ' is-winner' : '';
    const text = shown?.isWinner ? '★ Thắng' : g.chungLeaderId === playerId ? 'Chưng ♛' : 'Chưng';
    const pull = shown ? ` pull" style="--delay:${revealDelay(room, playerId)}` : '';

    return `
      <div class="held-spot ${side}">
        <div class="held-stack${win}${pull}">
          <div class="held-back">${last}</div>
          <div class="held-front">${window.CardUI.renderCardMini(front)}</div>
          <span class="play-owner-tag">${text}</span>
        </div>
      </div>`;
  }

  // Chưng xong: gom bài về chỗ từng người rồi xổ (lá chưng + lá cuối)
  function showdownOf(room, playerId) {
    const g = room.game;
    if (g.phase !== 'ended') return null;
    const shown = (g.revealedShowdown || []).find((x) => x.playerId === playerId);
    const chung = g.players.find((x) => x.id === playerId)?.chungShow;
    return shown?.card && chung ? { chung, last: shown.card, winner: shown.isWinner } : null;
  }

  // Vòng chưng: chờ xem lá cuối vòng 4, cho lốc xoáy quét sạch bàn, rồi mới bày bài chưng
  function tableSwept(room) {
    const g = room.game;
    if (!(g.phase === 'chung' || (g.phase === 'ended' && g.revealedShowdown?.length))) return false;
    const key = `${room.code}_${room.roundCount}`;
    if (state.sweep?.key !== key) {
      state.sweep = { key, done: false };
      // Đợi lá đang bay đáp xuống rồi mới đếm ngược, tránh đè lên nhau
      const landing = Math.max(0, ...[...state.flights.values()].map((at) => at + FLIGHT_MS - Date.now()));
      setTimeout(() => countdown(key, 3), landing);
    }
    return state.sweep.done;
  }

  // "Chuẩn bị" 3-2-1 rồi mới quét bàn
  function countdown(key, n) {
    document.querySelector('.countdown')?.remove();
    if (state.sweep?.key !== key || !state.room?.game || !$('viewGame').classList.contains('active')) return;
    if (n === 0) return sweepTable(key);
    const el = document.createElement('div');
    el.className = 'countdown';
    $('centerBannerToast').classList.add('hidden'); // tránh đè chữ
    el.innerHTML = `<span>Chuẩn bị</span><b>${n}</b>`;
    const table = $('seatsContainer').getBoundingClientRect(); // đặt giữa bàn
    el.style.left = `${table.left + table.width / 2}px`;
    el.style.top = `${table.top + table.height / 2}px`;
    document.body.appendChild(el);
    window.SoundFX.click();
    setTimeout(() => countdown(key, n - 1), 1000);
  }

  function sweepTable(key) {
    if (state.sweep?.key !== key) return;
    const stage = $('seatsContainer').getBoundingClientRect();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const layer = document.createElement('div');
    layer.className = 'wind-layer';
    if (!still) {
      layer.innerHTML = Array.from({ length: 14 }, (_, i) =>
        `<i style="top:${stage.top + (stage.height * (i + 0.5)) / 14}px;animation-delay:${(i * 137) % 400}ms"></i>`).join('');
      document.querySelectorAll('#seatsContainer .seat-plays .pcard').forEach((card, n) => {
        const r = card.getBoundingClientRect();
        const ghost = card.cloneNode(true);
        ghost.style.cssText = `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0`;
        layer.appendChild(ghost);
        const away = window.innerWidth - r.left + 120; // bay hẳn ra khỏi mép phải
        const lift = ((n % 5) - 2) * 45;
        ghost.animate([
          { transform: 'none' },
          { transform: `translate(${away * 0.15}px, ${lift * 0.4}px) rotate(25deg)`, offset: 0.3 },
          { transform: `translate(${away}px, ${lift}px) rotate(${360 + lift}deg)` }
        ], { duration: 900, delay: (r.left / window.innerWidth) * 450, easing: 'ease-in', fill: 'both' });
      });
      document.body.appendChild(layer);
    }
    state.sweep.done = true;
    if (state.room?.game) renderGameRoom(state.room);
    setTimeout(() => layer.remove(), 1800);
  }

  // Bài chưng nằm đúng chỗ đánh bài của từng người; xổ thì lật thêm lá cuối
  function renderChungSpot(room, p, isSelf) {
    const g = room.game;
    if (p.eliminated || !p.chungShow) return '<div class="seat-plays"></div>';
    const s = showdownOf(room, p.id);
    // Lá chưng nằm lệch trái sẵn, lá cuối (úp) giấu phía sau; xổ chỉ việc kéo lá cuối ra
    const winner = s?.winner && !revealing(room);
    const leader = g.chungLeaderId === p.id;
    const classes = ['showdown'];
    if (s) classes.push('is-open');
    // Viền vàng đúng lá ăn: người chưng giữ được thì là lá chưng, cướp chưng thì là lá cuối
    if (winner) classes.push('is-winner', 'snatched');
    return `
      <div class="${classes.join(' ')}"${s ? ` style="--delay:${revealDelay(room, p.id)}"` : ''}>
        <div class="sd-card${leader ? ' is-leader-card' : ''}" data-fly="${room.code}_${room.roundCount}_chung_${p.id}">${window.CardUI.renderCardMini(p.chungShow)}</div>
        <div class="sd-last">
          <div class="sd-back">${window.CardUI.renderCardBack('table')}</div>
          ${s ? `<div class="sd-face">${window.CardUI.renderCardMini(s.last)}</div>` : ''}
        </div>
      </div>`;
  }

  const dealing = () => Boolean(state.deal) && Date.now() - state.deal.at < DEAL_MS;

  // Thời gian giữa hai lá khi chia lần lượt từng người
  const dealGap = (players) => (DEAL_MS - DEAL_FLY_MS - 100) / (6 * players);

  // Bài úp bay từ giữa bàn về từng người; bài của mình hiện dần trên tay
  function dealCards(room) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const g = room.game;
    const table = $('seatsContainer').getBoundingClientRect();
    const n = g.players.length;
    const mine = Math.max(0, g.players.findIndex((p) => p.id === room.myPlayerId));
    const cx = table.left + table.width / 2 - 24;
    const cy = table.top + table.height / 2 - 35;
    for (let i = 0; i < 6 * n; i++) {
      const offset = i % n;
      const player = g.players[(mine + offset) % n];
      const target = offset === 0
        ? $('myHandContainer')
        : document.querySelector(`.seat[data-player-id="${player.id}"] .seat-card`);
      if (!target) continue;
      const r = target.getBoundingClientRect();
      const ghost = document.createElement('div');
      ghost.className = 'deal-card';
      ghost.style.left = `${cx}px`;
      ghost.style.top = `${cy}px`;
      ghost.innerHTML = window.CardUI.renderCardBack('xs');
      document.body.appendChild(ghost);
      const x = r.left + r.width / 2 - 24 - cx;
      const y = r.top + r.height / 2 - 35 - cy;
      const delay = i * dealGap(n);
      ghost.animate([
        { transform: 'none', opacity: 1 },
        { transform: `translate(${x}px, ${y}px) rotate(360deg)`, opacity: 0.9 }
      ], { duration: DEAL_FLY_MS, delay, easing: 'ease-out', fill: 'both' });
      setTimeout(() => ghost.remove(), delay + DEAL_FLY_MS);
      if (i % n === 0) setTimeout(() => window.SoundFX.click(), delay);
    }
    // Chia xong thì vẽ lại để mở nút đánh bài
    setTimeout(() => {
      if (state.room?.game) renderGameRoom(state.room);
    }, DEAL_MS + 30);
  }

  // Huy hiệu thắng / thua vẽ bằng SVG
  function outcomeBanner(won) {
    const star = (x, y, size) =>
      `<path class="ob-star" transform="translate(${x} ${y}) scale(${size})" d="M0-10 2.5-2.5 10 0 2.5 2.5 0 10-2.5 2.5-10 0-2.5-2.5Z"/>`;
    // Thắng: vương miện và sao lấp lánh. Thua: mây mưa.
    const top = won
      ? `<path class="ob-emblem" d="M128 32 123 7 139 18 150 2 161 18 177 7 172 32Z"/>
         <circle class="ob-emblem" cx="123" cy="6" r="3.5"/><circle class="ob-emblem" cx="150" cy="3" r="3.5"/><circle class="ob-emblem" cx="177" cy="6" r="3.5"/>`
      : `<path class="ob-emblem" d="M133 24a10 10 0 0 1 2-20 15 15 0 0 1 28-1 11 11 0 0 1 3 21Z"/>
         <path class="ob-rain" d="M139 27l-3 7M151 27l-3 7M163 27l-3 7"/>`;
    const stars = won ? star(32, 22, 1) + star(266, 16, 0.8) + star(62, 8, 0.5) + star(238, 34, 0.5) : '';
    const fill = won ? ['#8a2a1c', '#4a120c'] : ['#3c4444', '#1d2323'];
    return `
      <div class="hand-outcome ${won ? 'win' : 'lose'}">
        <svg viewBox="0 0 300 112" role="img" aria-label="${won ? 'Thắng' : 'Thua'}">
          <defs>
            <linearGradient id="obFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="${fill[0]}"/><stop offset="1" stop-color="${fill[1]}"/>
            </linearGradient>
            <linearGradient id="obText" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="${won ? '#fff6c2' : '#dde3e3'}"/><stop offset="1" stop-color="${won ? '#f2a921' : '#848e8e'}"/>
            </linearGradient>
          </defs>
          <path class="ob-tail" d="M58 52H10l16 22-16 22h48ZM242 52h48l-16 22 16 22h-48Z"/>
          <rect class="ob-plate" x="44" y="38" width="212" height="68" rx="14" fill="url(#obFill)"/>
          <rect class="ob-inner" x="51" y="45" width="198" height="54" rx="9"/>
          <text class="ob-text" x="152" y="87" text-anchor="middle" fill="url(#obText)">${won ? 'THẮNG' : 'THUA'}</text>
          ${top}${stars}
        </svg>
      </div>`;
  }

  // Tổng kết nằm giữa bàn
  function placeResult() {
    const table = $('seatsContainer').getBoundingClientRect();
    const card = $('resultModal').querySelector('.result-card');
    card.style.left = `${table.left + table.width / 2}px`;
    card.style.top = `${table.top + table.height / 2}px`;
  }

  // Lá vừa đánh hiện to giữa bàn rồi thu nhỏ dần, bay về chỗ người đánh.
  // Cho bay trên một bản sao ngoài ghế: bàn vẽ lại giữa chừng cũng không làm đứt hiệu ứng.
  function flyCards(container) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const table = container.getBoundingClientRect();
    container.querySelectorAll('[data-fly]').forEach((el) => {
      // Lá úp hiện thẳng tại chỗ người đánh, không bay
      // Lá chưng cũng vậy
      if (el.classList.contains('is-folded') || el.classList.contains('sd-card')) return;
      const key = el.dataset.fly;
      if (!state.flights.has(key)) {
        state.flights.set(key, Date.now());
        launchCard(el, key, table);
      }
      // Giấu lá thật cho tới khi bản sao bay về đến nơi
      if (Date.now() - state.flights.get(key) < FLIGHT_MS) el.style.visibility = 'hidden';
    });
  }

  function launchCard(el, key, table) {
    const card = el.querySelector('.pcard');
    const r = card.getBoundingClientRect();
    if (!r.width) return;

    const ghost = card.cloneNode(true);
    ghost.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;z-index:65;pointer-events:none;transition:none`;
    document.body.appendChild(ghost);

    // Cỡ lá khi ở giữa bàn: khoảng 45% chiều cao bàn, tối đa 300px
    const bigHeight = Math.min(table.height * 0.45, window.innerWidth * 0.75, 300);
    const scale = Math.max(2, bigHeight / r.height);
    const dx = table.left + table.width / 2 - (r.left + r.width / 2);
    const dy = table.top + table.height / 2 - (r.top + r.height / 2);
    const middle = `translate(${dx}px, ${dy}px)`;

    const anim = ghost.animate([
      { transform: `${middle} scale(${scale * 0.6})`, opacity: 0, easing: 'ease-out' },
      { transform: `${middle} scale(${scale})`, opacity: 1, offset: 0.12 },
      { transform: `${middle} scale(${scale})`, opacity: 1, offset: 0.4, easing: 'ease-in-out' },
      { transform: 'none', opacity: 1 }
    ], { duration: FLIGHT_MS, fill: 'forwards' });

    anim.onfinish = () => {
      ghost.remove();
      document.querySelectorAll(`[data-fly="${CSS.escape(key)}"]`).forEach((real) => {
        real.style.visibility = '';
      });
    };
  }

  function zapCards(container) {
    const fresh = [...container.querySelectorAll('.seat-play.is-zapped')].filter((el) => !state.zaps.has(el.dataset.fly));
    if (!fresh.length || state.zapTimer) return;
    // Đợi lá cuối (đánh hoặc úp) về tới chỗ người chơi rồi mới sét đánh
    const landing = Math.max(0, ...[...state.flights.values()].map((at) => at + FLIGHT_MS - Date.now()));
    if (!state.zapReady) {
      state.zapTimer = setTimeout(() => {
        state.zapTimer = null;
        state.zapReady = true;
        if (state.room?.game) renderGameRoom(state.room);
        state.zapReady = false;
      }, Math.max(500, landing + 150));
      return;
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    fresh.forEach((el, i) => {
      state.zaps.set(el.dataset.fly, still ? 0 : Date.now());
      if (!still) strike(el.querySelector('.pcard'), (i % 5) * 60);
      el.style.visibility = 'hidden';
    });
    setTimeout(() => {
      if (state.room?.game) renderGameRoom(state.room);
    }, still ? 0 : ZAP_MS + 20);
  }

  // Các mảnh vỡ của một lá (toạ độ % trên lá) và hướng văng
  const SHARDS = [
    ['0 0,55% 0,45% 40%,0 30%', -1, -0.8], ['55% 0,100% 0,100% 35%,45% 40%', 1, -0.9],
    ['0 30%,45% 40%,35% 70%,0 65%', -1.2, 0.1], ['45% 40%,100% 35%,100% 68%,35% 70%', 1.2, 0],
    ['0 65%,35% 70%,50% 100%,0 100%', -0.8, 1], ['35% 70%,100% 68%,100% 100%,50% 100%', 0.9, 1.1]
  ];

  function strike(card, delay) {
    const r = card?.getBoundingClientRect();
    if (!r?.width) return;
    const layer = document.createElement('div');
    layer.className = 'zap-layer';
    document.body.appendChild(layer);

    const whole = card.cloneNode(true);
    whole.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;box-shadow:none`;
    layer.appendChild(whole);

    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const points = Array.from({ length: 7 }, (_, i) =>
      `${i === 6 ? x : x + (i % 2 ? 14 : -14) * (0.4 + Math.random())},${(y * i) / 6}`).join(' ');
    layer.insertAdjacentHTML('beforeend',
      `<svg class="zap-bolt"><polyline class="glow" points="${points}"/><polyline points="${points}"/></svg><i class="zap-flash" style="left:${x}px;top:${y}px"></i>`);
    const hit = { delay, duration: 260, fill: 'both' };
    layer.querySelector('.zap-bolt').animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }, { opacity: 0 }], hit);
    layer.querySelector('.zap-flash').animate([
      { opacity: 0, scale: 0.2 }, { opacity: 1, scale: 1, offset: 0.4 }, { opacity: 0, scale: 1.6 }
    ], hit);

    setTimeout(() => {
      whole.remove();
      for (const [shape, dx, dy] of SHARDS) {
        const shard = card.cloneNode(true);
        shard.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;box-shadow:none;clip-path:polygon(${shape})`;
        layer.appendChild(shard);
        shard.animate([
          { transform: 'none', opacity: 1, filter: 'brightness(2.4)' },
          { transform: `translate(${dx * r.width * 0.6}px, ${dy * r.height * 0.4 + 30}px) rotate(${dx * 55}deg) scale(0.6)`, opacity: 0, filter: 'brightness(0.6)' }
        ], { duration: 650, easing: 'ease-out', fill: 'both' });
      }
      window.SoundFX.foldCard();
    }, delay + 160);
    setTimeout(() => layer.remove(), delay + 900);
  }

  // Chữ báo vòng ở giữa bàn, mỗi vòng một lần
  function announceRound(room) {
    const g = room.game;
    if (g.phase !== 'playing' && !(g.phase === 'chung' && state.sweep?.done)) return;
    const key = `${room.code}_${room.roundCount}_${g.round}`;
    if (state.announced === key) return;
    state.announced = key;
    const wait = state.deal ? Math.max(0, state.deal.at + DEAL_MS - Date.now()) : 0;
    setTimeout(() => {
      if (state.announced !== key || !$('viewGame').classList.contains('active')) return;
      document.querySelector('.round-banner')?.remove();
      const el = document.createElement('div');
      el.className = 'round-banner';
      el.textContent = g.phase === 'chung' ? 'Vòng 5 · Chưng' : `Vòng ${g.round}`;
      const table = $('seatsContainer').getBoundingClientRect();
      el.style.left = `${table.left + table.width / 2}px`;
      el.style.top = `${table.top + table.height / 2}px`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1200);
    }, wait);
  }

  function renderSeats(room) {
    const g = room.game;
    const container = $('seatsContainer');
    const memberById = Object.fromEntries(room.members.map((m) => [m.id, m]));
    const myIdx = g.players.findIndex((p) => p.id === room.myPlayerId);
    const n = g.players.length;
    const positions = getSeatPositions(n);

    const html = [];
    for (let offset = 0; offset < n; offset++) {
      const pIdx = myIdx >= 0 ? (myIdx + offset) % n : offset;
      const p = g.players[pIdx];
      const member = memberById[p.id] || {};
      const pos = positions[offset];
      const isSelf = p.id === room.myPlayerId;
      const isTurn = g.currentPlayerId === p.id && g.phase !== 'ended';
      const isLeader = g.leaderIndex === p.seatIndex && g.phase !== 'ended';

      const swept = tableSwept(room);
      const classes = ['seat'];
      if (isSelf) classes.push('is-self');
      // Ghế hai bên neo vào mép để dãy bài không tràn màn hình
      if (pos.x < 20) classes.push('at-left');
      if (pos.x > 80) classes.push('at-right');
      // Neo ghế sát mép trên/dưới để lá bài không tràn khỏi bàn
      if (pos.y < 30) classes.push('at-top');
      if (pos.y > 80) classes.push('at-bottom');
      if (isTurn) classes.push('is-turn');
      if (isLeader) classes.push('is-leader');
      if (p.eliminated) classes.push('eliminated');

      const badges = [];
      if (p.eliminated) {
        badges.push(`<span class="badge-tung-out">GỤC TÙNG</span>`);
      } else if (p.wonTricks.length > 0) {
        badges.push(`<span class="badge-ton">★ ${p.wonTricks.length} Tồn</span>`);
      }
      if (!isSelf && !p.eliminated) {
        badges.push(`<span class="badge-cards">${p.cardCount} lá</span>`);
      }

      const ringSvg = isTurn
        ? `<svg class="turn-ring" viewBox="0 0 46 46"><circle cx="23" cy="23" r="21" data-turn-ring="1"></circle></svg>`
        : '';

      html.push(`
        <div class="${classes.join(' ')}" data-player-id="${p.id}" style="left:${pos.x}%; --y:${pos.y}%;">
          <div class="seat-card">
            <div class="seat-avatar">
              ${ringSvg}
              <span>${escapeHtml(p.avatar)}</span>
            </div>
            <div class="seat-info">
              <span class="seat-name">${isSelf ? 'Bạn' : escapeHtml(p.name)}</span>
              <span class="seat-coins">${formatCoins(member.coins - (revealing(room) ? g.result?.deltas?.[p.id]?.delta || 0 : 0))} Xu</span>
            </div>
          </div>
          ${swept ? renderChungSpot(room, p, isSelf) : renderSeatPlays(room, p)}
          ${swept || isSelf || g.phase === 'chung' ? '' : renderSeatHeld(room, p.id, pos.x === 50 ? 'to-down' : `${pos.x > 50 ? 'to-left' : 'to-right'}${pos.y < 30 ? ' low' : ''}`)}
          <div class="seat-badges">${badges.join('')}</div>
        </div>
      `);
    }
    container.innerHTML = html.join('');
    flyCards(container);
    zapCards(container);
    announceRound(room);
    updateTurnRings();
  }

  function updateTurnRings() {
    const g = state.room?.game;
    const ring = document.querySelector('[data-turn-ring="1"]');
    if (!ring || !g || !g.turnDeadline) return;
    const totalMs = (state.room.mode === 'solo' ? 45 : 25) * 1000;
    const remain = Math.max(0, g.turnDeadline - Date.now());
    const frac = Math.min(1, remain / totalMs);
    const circ = 2 * Math.PI * 21;
    ring.style.strokeDasharray = `${circ}`;
    ring.style.strokeDashoffset = `${circ * (1 - frac)}`;
    ring.style.stroke = remain < 6000 ? '#ff6955' : '#ffe19d';
  }

  function renderMyHandAndControls(room) {
    // Đang đếm ngược thì chưa cho chưng
    const counting = dealing() || (room.game.phase === 'chung' && !state.sweep?.done);
    $('actionButtons').style.visibility = counting ? 'hidden' : '';
    $('myHandContainer').style.pointerEvents = counting ? 'none' : '';
    const g = room.game;
    const me = g.players.find((p) => p.id === room.myPlayerId);
    const valid = g.validActions || { canPlay: [], canFold: [], mustLead: false };
    const isMyTurn = g.currentPlayerId === room.myPlayerId && g.phase !== 'ended' && g.phase !== 'showdown';

    // Notify sound once per new turn
    const turnKey = `${room.roundCount}_${g.round}_${g.turnCursor}_${g.currentPlayerId}`;
    if (isMyTurn && state.lastTurnNotifyKey !== turnKey) {
      state.lastTurnNotifyKey = turnKey;
      window.SoundFX.yourTurn();
    }

    // Clear invalid selection
    if (state.selectedCardId && (!me?.hand || !me.hand.some((c) => c.id === state.selectedCardId))) {
      state.selectedCardId = null;
    }

    // Prompt text
    const promptEl = $('turnPromptText');
    const btnsEl = $('actionButtons');
    const btnPlay = $('btnPlayCard');
    const btnFold = $('btnFoldCard');

    promptEl.classList.toggle('my-turn', isMyTurn);

    if (g.phase === 'ended') {
      promptEl.textContent = 'Ván bài đã kết thúc';
      btnsEl.classList.add('hidden');
    } else if (me?.eliminated) {
      promptEl.textContent = 'Bạn đã gục tùng — đang chờ xem kết quả vòng xổ...';
      btnsEl.classList.add('hidden');
    } else if (!isMyTurn) {
      const cur = g.players.find((p) => p.id === g.currentPlayerId);
      promptEl.textContent = cur ? `Đang chờ ${cur.name}...` : 'Đang chuyển vòng...';
      btnsEl.classList.add('hidden');
    } else {
      btnsEl.classList.remove('hidden');
      if (g.phase === 'chung') {
        if (valid.mustLead) {
          promptEl.textContent = 'Vòng 5 (Chưng): Chọn 1 lá để CHƯNG ngửa!';
          btnPlay.textContent = 'Chưng Bài';
          btnPlay.classList.remove('hidden');
          btnFold.classList.add('hidden');
        } else {
          promptEl.textContent = 'Vòng 5 (Chưng): Chọn 1 lá để chưng ngửa, giữ lá còn lại để Xổ!';
          btnPlay.classList.add('hidden');
          btnFold.classList.remove('hidden');
          btnFold.textContent = 'Chưng Bài';
        }
      } else {
        btnPlay.classList.remove('hidden');
        btnFold.classList.remove('hidden');
        btnPlay.textContent = valid.mustLead ? 'Đánh Ra' : 'Bắt Bài';
        btnFold.textContent = 'Úp Bài';
        if (valid.mustLead) {
          promptEl.textContent = `Bạn đi đầu vòng ${g.round} — chọn 1 lá để đánh!`;
          btnFold.classList.add('hidden');
        } else if (valid.canPlay.length > 0) {
          promptEl.textContent = `Chọn lá xanh để Bắt bài, hoặc Úp 1 lá bất kỳ`;
        } else {
          promptEl.textContent = `Không có lá bắt được — hãy chọn 1 lá để Úp (thiệp)!`;
        }
      }

      // Enable/disable according to selected card
      const sel = state.selectedCardId;
      btnPlay.disabled = !(sel && valid.canPlay.includes(sel));
      btnFold.disabled = !(sel && valid.canFold.includes(sel));
    }

    // Render hand
    const handEl = $('myHandContainer');
    const hand = me?.hand || [];
    if (g.phase === 'ended' && state.outcomeKey === `${room.code}_${room.roundCount}`) {
      const won = g.result?.winnerId === room.myPlayerId;
      handEl.innerHTML = outcomeBanner(won);
      return;
    }
    if (showdownOf(room, room.myPlayerId)) {
      handEl.innerHTML = ''; // bài đã đưa về chỗ ngồi để xổ
      return;
    }
    if (me?.chungShow) {
      handEl.innerHTML = ''; // chưng xong thì ẩn bài trên tay, chờ xổ
      return;
    }
    handEl.innerHTML = hand
      .map((card, index) => {
        const isSelected = state.selectedCardId === card.id;
        const canBeatThis = isMyTurn && !valid.mustLead && g.phase === 'playing' && valid.canPlay.includes(card.id);
        const onlyFold = isMyTurn && g.phase === 'playing' && !valid.mustLead && !valid.canPlay.includes(card.id);

        const cls = ['hand-card-wrap'];
        if (isSelected) cls.push('selected');
        if (canBeatThis) cls.push('can-beat');
        if (onlyFold) cls.push('only-fold');
        if (!isMyTurn) cls.push('not-my-turn');

        const tag = canBeatThis ? `<span class="card-tag-pill beat">Bắt được</span>` : '';
        let style = '';
        if (dealing()) {
          const arrive = index * g.players.length * dealGap(g.players.length) + DEAL_FLY_MS;
          cls.push('dealt');
          style = ` style="animation-delay:${arrive - (Date.now() - state.deal.at)}ms"`;
        }
        return `<div${style} class="${cls.join(' ')}" data-card-id="${card.id}">${tag}${window.CardUI.renderCardFace(card)}</div>`;
      })
      .join('');

    handEl.querySelectorAll('.hand-card-wrap').forEach((wrap) => {
      wrap.addEventListener('click', () => {
        if (!isMyTurn) return;
        const cardId = wrap.dataset.cardId;
        window.SoundFX.click();

        state.selectedCardId = cardId;
        renderMyHandAndControls(room);
      });
    });
  }

  function renderResultModal(room) {
    const g = room.game;
    const res = g.result;
    if (!res) return;

    const iWon = res.winnerId === room.myPlayerId;
    if (iWon) window.SoundFX.win();
    else window.SoundFX.lose();

    $('resultPlayersList').innerHTML = res.playersReveal
      .map((p) => {
        const delta = res.deltas[p.id]?.delta || 0;
        return `
          <div class="result-line ${delta > 0 ? 'win' : 'lose'}">
            <span>${escapeHtml(p.name)}</span>
            <b>${delta > 0 ? '+' : ''}${formatCoins(delta)} Xu</b>
          </div>`;
      })
      .join('');

    const isHost = room.hostId === room.myPlayerId;
    $('btnResultNext').classList.toggle('hidden', !isHost);
    $('resultWaitHost').classList.toggle('hidden', isHost);

    $('resultModal').classList.remove('hidden');
    placeResult();
    state.outcomeKey = `${room.code}_${room.roundCount}`;
    renderMyHandAndControls(room);
  }

  function showCenterToast(msg, duration = 1400) {
    const el = $('centerBannerToast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), duration);
  }

  function spawnEmoteBubble(playerId, text) {
    const seat = document.querySelector(`.seat[data-player-id="${playerId}"]`);
    if (!seat) return;
    const bubble = document.createElement('div');
    bubble.className = 'emote-bubble';
    bubble.textContent = text;
    seat.appendChild(bubble);
    setTimeout(() => bubble.remove(), 2900);
  }

  function renderChatLists(messages) {
    const html = messages
      .map((m) =>
        m.system
          ? `<div class="chat-msg-item system">• ${escapeHtml(m.text)}</div>`
          : `<div class="chat-msg-item"><strong>${escapeHtml(m.name)}:</strong> ${escapeHtml(m.text)}</div>`
      )
      .join('');
    const wLog = $('waitChatLog');
    const gLog = $('gameChatLog');
    if (wLog) {
      wLog.innerHTML = html;
      wLog.scrollTop = wLog.scrollHeight;
    }
    if (gLog) {
      gLog.innerHTML = html;
      gLog.scrollTop = gLog.scrollHeight;
    }
  }

  // ==================== SOCKET EVENTS ====================
  function bindSocketEvents() {
    socket.on('lobby:rooms', (list) => {
      renderOpenRooms(list || []);
    });

    socket.on('room:state', (room) => {
      const prevPhase = state.room?.game?.phase;
      state.room = room;

      if (room.events && room.events.length) {
        processEvents(room.events);
      }

      if (room.status === 'waiting') {
        $('resultModal').classList.add('hidden');
        showView('viewWaiting');
        renderWaitingRoom(room);
      } else {
        showView('viewGame');
        renderGameRoom(room);
        if (state.deal?.pending) {
          state.deal.pending = false;
          dealCards(room);
        }
      }

    });

    socket.on('room:chat_msg', (msg) => {
      if (!state.room) return;
      state.room.chat = state.room.chat || [];
      state.room.chat.push(msg);
      renderChatLists(state.room.chat);

      if ($('chatDrawer').classList.contains('hidden') && !msg.system) {
        $('chatUnreadDot').classList.remove('hidden');
      }
      if (msg.playerId) {
        spawnEmoteBubble(msg.playerId, msg.text);
      }
    });

    // Socket tự nối lại với id mới -> phải xin vào lại bàn
    socket.on('connect', () => {
      if (!state.room?.myToken) return;
      socket.emit('room:join', { code: state.room.code, token: state.room.myToken }, (res) => {
        if (res?.ok) return;
        state.room = null;
        state.selectedCardId = null;
        $('resultModal').classList.add('hidden');
        showView('viewLobby');
        showToast('Bàn chơi không còn nữa.');
      });
    });

    socket.on('disconnect', () => {
      showToast('Mất kết nối máy chủ, đang thử kết nối lại...');
    });
  }

  function processEvents(events) {
    for (const ev of events) {
      if (ev.type === 'hand_started') {
        state.selectedCardId = null;
        state.lastResultIdShown = null;
        state.outcomeKey = null;
        state.deal = { at: Date.now(), pending: true };
        window.SoundFX.deal();
      } else if (ev.type === 'card_play') {
        if (ev.isBeat) window.SoundFX.beatCard();
        else window.SoundFX.playCard();
      } else if (ev.type === 'card_fold') {
        window.SoundFX.foldCard();
      } else if (ev.type === 'card_chung') {
        window.SoundFX.chung();
      } else if (ev.type === 'trick_won') {
        window.SoundFX.trickWon();
      } else if (ev.type === 'player_tung_out') {
        window.SoundFX.tungOut();
        showCenterToast(`${ev.name} GỤC TÙNG!`, 1450);
      } else if (ev.type === 'showdown_reveal') {
        // Mỗi người lật bài kêu một tiếng, xong hết mới báo kết quả
        const count = revealOrder(state.room).length;
        for (let i = 0; i < count; i++) {
          setTimeout(() => window.SoundFX.chung(), REVEAL_START_MS + i * REVEAL_STEP_MS);
        }
      }
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  init();
})();
