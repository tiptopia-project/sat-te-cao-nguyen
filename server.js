'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const {
  createGameState,
  applyAction,
  advanceToNextRound,
  evaluateAfterRound4,
  executeShowdown,
  pickTimeoutAction,
  serializeForViewer
} = require('./src/gameEngine');
const { chooseBotAction } = require('./src/aiPlayer');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/decks', async (_req, res) => {
  try {
    res.json(await require('./src/decks').getDecks());
  } catch (err) {
    res.status(500).json({ error: 'Không tải được bộ bài' });
  }
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) });
});

// ======================== STATE ========================
const rooms = new Map(); // code -> room
const socketMeta = new Map(); // socket.id -> { roomCode, playerId }

const BOT_PROFILES = [
  { name: 'Bản Cát Cát', avatar: '⛰️' },
  { name: 'Pả Váy', avatar: '🧣' },
  { name: 'A Páo', avatar: '🎶' },
  { name: 'Mẩy Dáo', avatar: '🌸' },
  { name: 'Sùng Đơ', avatar: '🪵' },
  { name: 'Lò Thị Mây', avatar: '🌾' }
];

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateId(prefix = 'p') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function sanitizeName(raw, fallback = 'Khách Cao Nguyên') {
  const s = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 18);
  return s || fallback;
}

function sanitizeAvatar(raw) {
  const allowed = ['⛰️', '🧣', '🎶', '🌸', '🪵', '🌾', '🔥', '🍶', '🦅', '🌿', '🎴', '🏮'];
  return allowed.includes(raw) ? raw : '⛰️';
}

function clampBet(raw) {
  const val = Number(raw);
  const allowed = [100, 500, 1000, 5000];
  return allowed.includes(val) ? val : 100;
}

function clampMaxPlayers(raw) {
  const val = Number(raw);
  if (!Number.isFinite(val)) return 4;
  return Math.max(2, Math.min(6, Math.round(val)));
}

function clampBotLevel(raw) {
  return ['easy', 'medium', 'hard'].includes(raw) ? raw : 'medium';
}

function clearRoomTimers(room) {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.stepTimer) {
    clearTimeout(room.stepTimer);
    room.stepTimer = null;
  }
}

function createBotMember(room, level) {
  const usedNames = new Set(room.members.map((m) => m.name));
  const pool = BOT_PROFILES.filter((b) => !usedNames.has(b.name));
  const chosen = pool[Math.floor(Math.random() * pool.length)] || BOT_PROFILES[room.members.length % BOT_PROFILES.length];
  const botName = usedNames.has(chosen.name) ? `${chosen.name} ${room.members.length + 1}` : chosen.name;
  return {
    id: generateId('bot'),
    socketId: null,
    name: botName,
    avatar: chosen.avatar,
    isBot: true,
    botLevel: clampBotLevel(level || room.botLevel),
    coins: 10000,
    connected: true,
    wins: 0
  };
}

function roomSummary(room) {
  return {
    code: room.code,
    hostName: room.members.find((m) => m.id === room.hostId)?.name || 'Chủ bàn',
    playerCount: room.members.length,
    humanCount: room.members.filter((m) => !m.isBot).length,
    maxPlayers: room.maxPlayers,
    bet: room.bet,
    status: room.status,
    mode: room.mode
  };
}

function broadcastRoomList() {
  const publicRooms = [];
  for (const room of rooms.values()) {
    if (room.mode === 'multi' && room.status === 'waiting' && room.isPublic) {
      publicRooms.push(roomSummary(room));
    }
  }
  io.emit('lobby:rooms', publicRooms.slice(0, 20));
}

function serializeRoomFor(room, viewerPlayerId) {
  return {
    code: room.code,
    mode: room.mode,
    status: room.status,
    hostId: room.hostId,
    bet: room.bet,
    maxPlayers: room.maxPlayers,
    botLevel: room.botLevel,
    isPublic: room.isPublic,
    roundCount: room.roundCount,
    myPlayerId: viewerPlayerId,
    myToken: room.members.find((m) => m.id === viewerPlayerId)?.token,
    members: room.members.map((m) => ({
      id: m.id,
      name: m.name,
      avatar: m.avatar,
      isBot: m.isBot,
      botLevel: m.botLevel,
      coins: m.coins,
      connected: m.connected,
      wins: m.wins,
      isHost: m.id === room.hostId
    })),
    game:
      room.game && room.gamePlayers
        ? serializeForViewer(room.game, room.gamePlayers, viewerPlayerId)
        : null,
    chat: room.chat.slice(-25)
  };
}

