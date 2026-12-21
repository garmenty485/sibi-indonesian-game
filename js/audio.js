(function (global) {
  let _ctx = null;
  let _muted = false;

  function ctx() {
    if (!_ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) _ctx = new AC();
    }
    if (_ctx && _ctx.state === 'suspended') _ctx.resume().catch(() => {});
    return _ctx;
  }

  function tone(freq, type, dur, vol, startDelay) {
    if (_muted) return;
    const ac = ctx();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ac.currentTime + (startDelay || 0));
    gain.gain.setValueAtTime(vol || 0.3, ac.currentTime + (startDelay || 0));
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + (startDelay || 0) + dur);
    osc.start(ac.currentTime + (startDelay || 0));
    osc.stop(ac.currentTime + (startDelay || 0) + dur + 0.01);
  }

  const sfx = {
    pop() { tone(600, 'sine', 0.1, 0.25); },
    correct() {
      tone(523, 'triangle', 0.12, 0.2);
      tone(659, 'triangle', 0.12, 0.18, 0.09);
    },
    combo() {
      tone(523, 'triangle', 0.1, 0.2);
      tone(659, 'triangle', 0.1, 0.2, 0.08);
      tone(784, 'triangle', 0.14, 0.25, 0.16);
    },
    fever() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 'triangle', 0.14, 0.28, i * 0.07));
    },
    miss() { tone(220, 'sawtooth', 0.14, 0.18); tone(180, 'sawtooth', 0.1, 0.12, 0.08); },
    whoosh() { tone(300, 'sine', 0.08, 0.15); tone(500, 'sine', 0.05, 0.1, 0.05); },
    victory() {
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 'triangle', 0.2, 0.3, i * 0.11));
    },
    heartLost() { tone(160, 'square', 0.2, 0.2); },
  };

  function toggleMute() {
    _muted = !_muted;
    return _muted;
  }
  function isMuted() { return _muted; }

  global.SibiAudio = { sfx, toggleMute, isMuted, _unlock: ctx };
})(window);