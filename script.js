(function () {
  "use strict";

  const WORD_LENGTH = 5;
  const MAX_GUESSES = 6;
  const START_DATE = new Date(2021, 5, 19);

  const STORAGE_KEY = "wordle-clone-state";
  const STATS_KEY = "wordle-clone-stats";
  const WORD_LIST_URL = "5-letter-words.txt";

  // ---------- Word list ----------
  let ANSWERS = [];
  let VALID_SET = new Set();

  async function loadWordList() {
    const res = await fetch(WORD_LIST_URL);
    if (!res.ok) throw new Error(`Failed to load ${WORD_LIST_URL}: ${res.status}`);
    const text = await res.text();
    return text
      .split(/\r?\n/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => /^[a-z]{5}$/.test(w));
  }

  // ---------- Word selection ----------
  function dayNumber() {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = today - START_DATE;
    return Math.floor(diff / 86400000);
  }

  function getAnswer() {
    const idx = dayNumber() % ANSWERS.length;
    return ANSWERS[idx].toUpperCase();
  }

  function msUntilNextWord() {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return tomorrow - now;
  }

  // ---------- State ----------
  let ANSWER;
  let TODAY_KEY;
  let state;
  let letterStatuses = {}; // letter -> 'correct' | 'present' | 'absent'

  function defaultState() {
    return {
      day: TODAY_KEY,
      guesses: [],
      statuses: [],
      gameOver: false,
      won: false,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (parsed.day !== TODAY_KEY) return defaultState();
      return parsed;
    } catch (e) {
      return defaultState();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function loadStats() {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (!raw) return defaultStats();
      return JSON.parse(raw);
    } catch (e) {
      return defaultStats();
    }
  }

  function defaultStats() {
    return {
      played: 0,
      wins: 0,
      currentStreak: 0,
      maxStreak: 0,
      distribution: [0, 0, 0, 0, 0, 0],
      lastCompletedDay: null,
    };
  }

  function saveStats(stats) {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  }

  function rebuildLetterStatuses() {
    letterStatuses = {};
    state.guesses.forEach((guess, i) => {
      const statuses = state.statuses[i];
      guess.split("").forEach((letter, j) => {
        applyBestStatus(letter, statuses[j]);
      });
    });
  }

  function applyBestStatus(letter, status) {
    const rank = { absent: 0, present: 1, correct: 2 };
    const current = letterStatuses[letter];
    if (!current || rank[status] > rank[current]) {
      letterStatuses[letter] = status;
    }
  }

  // ---------- Guess evaluation ----------
  function evaluateGuess(guess) {
    const result = new Array(WORD_LENGTH).fill("absent");
    const answerLetters = ANSWER.split("");
    const guessLetters = guess.split("");
    const used = new Array(WORD_LENGTH).fill(false);

    for (let i = 0; i < WORD_LENGTH; i++) {
      if (guessLetters[i] === answerLetters[i]) {
        result[i] = "correct";
        used[i] = true;
      }
    }
    for (let i = 0; i < WORD_LENGTH; i++) {
      if (result[i] === "correct") continue;
      const idx = answerLetters.findIndex(
        (l, j) => l === guessLetters[i] && !used[j]
      );
      if (idx !== -1) {
        result[i] = "present";
        used[idx] = true;
      }
    }
    return result;
  }

  // ---------- DOM: board ----------
  const boardEl = document.getElementById("board");
  const rows = [];

  function buildBoard() {
    boardEl.style.setProperty("--rows", MAX_GUESSES);
    for (let r = 0; r < MAX_GUESSES; r++) {
      const rowEl = document.createElement("div");
      rowEl.className = "row";
      const tiles = [];
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = document.createElement("div");
        tile.className = "tile";
        rowEl.appendChild(tile);
        tiles.push(tile);
      }
      boardEl.appendChild(rowEl);
      rows.push({ el: rowEl, tiles });
    }
  }

  function renderBoardFromState() {
    state.guesses.forEach((guess, r) => {
      const statuses = state.statuses[r];
      guess.split("").forEach((letter, c) => {
        const tile = rows[r].tiles[c];
        tile.textContent = letter;
        tile.classList.add("filled", statuses[c]);
      });
    });
    if (!state.gameOver) {
      currentRow = state.guesses.length;
    } else {
      currentRow = MAX_GUESSES;
    }
  }

  // ---------- DOM: keyboard ----------
  const KEY_ROWS = [
    "QWERTYUIOP".split(""),
    "ASDFGHJKL".split(""),
    ["ENTER", ..."ZXCVBNM".split(""), "BACK"],
  ];

  const keyboardEl = document.getElementById("keyboard");
  const keyEls = {};

  function buildKeyboard() {
    KEY_ROWS.forEach((rowKeys) => {
      const rowEl = document.createElement("div");
      rowEl.className = "keyboard-row";
      rowKeys.forEach((key) => {
        const btn = document.createElement("button");
        btn.className = "key";
        btn.dataset.key = key;
        if (key === "ENTER" || key === "BACK") btn.classList.add("wide");
        btn.textContent = key === "BACK" ? "⌫" : key === "ENTER" ? "Enter" : key;
        btn.addEventListener("click", () => handleKey(key));
        rowEl.appendChild(btn);
        keyEls[key] = btn;
      });
      keyboardEl.appendChild(rowEl);
    });
  }

  function refreshKeyboardColors() {
    Object.entries(letterStatuses).forEach(([letter, status]) => {
      const el = keyEls[letter];
      if (!el) return;
      el.classList.remove("correct", "present", "absent");
      el.classList.add(status);
    });
  }

  // ---------- Toast ----------
  const toastContainer = document.getElementById("toast-container");
  function showToast(message, duration = 1500) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), duration);
  }

  // ---------- Game logic ----------
  let currentGuess = "";
  let currentRow = 0;
  let isAnimating = false;

  function handleKey(key) {
    if (!state || state.gameOver || isAnimating) return;
    if (key === "ENTER") {
      submitGuess();
    } else if (key === "BACK") {
      currentGuess = currentGuess.slice(0, -1);
      renderCurrentGuess();
    } else if (/^[A-Z]$/.test(key)) {
      if (currentGuess.length < WORD_LENGTH) {
        currentGuess += key;
        renderCurrentGuess();
      }
    }
  }

  function renderCurrentGuess() {
    const tiles = rows[currentRow].tiles;
    for (let i = 0; i < WORD_LENGTH; i++) {
      const letter = currentGuess[i] || "";
      tiles[i].textContent = letter;
      tiles[i].classList.toggle("filled", !!letter);
    }
  }

  function shakeRow() {
    const rowEl = rows[currentRow].el;
    rowEl.classList.add("shake");
    setTimeout(() => rowEl.classList.remove("shake"), 500);
  }

  function submitGuess() {
    if (currentGuess.length < WORD_LENGTH) {
      showToast("Not enough letters");
      shakeRow();
      return;
    }
    if (!VALID_SET.has(currentGuess)) {
      showToast("Not in word list");
      shakeRow();
      return;
    }

    const statuses = evaluateGuess(currentGuess);
    const rowEl = rows[currentRow].el;
    const tiles = rows[currentRow].tiles;

    isAnimating = true;
    tiles.forEach((tile, i) => {
      setTimeout(() => {
        tile.classList.add("flip");
        setTimeout(() => {
          tile.classList.add(statuses[i]);
          applyBestStatus(currentGuess[i], statuses[i]);
          refreshKeyboardColors();
        }, 250);
      }, i * 250);
    });

    const guessWord = currentGuess;
    const totalDelay = WORD_LENGTH * 250 + 300;

    setTimeout(() => {
      state.guesses.push(guessWord);
      state.statuses.push(statuses);

      const won = guessWord === ANSWER;
      const lost = !won && state.guesses.length >= MAX_GUESSES;

      if (won || lost) {
        state.gameOver = true;
        state.won = won;
        recordStatsIfNeeded(won, state.guesses.length);
        if (won) {
          rowEl.classList.add("bounce");
          showToast(pickWinMessage(state.guesses.length), 2000);
        }
        setTimeout(() => {
          openStatsModal();
        }, won ? 1600 : 1200);
        if (lost) {
          showToast(ANSWER, 3000);
        }
      }

      saveState();
      currentGuess = "";
      currentRow++;
      isAnimating = false;
    }, totalDelay);
  }

  function pickWinMessage(guessCount) {
    const messages = {
      1: "Genius",
      2: "Magnificent",
      3: "Impressive",
      4: "Splendid",
      5: "Great",
      6: "Phew",
    };
    return messages[guessCount] || "You won!";
  }

  function recordStatsIfNeeded(won, guessCount) {
    const stats = loadStats();
    if (stats.lastCompletedDay === TODAY_KEY) return; // already recorded
    stats.played++;
    if (won) {
      stats.wins++;
      stats.currentStreak++;
      stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
      stats.distribution[guessCount - 1]++;
    } else {
      stats.currentStreak = 0;
    }
    stats.lastCompletedDay = TODAY_KEY;
    saveStats(stats);
  }

  // ---------- Physical keyboard ----------
  document.addEventListener("keydown", (e) => {
    if (!document.getElementById("help-modal").classList.contains("hidden")) return;
    if (!document.getElementById("stats-modal").classList.contains("hidden")) return;
    const key = e.key.toUpperCase();
    if (key === "ENTER") handleKey("ENTER");
    else if (key === "BACKSPACE") handleKey("BACK");
    else if (/^[A-Z]$/.test(key)) handleKey(key);
  });

  // ---------- Modals ----------
  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }
  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

  document.getElementById("help-btn").addEventListener("click", () => openModal("help-modal"));
  document.getElementById("stats-btn").addEventListener("click", () => openStatsModal());
  document.querySelectorAll(".modal-close").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-overlay").forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.classList.add("hidden");
    });
  });

  let countdownInterval = null;

  function openStatsModal() {
    const stats = loadStats();
    const winPct = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;

    document.getElementById("stats-summary").innerHTML = `
      <div class="stat-item"><div class="num">${stats.played}</div><div class="label">Played</div></div>
      <div class="stat-item"><div class="num">${winPct}</div><div class="label">Win %</div></div>
      <div class="stat-item"><div class="num">${stats.currentStreak}</div><div class="label">Current Streak</div></div>
      <div class="stat-item"><div class="num">${stats.maxStreak}</div><div class="label">Max Streak</div></div>
    `;

    const maxDist = Math.max(...stats.distribution, 1);
    const distEl = document.getElementById("stats-dist");
    distEl.innerHTML = "";
    stats.distribution.forEach((count, i) => {
      const isCurrentRowWin = state.gameOver && state.won && state.guesses.length === i + 1;
      const pct = Math.max((count / maxDist) * 100, count > 0 ? 8 : 4);
      const row = document.createElement("div");
      row.className = "dist-row";
      row.innerHTML = `
        <div>${i + 1}</div>
        <div class="dist-bar-wrap">
          <div class="dist-bar${isCurrentRowWin ? " win" : ""}" style="width:${pct}%">${count}</div>
        </div>
      `;
      distEl.appendChild(row);
    });

    const endgameEl = document.getElementById("stats-endgame");
    if (state.gameOver) {
      endgameEl.classList.remove("hidden");
      document.getElementById("stats-answer").textContent = state.won
        ? "You solved today's Wordle!"
        : `The word was: ${ANSWER}`;
      startCountdown();
    } else {
      endgameEl.classList.add("hidden");
      if (countdownInterval) clearInterval(countdownInterval);
    }

    openModal("stats-modal");
  }

  function startCountdown() {
    const el = document.getElementById("countdown");
    if (countdownInterval) clearInterval(countdownInterval);

    function tick() {
      const ms = msUntilNextWord();
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      const pad = (n) => String(n).padStart(2, "0");
      el.innerHTML = `
        <div><div class="label">Next Wordle</div><div class="timer">${pad(h)}:${pad(m)}:${pad(s)}</div></div>
      `;
    }
    tick();
    countdownInterval = setInterval(tick, 1000);
  }

  document.getElementById("share-btn").addEventListener("click", async () => {
    const text = buildShareText();
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied results to clipboard");
    } catch (e) {
      showToast("Could not copy results");
    }
  });

  function buildShareText() {
    const guessCount = state.won ? state.guesses.length : "X";
    const emojiMap = { correct: "🟩", present: "🟨", absent: "⬛" };
    const lines = state.statuses.map((statuses) =>
      statuses.map((s) => emojiMap[s]).join("")
    );
    return `Wordle Clone ${TODAY_KEY} ${guessCount}/${MAX_GUESSES}\n\n${lines.join("\n")}`;
  }

  // ---------- Init ----------
  async function init() {
    try {
      ANSWERS = await loadWordList();
    } catch (e) {
      boardEl.textContent = "Could not load word list. Are you running this from a local server?";
      throw e;
    }
    VALID_SET = new Set(ANSWERS.map((w) => w.toUpperCase()));

    ANSWER = getAnswer();
    TODAY_KEY = dayNumber();
    state = loadState();
    rebuildLetterStatuses();

    buildBoard();
    buildKeyboard();
    renderBoardFromState();
    refreshKeyboardColors();

    if (state.gameOver) {
      setTimeout(() => openStatsModal(), 400);
    }
  }

  init();
})();
