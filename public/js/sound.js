// Synthesized Web Audio API sound effects — no external audio files needed
(function () {
  let ctx = null;
  let muted = localStorage.getItem('satte_muted') === '1';

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playNoise(duration = 0.06, freq = 1400, gainVal = 0.14) {
    const c = ensureCtx();
    if (!c) return;
    const bufferSize = Math.floor(c.sampleRate * duration);
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = c.createBufferSource();
    noise.buffer = buffer;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 1.4;

    const gain = c.createGain();
    gain.gain.setValueAtTime(gainVal, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    noise.start();
  }

  function playTone(freq, duration, type = 'triangle', gainVal = 0.12, delay = 0, slideTo = null) {
    const c = ensureCtx();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    const start = c.currentTime + delay;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainVal, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  window.SoundFX = {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('satte_muted', muted ? '1' : '0');
      return muted;
    },
    click() {
      playTone(620, 0.05, 'sine', 0.06, 0, 500);
    },
    deal() {
      for (let i = 0; i < 4; i++) {
        setTimeout(() => playNoise(0.055, 1900 + i * 160, 0.1), i * 55);
      }
    },
    playCard() {
      playNoise(0.075, 1750, 0.16);
      playTone(210, 0.07, 'triangle', 0.08, 0, 120);
    },
    beatCard() {
      playNoise(0.085, 2200, 0.18);
      playTone(392, 0.1, 'triangle', 0.1, 0.01, 523);
    },
    foldCard() {
      playNoise(0.065, 820, 0.13);
      playTone(135, 0.09, 'sine', 0.08, 0, 95);
    },
    trickWon() {
      playTone(523.25, 0.16, 'triangle', 0.1, 0);
      playTone(659.25, 0.18, 'triangle', 0.1, 0.08);
      playTone(783.99, 0.25, 'triangle', 0.11, 0.16);
    },
    tungOut() {
      playTone(196, 0.26, 'sawtooth', 0.08, 0, 130);
      playTone(146.8, 0.34, 'triangle', 0.1, 0.08, 98);
    },
    chung() {
      playTone(330, 0.16, 'triangle', 0.12, 0);
      playTone(494, 0.26, 'triangle', 0.13, 0.08);
    },
    win() {
      // Highland gong + warm ascending pentatonic chord
      playTone(196, 0.9, 'sine', 0.16, 0, 192);
      playTone(392, 0.26, 'triangle', 0.12, 0.05);
      playTone(493.88, 0.26, 'triangle', 0.12, 0.14);
      playTone(587.33, 0.32, 'triangle', 0.13, 0.24);
      playTone(783.99, 0.55, 'triangle', 0.14, 0.36);
    },
    lose() {
      playTone(392, 0.22, 'triangle', 0.09, 0);
      playTone(329.6, 0.26, 'triangle', 0.09, 0.12);
      playTone(261.6, 0.42, 'sine', 0.1, 0.24, 240);
    },
    yourTurn() {
      playTone(784, 0.12, 'sine', 0.08, 0);
      playTone(1046.5, 0.16, 'sine', 0.07, 0.07);
    }
  };
})();