function emitRoomState(room, extraEvents = []) {
  for (const m of room.members) {
    if (m.isBot || !m.socketId) continue;
    const payload = serializeRoomFor(room, m.id);
    if (extraEvents.length > 0) payload.events = extraEvents;
    io.to(m.socketId).emit('room:state', payload);
  }
}

function applyResultToMembers(room) {
  if (!room.game || !room.game.result || room.resultApplied) return;
  room.resultApplied = true;
  const { deltas, winnerId } = room.game.result;
  room.previousWinnerId = winnerId;

  for (const m of room.members) {
    const d = deltas[m.id];
    if (d) {
      m.coins = Math.max(0, m.coins + d.delta);
    }
    if (m.id === winnerId) {
      m.wins += 1;
    }
  }
}

function startNewHand(room) {
  if (room.members.length < 2) {
    return { ok: false, error: 'Cần ít nhất 2 người chơi (hoặc thêm máy) để bắt đầu!' };
  }
  clearRoomTimers(room);
  room.status = 'playing';
  room.roundCount += 1;
  room.resultApplied = false;

  const { state, players } = createGameState(room.members, {
    bet: room.bet,
    previousWinnerId: room.previousWinnerId
  });

  room.game = state;
  room.gamePlayers = players;

  const events = [{ type: 'hand_started', roundCount: room.roundCount }];
  if (state.phase === 'ended' && state.result) {
    applyResultToMembers(room);
    room.status = 'ended';
    events.push({ type: 'game_ended', reason: state.result.type, winnerId: state.result.winnerId });
    emitRoomState(room, events);
    broadcastRoomList();
    return { ok: true };
  }

  scheduleNextTurn(room, 1900); // chờ hiệu ứng chia bài
  emitRoomState(room, events);
  broadcastRoomList();
  return { ok: true };
}

function scheduleNextTurn(room, introMs = 0) { // introMs: chờ hiệu ứng phía người chơi
  if (!room.game || room.game.phase === 'ended' || room.game.phase === 'showdown') return;
  clearTimeout(room.turnTimer);
  clearTimeout(room.botTimer);
  room.turnTimer = null;
  room.botTimer = null;

  const seatIdx = room.game.turnOrder[room.game.turnCursor];
  const active = room.gamePlayers[seatIdx];
  if (!active) return;

  room.game.currentPlayerIndex = seatIdx;
  const turnSeconds = room.mode === 'solo' ? 45 : 25;
  room.game.turnDeadline = Date.now() + turnSeconds * 1000 + introMs;

  if (active.isBot) {
    // Máy suy nghĩ 1,3 - 2,3 giây
    const baseMs = 1300 + Math.random() * 1000;
    const thinkMs = baseMs + introMs;
    room.botTimer = setTimeout(() => {
      if (!rooms.has(room.code) || !room.game || room.game.phase === 'ended') return;
      const move = chooseBotAction(room.game, room.gamePlayers, active);
      if (move) {
        handleMove(room, active.id, move.actionType, move.cardId);
      }
    }, thinkMs);
  } else {
    room.turnTimer = setTimeout(() => {
      if (!rooms.has(room.code) || !room.game || room.game.phase === 'ended') return;
      const move = pickTimeoutAction(room.game, active);
      if (move) {
        handleMove(room, active.id, move.actionType, move.cardId);
      }
    }, turnSeconds * 1000 + 300 + introMs);
  }
}

