(() => {
  const bar = document.querySelector('.audio-bar');
  if (!bar) return;
  let accent = (localStorage.getItem('wg-unit-accent') || bar.dataset.defaultAccent || 'us');
  if (accent !== 'us' && accent !== 'uk') accent = 'us';
  let currentAudio = null;
  let activeBtn = null;
  let playingAll = false;
  let playTimer = 0;

  const accBtns = [...bar.querySelectorAll('.acc-btn')];
  const playAllBtn = bar.querySelector('.play-all-btn');
  const spkBtns = [...document.querySelectorAll('.spk-btn')];

  const syncAccentUi = () => {
    accBtns.forEach((b) => b.classList.toggle('active', b.dataset.accent === accent));
  };
  syncAccentUi();

  const clearHighlight = () => {
    if (activeBtn) {
      activeBtn.classList.remove('active');
      activeBtn.closest('tr')?.classList.remove('speaking');
      activeBtn = null;
    }
  };

  const stopAll = () => {
    playingAll = false;
    clearTimeout(playTimer);
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    clearHighlight();
    if (playAllBtn) {
      playAllBtn.classList.remove('playing');
      playAllBtn.textContent = '▶ 连播本单元（磨耳朵）';
    }
  };

  const speakFallback = (word, onDone) => {
    if (!('speechSynthesis' in window)) { onDone?.(); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = accent === 'uk' ? 'en-GB' : 'en-US';
    u.rate = 0.92;
    u.onend = () => onDone?.();
    u.onerror = () => onDone?.();
    window.speechSynthesis.speak(u);
  };

  const playButton = (btn, onDone) => {
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    clearHighlight();
    activeBtn = btn;
    btn.classList.add('active');
    btn.closest('tr')?.classList.add('speaking');

    const file = accent === 'uk' ? btn.dataset.uk : btn.dataset.us;
    const altFile = accent === 'uk' ? btn.dataset.us : btn.dataset.uk;
    const src = file ? (accent === 'uk' ? '../audio/uk/' + file : '../audio/' + file)
      : altFile ? (accent === 'uk' ? '../audio/' + altFile : '../audio/uk/' + altFile)
      : '';

    const finish = () => {
      if (activeBtn === btn) clearHighlight();
      onDone?.();
    };

    if (!src) {
      speakFallback(btn.dataset.word || '', finish);
      return;
    }
    const audio = new Audio(src);
    currentAudio = audio;
    audio.onended = finish;
    audio.onerror = () => speakFallback(btn.dataset.word || '', finish);
    audio.play().catch(() => speakFallback(btn.dataset.word || '', finish));
  };

  accBtns.forEach((b) => {
    b.addEventListener('click', () => {
      accent = b.dataset.accent === 'uk' ? 'uk' : 'us';
      try { localStorage.setItem('wg-unit-accent', accent); } catch {}
      syncAccentUi();
    });
  });

  spkBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (playingAll) stopAll();
      playButton(btn);
    });
  });

  if (playAllBtn && spkBtns.length) {
    playAllBtn.addEventListener('click', () => {
      if (playingAll) { stopAll(); return; }
      playingAll = true;
      playAllBtn.classList.add('playing');
      playAllBtn.textContent = '⏹ 停止连播';
      let i = 0;
      const step = () => {
        if (!playingAll || i >= spkBtns.length) { stopAll(); return; }
        const btn = spkBtns[i++];
        playButton(btn, () => {
          if (!playingAll) return;
          playTimer = setTimeout(step, 750);
        });
      };
      step();
    });
  }
})();
