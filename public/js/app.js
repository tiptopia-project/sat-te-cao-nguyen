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
    shownPlays: new Set()
  };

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
        const delay = g.revealedShowdown?.length ? (state.sweep?.done ? 3200 : 7200) : g.result.type === 'instant_win' ? 650 : 1050;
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

      let beaten = false;
      if (!h.faceDown && h.round <= 4) {
        const keptTon = player.wonTricks.some((t) => t.round === h.round);
        const tp = (g.tablePlays || []).find((x) => x.playerId === player.id);
        const isTop = h.round === g.round && g.phase === 'playing' && tp?.isBest;
        if (isTop) classes.push('is-best');
        beaten = !keptTon && !isTop;
      }
      if (h.faceDown) classes.push('is-folded');

      const key = `${room.code}_${room.roundCount}_${h.round}_${player.id}`;

      const face = h.card && !beaten && !h.faceDown ? window.CardUI.renderCardMini(h.card) : window.CardUI.renderCardBack('sm');
      const note = h.faceDown ? ' (úp)' : beaten ? ' (bị bắt)' : '';
      return `<div class="${classes.join(' ')}" data-fly="${key}" title="Vòng ${h.round}${note}">${face}</div>`;
    });

    return `<div class="seat-plays">${items.join('')}</div>`;
  }

  // Kéo lá chưng chỉ chạy một lần dù giao diện vẽ lại nhiều lần
  function revealDelay(room) {
    const key = `${room.code}_${room.roundCount}`;
    if (state.reveal?.key !== key) state.reveal = { key, at: Date.now() };
    return `${(500 - (Date.now() - state.reveal.at)) / 1000}s`;
  }

  // Bài trên tay đối thủ: lá chưng ngửa che lá cuối, khi xổ thì kéo xuống
  function renderSeatHeld(room, playerId, side) {
    const g = room.game;
    const front = g.players.find((x) => x.id === playerId)?.chungShow;
    if (!front) return '';

    const shown = (g.revealedShowdown || []).find((x) => x.playerId === playerId);
    const last = shown?.card ? window.CardUI.renderCardMini(shown.card) : window.CardUI.renderCardBack('sm');
    const win = shown?.isWinner ? (shown.isLeader ? ' is-winner hold' : ' is-winner') : '';
    const text = shown?.isWinner ? '★ Thắng' : g.chungLeaderId === playerId ? 'Chưng ♛' : 'Chưng';
    const pull = shown ? ` pull" style="--delay:${revealDelay(room)}` : '';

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
      countdown(key, 3);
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
    // Chưa xổ thì chỉ bày lá chưng, lá cuối vẫn ở trên tay
    const tag = s?.winner ? '★ Thắng' : g.chungLeaderId === p.id ? 'Chưng ♛' : 'Chưng';
    return `
      <div class="showdown${s?.winner ? ' is-winner' : ''}"${s ? ` style="--delay:${revealDelay(room)}"` : ''}>
        <div class="sd-card${s ? ' sd-chung' : ''}" data-fly="${room.code}_${room.roundCount}_chung_${p.id}">${window.CardUI.renderCardMini(p.chungShow)}<span class="sd-tag">${tag}</span></div>
        ${s ? `<div class="sd-last">${window.CardUI.renderCardMini(s.last)}</div>` : ''}
      </div>`;
  }

  // Bàn vẽ lại liên tục nên nhớ giờ bắt đầu để hiệu ứng chạy tiếp, không chạy lại từ đầu
  function flyCards(container) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const table = container.getBoundingClientRect();
    const cx = table.left + table.width / 2;
    const cy = table.top + table.height / 2;
    const duration = 1000;
    container.querySelectorAll('[data-fly]').forEach((el) => {
      const key = el.dataset.fly;
      if (!state.flights.has(key)) state.flights.set(key, Date.now());
      const elapsed = Date.now() - state.flights.get(key);
      if (elapsed >= duration) return;
      const seat = el.closest('.seat');
      const r = el.getBoundingClientRect();
      const from = seat.querySelector('.seat-card').getBoundingClientRect();
      const move = (x, y) => `translate(${x - r.left - r.width / 2}px, ${y - r.top - r.height / 2}px)`;
      const middle = `${move(cx, cy)} scale(1.35)`;
      seat.style.zIndex = 40;
      const anim = el.animate([
        { transform: `${move(from.left + from.width / 2, from.top + from.height / 2)} scale(0.4) rotate(-25deg)` },
        { transform: middle, offset: 0.4 },
        { transform: middle, offset: 0.65 },
        { transform: 'none' }
      ], { duration, easing: 'ease-in-out' });
      anim.currentTime = elapsed;
    });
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
              <span class="seat-coins">${formatCoins(member.coins)} Xu</span>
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
    const counting = room.game.phase === 'chung' && !state.sweep?.done;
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
    if (showdownOf(room, room.myPlayerId)) {
      handEl.innerHTML = ''; // bài đã đưa về chỗ ngồi để xổ
      return;
    }
    if (me?.chungShow) {
      handEl.innerHTML = ''; // chưng xong thì ẩn bài trên tay, chờ xổ
      return;
    }
    handEl.innerHTML = hand
      .map((card) => {
        const isSelected = state.selectedCardId === card.id;
        const canBeatThis = isMyTurn && !valid.mustLead && g.phase === 'playing' && valid.canPlay.includes(card.id);
        const onlyFold = isMyTurn && g.phase === 'playing' && !valid.mustLead && !valid.canPlay.includes(card.id);

        const cls = ['hand-card-wrap'];
        if (isSelected) cls.push('selected');
        if (canBeatThis) cls.push('can-beat');
        if (onlyFold) cls.push('only-fold');
        if (!isMyTurn) cls.push('not-my-turn');

        const tag = canBeatThis ? `<span class="card-tag-pill beat">Bắt được</span>` : '';
        return `<div class="${cls.join(' ')}" data-card-id="${card.id}">${tag}${window.CardUI.renderCardFace(card)}</div>`;
      })
      .join('');

    handEl.querySelectorAll('.hand-card-wrap').forEach((wrap) => {
      wrap.addEventListener('click', () => {
        if (!isMyTurn) return;
        const cardId = wrap.dataset.cardId;
        window.SoundFX.click();

        // Click lần 2 lên cùng lá -> tự đánh/úp nhanh cho sướng tay!
        if (state.selectedCardId === cardId) {
          if (valid.canPlay.includes(cardId)) {
            submitSelectedAction('play');
          } else if (valid.canFold.includes(cardId)) {
            submitSelectedAction('fold');
          }
          return;
        }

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

    const badgeMap = {
      instant_win: 'TỚI TRẮNG ×12',
      tung_win: 'THẮNG TÙNG ×8',
      snatch_win: 'CƯỚP CHƯNG',
      hold_win: 'GIỮ CHƯNG'
    };
    $('resultTypeBadge').textContent = badgeMap[res.type] || 'KẾT QUẢ';
    $('resultTitle').textContent = res.title;
    $('resultSubtitle').textContent = res.subtitle;

    const listEl = $('resultPlayersList');
    listEl.innerHTML = res.playersReveal
      .map((p) => {
        const d = res.deltas[p.id] || { delta: 0, reason: '' };
        const sign = d.delta >= 0 ? '+' : '';
        const deltaCls = d.delta >= 0 ? 'pos' : 'neg';
        return `
          <div class="result-player-row ${p.isWinner ? 'winner' : ''}">
            <div class="rp-avatar">${escapeHtml(p.avatar)}</div>
            <div class="rp-main">
              <div class="rp-name-row">
                <span>${p.isWinner ? '🏆 ' : ''}${escapeHtml(p.name)}</span>
                <span class="rp-reason">· ${escapeHtml(d.reason || '')}</span>
              </div>
            </div>
            <div class="rp-delta ${deltaCls}">${sign}${formatCoins(d.delta)} Xu</div>
          </div>
        `;
      })
      .join('');

    const isHost = room.hostId === room.myPlayerId;
    $('btnResultNext').classList.toggle('hidden', !isHost);
    $('resultWaitHost').classList.toggle('hidden', isHost);

    $('resultModal').classList.remove('hidden');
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
        window.SoundFX.chung();
        showCenterToast(ev.snatched ? 'CƯỚP CHƯNG THÀNH CÔNG!' : 'GIỮ CHƯNG THÀNH CÔNG!', 1600);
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