function handleMove(room, playerId, actionType, cardId) {
  if (!room.game || !room.gamePlayers) return { ok: false, error: 'Ván chơi chưa bắt đầu.' };
  if (room.stepLock) return { ok: false, error: 'Đang chuyển vòng, vui lòng chờ giây lát.' };

  const res = applyAction(room.game, room.gamePlayers, playerId, actionType, cardId);
  if (!res.ok) return res;

  clearTimeout(room.turnTimer);
  clearTimeout(room.botTimer);
  room.turnTimer = null;
  room.botTimer = null;

  if (!res.stepCompleted) {
    scheduleNextTurn(room);
    emitRoomState(room, res.events);
    return { ok: true };
  }

  // Đã xong 1 vòng -> tạm dừng ngắn để người chơi kịp nhìn lá bài thắng vòng
  room.stepLock = true;
  room.game.turnDeadline = null;
  room.game.currentPlayerIndex = -1;
  emitRoomState(room, res.events);

  // Hết vòng 1–4: chờ lá cuối bay về chỗ (1,2s) rồi sét đánh bài úp (1,3s) mới sang vòng mới
  const pauseMs = res.nextStep.type === 'start_showdown' ? 1200 : 2900;
  room.stepTimer = setTimeout(() => {
    room.stepLock = false;
    if (!rooms.has(room.code) || !room.game) return;

    if (res.nextStep.type === 'next_round') {
      advanceToNextRound(
        room.game,
        room.gamePlayers,
        res.nextStep.nextRound,
        res.nextStep.nextLeaderIndex
      );
      scheduleNextTurn(room);
      emitRoomState(room, [{ type: 'round_started', round: res.nextStep.nextRound }]);
    } else if (res.nextStep.type === 'evaluate_tung') {
      const outcome = evaluateAfterRound4(
        room.game,
        room.gamePlayers,
        res.nextStep.lastWinnerIndex
      );
      if (outcome.finished) {
        applyResultToMembers(room);
        room.status = 'ended';
        emitRoomState(room, outcome.events);
        broadcastRoomList();
      } else {
        scheduleNextTurn(room, 4200);
        emitRoomState(room, outcome.events);
      }
    } else if (res.nextStep.type === 'start_showdown') {
      const showdown = executeShowdown(room.game, room.gamePlayers);
      applyResultToMembers(room);
      room.status = 'ended';
      emitRoomState(room, [
        { type: 'showdown_reveal', snatched: showdown.snatched, winnerId: showdown.winnerId },
        { type: 'game_ended', reason: room.game.result.type, winnerId: showdown.winnerId }
      ]);
      broadcastRoomList();
    }
  }, pauseMs);

  return { ok: true };
}

function leaveRoom(socket, voluntary = true) {
  const meta = socketMeta.get(socket.id);
  if (!meta) return;
  socketMeta.delete(socket.id);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  socket.leave(room.code);

  const memberIdx = room.members.findIndex((m) => m.id === meta.playerId);
  if (memberIdx === -1) return;
  const member = room.members[memberIdx];

  // Khi đang chơi multiplayer mà có người rời, chuyển họ sang máy để ván không bị treo
  if (room.status === 'playing' && !voluntary) {
    member.connected = false;
    member.socketId = null;
    // Cho phép reconnect trong 45s; nếu quá 45s hoặc voluntary thì đổi thành bot
    emitRoomState(room, []);
    clearTimeout(member.dropTimer);
    member.dropTimer = setTimeout(() => {
      if (!rooms.has(room.code)) return;
      const stillThere = room.members.find((m) => m.id === member.id);
      if (stillThere && !stillThere.connected) {
        stillThere.isBot = true;
        stillThere.botLevel = 'medium';
        if (room.gamePlayers) {
          const gp = room.gamePlayers.find((p) => p.id === stillThere.id);
          if (gp) {
            gp.isBot = true;
            gp.botLevel = 'medium';
          }
        }
        checkCleanupOrHostTransfer(room);
        if (!rooms.has(room.code)) return;
        if (room.game && room.game.phase !== 'ended') {
          const curIdx = room.game.turnOrder[room.game.turnCursor];
          if (room.gamePlayers && room.gamePlayers[curIdx]?.id === stillThere.id) {
            scheduleNextTurn(room);
          }
        }
        emitRoomState(room, []);
      }
    }, 30000);
    return;
  }

  if (room.status === 'playing' && voluntary) {
    // Biến người chơi thành Bot tạm trong ván này để không gián đoạn người còn lại
    member.isBot = true;
    member.connected = false;
    member.socketId = null;
    member.name = `${member.name} (Máy)`;
    if (room.gamePlayers) {
      const gp = room.gamePlayers.find((p) => p.id === member.id);
      if (gp) {
        gp.isBot = true;
        gp.name = member.name;
        gp.botLevel = 'medium';
      }
    }
    checkCleanupOrHostTransfer(room);
    if (!rooms.has(room.code)) return;
    const curIdx = room.game.turnOrder[room.game.turnCursor];
    if (room.gamePlayers && room.gamePlayers[curIdx]?.id === member.id) {
      scheduleNextTurn(room);
    }
    emitRoomState(room, []);
    broadcastRoomList();
    return;
  }

  // Phòng chờ hoặc hết ván: xóa thẳng member
  room.members.splice(memberIdx, 1);
  checkCleanupOrHostTransfer(room);
  if (rooms.has(room.code)) {
    // Hết ván mà chỉ còn 1 người thì quay về phòng chờ để mời thêm / thêm máy
    if (room.status === 'ended' && room.members.length < 2) {
      room.status = 'waiting';
      room.game = null;
      room.gamePlayers = null;
    }
    emitRoomState(room, []);
  }
  broadcastRoomList();
}

