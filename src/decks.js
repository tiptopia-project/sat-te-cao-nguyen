'use strict';
// Đọc bộ bài Admin phát hành bên tiến lên miền Nam (Firestore, document tlmn_config/game_settings)
const fs = require('fs');
const path = require('path');

const PROJECT = process.env.DECKS_FIREBASE_PROJECT || 'eng-vocab-website';
const URL_DOC = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/tlmn_config/game_settings`;
const SNAPSHOT = path.join(__dirname, '..', 'data', 'decks.json'); // dùng khi không đọc được Firestore
const BUILTIN = { classic: 'Cổ Điển', moonlit: 'Đêm Trăng' };

let cache = null;
let expires = 0;

function toStyles(cfg) {
  const custom = (cfg.customDecks || [])
    .filter((d) => d && d.id && d.name && d.enabled !== false)
    .map((d) => {
      const cards = d.cards || {};
      const hasNum = Object.keys(cards).some((k) => k.startsWith('num_'));
      return {
        id: String(d.id),
        name: String(d.name),
        // Lá 2–10: nền riêng của bộ, hoặc mượn mẫu có sẵn
        numberStyle: ['own', 'classic', 'moonlit'].includes(d.numberStyle) ? d.numberStyle : hasNum ? 'own' : 'classic',
        darkBg: d.darkBg === true,
        cards
      };
    });
  const builtin = Object.entries(BUILTIN)
    .filter(([id]) => cfg.builtinStyles?.[id]?.enabled !== false)
    .map(([id, name]) => ({ id, name: cfg.builtinStyles?.[id]?.name || name, numberStyle: id, cards: {} }));
  const styles = [...custom, ...builtin];
  if (!styles.length) styles.push({ id: 'classic', name: BUILTIN.classic, numberStyle: 'classic', cards: {} });
  const defaultStyleId = styles.some((s) => s.id === cfg.defaultStyleId) ? cfg.defaultStyleId : styles[0].id;
  return { defaultStyleId, styles };
}

async function getDecks() {
  if (cache && Date.now() < expires) return cache;
  try {
    const res = await fetch(URL_DOC, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const doc = await res.json();
    cache = toStyles(JSON.parse(doc.fields.payloadJson.stringValue));
  } catch (err) {
    console.warn('Không đọc được bộ bài từ Firestore:', err.message);
    cache = cache || toStyles(JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')));
  }
  expires = Date.now() + 60_000;
  return cache;
}

module.exports = { getDecks, toStyles };