function checkCleanupOrHostTransfer(room) {
  const activeHumans = room.members.filter((m) => !m.isBot && m.connected);
  if (activeHumans.length === 0) {
    clearRoomTimers(room);
    rooms.delete(room.code);
    return;
  }
  const host = room.members.find((m) => m.id === room.hostId);
  if (!host || host.isBot || !host.connected) {
    room.hostId = activeHumans[0].id;
  }
}

// ======================== SOCKET EVENTS ========================
io.on('connection', (socket) => {
  // Client gửi payload null sẽ làm sập server nếu không chuẩn hóa
  socket.use((packet, next) => {
    if (packet[1] === null) packet[1] = {};
    next();
  });

  // Gửi danh sách bàn mở ngay khi kết nối
  const publicRooms = [];
  for (const room of rooms.values()) {
    if (room.mode === 'multi' && room.status === 'waiting' && room.isPublic) {
      publicRooms.push(roomSummary(room));
    }
  }
  socket.emit('lobby:rooms', publicRooms);

  socket.on('room:create_solo', (payload = {}, cb) => {
    leaveRoom(socket, true);
    const code = generateRoomCode();
    const maxPlayers = clampMaxPlayers(payload.maxPlayers || 4);
    const bet = clampBet(payload.bet || 100);
    const botLevel = clampBotLevel(payload.botLevel || 'medium');

    const host = {
      id: generateId('p'),
      token: crypto.randomBytes(16).toString('hex'),
      socketId: socket.id,
      name: sanitizeName(payload.name),
      avatar: sanitizeAvatar(payload.avatar),
      isBot: false,
      botLevel: null,
      coins: 10000,
      connected: true,
      wins: 0
    };

    const room = {
      code,
      mode: 'solo',
      status: 'waiting',
      hostId: host.id,
      bet,
      maxPlayers,
      botLevel,
      isPublic: false,
      roundCount: 0,
      previousWinnerId: null,
      resultApplied: false,
      stepLock: false,
      members: [host],
      game: null,
      gamePlayers: null,
      chat: [],
      turnTimer: null,
      botTimer: null,
      stepTimer: null
    };

    while (room.members.length < maxPlayers) {
      room.members.push(createBotMember(room, botLevel));
    }

    rooms.set(code, room);
    socket.join(code);
    socketMeta.set(socket.id, { roomCode: code, playerId: host.id });

    startNewHand(room);
    if (typeof cb === 'function') cb({ ok: true, code });
  });

  socket.on('room:create', (payload = {}, cb) => {
    leaveRoom(socket, true);
    const code = generateRoomCode();
    const maxPlayers = clampMaxPlayers(payload.maxPlayers || 4);
    const bet = clampBet(payload.bet || 100);
    const botLevel = clampBotLevel(payload.botLevel || 'medium');
    const isPublic = payload.isPublic !== false;

    const host = {
      id: generateId('p'),
      token: crypto.randomBytes(16).toString('hex'),
      socketId: socket.id,
      name: sanitizeName(payload.name),
      avatar: sanitizeAvatar(payload.avatar),
      isBot: false,
      botLevel: null,
      coins: 10000,
      connected: true,
      wins: 0
    };

    const room = {
      code,
      mode: 'multi',
      status: 'waiting',
      hostId: host.id,
      bet,
      maxPlayers,
      botLevel,
      isPublic,
      roundCount: 0,
      previousWinnerId: null,
      resultApplied: false,
      stepLock: false,
      members: [host],
      game: null,
      gamePlayers: null,
      chat: [],
      turnTimer: null,
      botTimer: null,
      stepTimer: null
    };

    rooms.set(code, room);
    socket.join(code);
    socketMeta.set(socket.id, { roomCode: code, playerId: host.id });

    emitRoomState(room, []);
    broadcastRoomList();
    if (typeof cb === 'function') cb({ ok: true, code });
  });

  socket.on('room:join', (payload = {}, cb) => {
    const code = String(payload.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: `Không tìm thấy bàn "${code}".` });
      return;
    }

    // Kết nối lại bằng token bí mật (playerId ai trong bàn cũng thấy nên không dùng để xác thực)
    if (payload.token) {
      const existing = room.members.find((m) => m.token === payload.token);
      if (existing) {
        if (existing.socketId && existing.socketId !== socket.id) socketMeta.delete(existing.socketId);
        clearTimeout(existing.dropTimer);
        const wasBot = existing.isBot;
        existing.socketId = socket.id;
        existing.connected = true;
        existing.isBot = false;
        socket.join(code);
        socketMeta.set(socket.id, { roomCode: code, playerId: existing.id });
        const gp = room.gamePlayers?.find((p) => p.id === existing.id);
        if (gp) {
          gp.isBot = false;
          const curIdx = room.game.turnOrder[room.game.turnCursor];
          if (wasBot && !room.stepLock && room.gamePlayers[curIdx] === gp) scheduleNextTurn(room);
        }
        emitRoomState(room, []);
        if (typeof cb === 'function') cb({ ok: true, code, reconnected: true });
        return;
      }
    }

    if (room.mode === 'solo') {
      if (typeof cb === 'function') cb({ ok: false, error: 'Đây là bàn chơi riêng với máy.' });
      return;
    }
    if (room.status === 'playing') {
      if (typeof cb === 'function') cb({ ok: false, error: 'Bàn đang đánh dở, vui lòng chờ ván sau.' });
      return;
    }
    if (room.members.length >= room.maxPlayers) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Bàn đã đầy người chơi.' });
      return;
    }

    leaveRoom(socket, true);
    const member = {
      id: generateId('p'),
      token: crypto.randomBytes(16).toString('hex'),
      socketId: socket.id,
      name: sanitizeName(payload.name),
      avatar: sanitizeAvatar(payload.avatar),
      isBot: false,
      botLevel: null,
      coins: 10000,
      connected: true,
      wins: 0
    };
    room.members.push(member);
    socket.join(code);
    socketMeta.set(socket.id, { roomCode: code, playerId: member.id });

    room.chat.push({
      id: generateId('c'),
      system: true,
      text: `${member.name} đã vào bàn!`,
      ts: Date.now()
    });
    emitRoomState(room, []);
    broadcastRoomList();
    if (typeof cb === 'function') cb({ ok: true, code });
  });

  socket.on('room:add_bot', (_payload, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room || room.hostId !== meta.playerId) return;
    if (room.status === 'playing') return;
    if (room.members.length >= room.maxPlayers) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Bàn đã đủ người.' });
      return;
    }
    room.members.push(createBotMember(room, room.botLevel));
    emitRoomState(room, []);
    broadcastRoomList();
    if (typeof cb === 'function') cb({ ok: true });
  });

  socket.on('room:remove_bot', (payload = {}, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room || room.hostId !== meta.playerId) return;
    if (room.status === 'playing') return;
    const idx = room.members.findIndex((m) => m.id === payload.botId && m.isBot);
    if (idx !== -1) {
      room.members.splice(idx, 1);
      emitRoomState(room, []);
      broadcastRoomList();
    }
    if (typeof cb === 'function') cb({ ok: true });
  });

  socket.on('room:update_settings', (payload = {}, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room || room.hostId !== meta.playerId || room.status === 'playing') return;
    if (payload.bet !== undefined) room.bet = clampBet(payload.bet);
    if (payload.botLevel !== undefined) {
      room.botLevel = clampBotLevel(payload.botLevel);
      for (const m of room.members) {
        if (m.isBot) m.botLevel = room.botLevel;
      }
    }
    emitRoomState(room, []);
    broadcastRoomList();
    if (typeof cb === 'function') cb({ ok: true });
  });

  socket.on('game:start', (_payload, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    if (room.hostId !== meta.playerId) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Chỉ chủ bàn mới có thể bắt đầu.' });
      return;
    }
    // Gỡ bot đã bị convert khi người chơi rời lúc ván trước? Không, giữ nguyên để chơi tiếp vui vẻ.
    const res = startNewHand(room);
    if (typeof cb === 'function') cb(res);
  });

  socket.on('game:action', (payload = {}, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const res = handleMove(room, meta.playerId, payload.actionType, payload.cardId);
    if (typeof cb === 'function') cb(res);
  });

  socket.on('room:chat', (payload = {}) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const member = room.members.find((m) => m.id === meta.playerId);
    if (!member) return;
    const text = String(payload.text || '').trim().slice(0, 120);
    if (!text) return;

    const msg = {
      id: generateId('c'),
      playerId: member.id,
      name: member.name,
      avatar: member.avatar,
      text,
      isEmote: Boolean(payload.isEmote),
      ts: Date.now()
    };
    room.chat.push(msg);
    if (room.chat.length > 40) room.chat.shift();
    io.to(room.code).emit('room:chat_msg', msg);
  });

  socket.on('room:leave', (cb) => {
    leaveRoom(socket, true);
    if (typeof cb === 'function') cb({ ok: true });
  });

  socket.on('disconnect', () => {
    leaveRoom(socket, false);
  });
});

// Tránh 502 chập chờn khi chạy sau proxy của Render
server.keepAliveTimeout = 120000;
server.headersTimeout = 121000;

server.listen(PORT, () => {
  console.log(`Sắt Tê Cao Nguyên đang chạy tại http://localhost:${PORT}`);
});
