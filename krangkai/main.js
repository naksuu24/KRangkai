/*
 * KRangkai: tebak kata tiga suku kata.
 * Written in plain ES5 so it runs in the Kindle's old WebKit (mesquite) as well
 * as in any desktop or phone browser. No network, no build step at runtime.
 * Word data comes from js/words.js (ANSWERS, GUESS3, WORDS2, SPLITS).
 */

var MAX_ROWS = 6;
var SYLLABLES = 3;
var SLOTS = SYLLABLES * 3;           // onset, vowel, coda for each syllable
var MAX_INPUT = 16;                  // letters
var START_DATE = new Date(2026, 11, 18); // puzzle #1 (local time)
var CLITICS = ['nya', 'ku', 'mu', 'lah', 'kah', 'pun'];
var STORE = 'rakitkata-';           // storage key prefix; kept so saved games and stats survive the rename

var MARK = { none: '', correct: 'correct', present: 'present', absent: 'absent',
             emptyok: 'emptyok', missing: 'missing' };
var RANK = { '': 0, absent: 1, present: 2, correct: 3 };

var KEY_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['ENTER', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'BACK'],
  ['ng', 'ny', 'sy', 'kh']
];

var game = null;      // the game being played
var cells = [];       // cells[row][slot] -> element
var keyEls = {};      // unit -> key element
var messageTimer = null;

/* ---------- syllables ---------- */

var VOW = { a: 1, i: 1, u: 1, e: 1, o: 1 };
var DIGRAPHS = { ng: 1, ny: 1, sy: 1, kh: 1 };
var DIPH = { ai: 1, au: 1, ei: 1, oi: 1 };

function toUnits(w) {
  var out = [], i = 0;
  while (i < w.length) {
    var two = w.substr(i, 2);
    if (DIGRAPHS[two]) { out.push(two); i += 2; } else { out.push(w.charAt(i)); i += 1; }
  }
  return out;
}

// Rule-based syllabifier, same rules as tools/syl.py (PUEBI pemenggalan).
function syllabify(w) {
  var u = toUnits(w), nuclei = [], i = 0, j, k;
  while (i < u.length) {
    if (VOW[u[i]]) {
      j = i + 1;
      if (j < u.length && VOW[u[j]] && DIPH[u[i] + u[j]]) {
        var finalSingle = (j + 2 === u.length) && !VOW[u[j + 1]];
        var rest = u.slice(j + 1).join('');
        var isme = u[j] === 'i' && /^(sme|stis|stik|s$|k$|ksis|ktis)/.test(rest);
        if (!finalSingle && !isme) { j += 1; }
      }
      nuclei.push([i, j]);
      i = j;
    } else {
      i += 1;
    }
  }
  if (!nuclei.length) { return w ? [w] : []; }
  var bounds = [0];
  for (k = 0; k + 1 < nuclei.length; k++) {
    var gap = nuclei[k + 1][0] - nuclei[k][1];
    bounds.push(gap <= 1 ? nuclei[k][1] : nuclei[k][1] + 1);
  }
  bounds.push(u.length);
  var out = [];
  for (k = 0; k + 1 < bounds.length; k++) { out.push(u.slice(bounds[k], bounds[k + 1]).join('')); }
  return out;
}

function splitWord(w) {
  if (SPLITS.hasOwnProperty(w)) { return SPLITS[w].split('.'); }
  return syllabify(w);
}

function syllableSlots(s) {
  var m = /^([^aiueo]*)([aiueo]+)([^aiueo]*)$/.exec(s);
  return m ? [m[1], m[2], m[3]] : [s, '', ''];
}

// Word -> 9 slot strings, or null if it has more than 3 syllables.
function wordSlots(w) {
  var syl = splitWord(w);
  if (syl.length > SYLLABLES) { return null; }
  var out = [];
  for (var i = 0; i < SYLLABLES; i++) {
    var s = i < syl.length ? syllableSlots(syl[i]) : ['', '', ''];
    out.push(s[0], s[1], s[2]);
  }
  return out;
}

function prettySplit(w) { return splitWord(w).join('\u00b7'); }

/* ---------- dictionary ---------- */

function inSorted(list, w) {
  var lo = 0, hi = list.length - 1;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    if (list[mid] === w) { return true; }
    if (list[mid] < w) { lo = mid + 1; } else { hi = mid - 1; }
  }
  return false;
}

function isValidGuess(w) {
  if (inSorted(GUESS3, w)) { return true; }
  for (var i = 0; i < CLITICS.length; i++) {
    var c = CLITICS[i];
    if (w.length > c.length && w.substr(w.length - c.length) === c &&
        inSorted(WORDS2, w.substr(0, w.length - c.length))) {
      return true;
    }
  }
  return false;
}

/* ---------- scoring ---------- */

function evaluate(guessSlots, answerSlots) {
  var marks = [], left = {}, i, g;
  for (i = 0; i < SLOTS; i++) {
    if (guessSlots[i] === answerSlots[i]) {
      marks[i] = guessSlots[i] ? MARK.correct : MARK.emptyok;
    } else {
      marks[i] = MARK.none;
      if (answerSlots[i]) { left[answerSlots[i]] = (left[answerSlots[i]] || 0) + 1; }
    }
  }
  for (i = 0; i < SLOTS; i++) {
    if (marks[i]) { continue; }
    g = guessSlots[i];
    if (!g) {
      marks[i] = MARK.missing;
    } else if (left[g]) {
      marks[i] = MARK.present;
      left[g] -= 1;
    } else {
      marks[i] = MARK.absent;
    }
  }
  return marks;
}

/* ---------- storage ---------- */

function load(key, fallback) {
  try {
    var v = window.localStorage.getItem(STORE + key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) { return fallback; }
}

function save(key, value) {
  try { window.localStorage.setItem(STORE + key, JSON.stringify(value)); } catch (e) { /* ignore */ }
}

function emptyStats() {
  return { played: 0, won: 0, streak: 0, maxStreak: 0, dist: [0, 0, 0, 0, 0, 0], lastDay: 0 };
}

/* ---------- game ---------- */

function todayNumber() {
  var now = new Date();
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var n = Math.round((today.getTime() - START_DATE.getTime()) / 86400000) + 1;
  return n < 1 ? 1 : n;
}

function newGame(mode, answerIndex, day) {
  var answer = ANSWERS[answerIndex];
  return {
    mode: mode, day: day || 0, answerIndex: answerIndex, answer: answer,
    answerSlots: wordSlots(answer), guesses: [], rows: [], input: [],
    over: false, won: false, keys: {}
  };
}

function startDaily() {
  var day = todayNumber();
  game = newGame('harian', (day - 1) % ANSWERS.length, day);
  var saved = load('harian', null);
  if (saved && saved.day === day) { replay(saved.guesses); }
  render();
  if (game.over) { showMessage(endText()); } else { clearMessage(); }
}

function startPractice(fresh) {
  var saved = load('latihan', null);
  if (!fresh && saved && typeof saved.answerIndex === 'number' && saved.answerIndex < ANSWERS.length) {
    game = newGame('latihan', saved.answerIndex);
    replay(saved.guesses);
  } else {
    game = newGame('latihan', Math.floor(Math.random() * ANSWERS.length));
    save('latihan', { answerIndex: game.answerIndex, guesses: [] });
  }
  render();
  if (game.over) { showMessage(endText()); } else { clearMessage(); }
}

function replay(words) {
  for (var i = 0; i < words.length && !game.over; i++) { applyGuess(words[i], true); }
}

function persist() {
  if (game.mode === 'harian') {
    save('harian', { day: game.day, guesses: game.guesses });
  } else {
    save('latihan', { answerIndex: game.answerIndex, guesses: game.guesses });
  }
}

function inputWord() { return game.input.join(''); }

function applyGuess(word, silent) {
  var slots = wordSlots(word);
  var marks = evaluate(slots, game.answerSlots);
  game.guesses.push(word);
  game.rows.push({ slots: slots, marks: marks });
  updateKeyStates(slots, marks);
  if (word === game.answer) {
    game.over = true; game.won = true;
  } else if (game.rows.length >= MAX_ROWS) {
    game.over = true;
  }
  if (game.over && !silent) { recordResult(); }
}

function updateKeyStates(slots, marks) {
  var answerUnits = {}, au = toUnits(game.answer), i, j;
  for (i = 0; i < au.length; i++) { answerUnits[au[i]] = 1; }
  for (i = 0; i < SLOTS; i++) {
    if (!slots[i]) { continue; }
    var units = toUnits(slots[i]);
    for (j = 0; j < units.length; j++) {
      var u = units[j], state;
      if (marks[i] === MARK.correct) { state = 'correct'; }
      else if (answerUnits[u]) { state = 'present'; }
      else { state = 'absent'; }
      if (RANK[state] > RANK[game.keys[u] || '']) { game.keys[u] = state; }
    }
  }
}

function recordResult() {
  var key = 'stats-' + game.mode;
  var st = load(key, emptyStats());
  if (game.mode === 'harian') {
    if (st.lastDay === game.day) { return; }
    if (st.lastDay !== game.day - 1) { st.streak = 0; }
    st.lastDay = game.day;
  }
  st.played += 1;
  if (game.won) {
    st.won += 1;
    st.streak += 1;
    st.dist[game.rows.length - 1] += 1;
    if (st.streak > st.maxStreak) { st.maxStreak = st.streak; }
  } else {
    st.streak = 0;
  }
  save(key, st);
}

/* ---------- input ---------- */

function pressKey(k) {
  if (!game || game.over) { return; }
  if (k === 'ENTER') { submit(); return; }
  if (k === 'BACK') {
    if (game.input.length) { game.input.pop(); }
    clearMessage();
    renderRows();
    return;
  }
  var next = inputWord() + k;
  if (next.length > MAX_INPUT || splitWord(next).length > SYLLABLES) {
    showMessage('Maksimal tiga suku kata', 2500);
    return;
  }
  game.input.push(k);
  clearMessage();
  renderRows();
}

function submit() {
  var w = inputWord();
  var syl = splitWord(w);
  if (syl.length < SYLLABLES) { showMessage('Kurang suku kata: harus tiga', 2500); return; }
  for (var i = 0; i < syl.length; i++) {
    if (!/[aiueo]/.test(syl[i])) { showMessage('Setiap suku kata butuh vokal', 2500); return; }
  }
  if (!isValidGuess(w)) { showMessage('"' + w.toUpperCase() + '" tidak ada di daftar kata', 3000); return; }
  game.input = [];
  applyGuess(w, false);
  persist();
  render();
  if (game.over) {
    showMessage(endText());
    setTimeout(showStats, 600);
  }
}

function endText() {
  var w = prettySplit(game.answer).toUpperCase();
  return game.won ? winText(game.rows.length) + ' ' + w : 'Jawabannya: ' + w;
}

function winText(n) {
  return ['Luar biasa!', 'Hebat!', 'Mantap!', 'Bagus!', 'Nyaris!', 'Fiuh!'][n - 1] || 'Benar!';
}

/* ---------- rendering ---------- */

function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) { e.className = cls; }
  if (text) { e.appendChild(document.createTextNode(text)); }
  return e;
}

function buildBoard() {
  var board = document.getElementById('board');
  board.innerHTML = '';
  cells = [];
  for (var r = 0; r < MAX_ROWS; r++) {
    var row = el('div', 'row');
    cells.push([]);
    for (var s = 0; s < SYLLABLES; s++) {
      var group = el('div', 'syl');
      for (var t = 0; t < 3; t++) {
        var c = el('div', 'cell' + (t === 1 ? ' vowel' : ''));
        group.appendChild(c);
        cells[r].push(c);
      }
      row.appendChild(group);
    }
    board.appendChild(row);
  }
}

function buildKeyboard() {
  var kb = document.getElementById('keyboard');
  kb.innerHTML = '';
  keyEls = {};
  for (var r = 0; r < KEY_ROWS.length; r++) {
    var row = el('div', 'krow');
    for (var i = 0; i < KEY_ROWS[r].length; i++) {
      var k = KEY_ROWS[r][i];
      var label = k === 'ENTER' ? '\u2713' : (k === 'BACK' ? '\u2190' : k.toUpperCase());
      var cls = 'key' + (k === 'ENTER' || k === 'BACK' ? ' wide' : '') + (k.length === 2 ? ' digraph' : '');
      var b = el('div', cls, label);
      b.setAttribute('data-key', k);
      b.onclick = keyHandler(k);
      row.appendChild(b);
      keyEls[k] = b;
    }
    kb.appendChild(row);
  }
}

function keyHandler(k) { return function () { pressKey(k); }; }

function setCell(c, text, state, base) {
  var cls = base + (state ? ' ' + state : '');
  if (text.length === 2) { cls += ' l2'; } else if (text.length > 2) { cls += ' l3'; }
  if (c.className !== cls) { c.className = cls; }
  var shown = text;
  if (state === MARK.emptyok) { shown = '\u2013'; }
  if (state === MARK.missing) { shown = '?'; }
  var sig = (state || '') + '|' + shown;
  if (c.getAttribute('data-t') !== sig) {
    c.innerHTML = '';
    c.appendChild(document.createTextNode(shown));
    if (state === MARK.present) { c.appendChild(el('span', 'tag', '\u25a1')); }
    if (state === MARK.absent) { c.appendChild(el('span', 'tag', '\u00d7')); }
    c.setAttribute('data-t', sig);
  }
}

function renderRows() {
  var live = game.over ? null : wordSlots(inputWord());
  for (var r = 0; r < MAX_ROWS; r++) {
    for (var i = 0; i < SLOTS; i++) {
      var base = 'cell' + (i % 3 === 1 ? ' vowel' : '');
      if (r < game.rows.length) {
        setCell(cells[r][i], game.rows[r].slots[i], game.rows[r].marks[i], base);
      } else if (r === game.rows.length && live) {
        setCell(cells[r][i], live[i], live[i] ? 'typed' : 'open', base);
      } else {
        setCell(cells[r][i], '', '', base);
      }
    }
  }
}

function renderKeys() {
  for (var k in keyEls) {
    if (!keyEls.hasOwnProperty(k)) { continue; }
    var b = keyEls[k];
    var cls = 'key' + (k === 'ENTER' || k === 'BACK' ? ' wide' : '') + (k.length === 2 ? ' digraph' : '');
    if (game.keys[k]) { cls += ' ' + game.keys[k]; }
    if (b.className !== cls) { b.className = cls; }
  }
}

function render() {
  renderRows();
  renderKeys();
  var daily = document.getElementById('tab-harian');
  daily.innerHTML = '';
  daily.appendChild(document.createTextNode('Harian #' + todayNumber()));
  daily.className = 'tab' + (game.mode === 'harian' ? ' on' : '');
  document.getElementById('tab-latihan').className = 'tab' + (game.mode === 'latihan' ? ' on' : '');
  document.getElementById('btn-baru').style.display = game.mode === 'latihan' ? '' : 'none';
}

function showMessage(text, ms) {
  var m = document.getElementById('message');
  m.innerHTML = '';
  m.appendChild(document.createTextNode(text));
  if (messageTimer) { clearTimeout(messageTimer); messageTimer = null; }
  if (ms) { messageTimer = setTimeout(clearMessage, ms); }
}

function clearMessage() {
  if (messageTimer) { clearTimeout(messageTimer); messageTimer = null; }
  if (game && game.over) { return; }
  document.getElementById('message').innerHTML = '&nbsp;';
}

/* ---------- dialogs ---------- */

function openModal(id) { document.getElementById(id).style.display = 'block'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }

function miniRow(guess, answer) {
  var gs = wordSlots(guess), marks = evaluate(gs, wordSlots(answer));
  var html = '<div class="row mini">';
  for (var s = 0; s < SYLLABLES; s++) {
    html += '<div class="syl">';
    for (var t = 0; t < 3; t++) {
      var i = s * 3 + t, txt = gs[i], st = marks[i];
      if (st === MARK.emptyok) { txt = '\u2013'; }
      if (st === MARK.missing) { txt = '?'; }
      var tag = st === MARK.present ? '<span class="tag">\u25a1</span>' : (st === MARK.absent ? '<span class="tag">\u00d7</span>' : '');
      html += '<div class="cell' + (t === 1 ? ' vowel' : '') + ' ' + st + (txt.length > 1 ? ' l2' : '') + '">' + txt + tag + '</div>';
    }
    html += '</div>';
  }
  return html + '</div>';
}

function legendCell(cls, txt, tag) {
  return '<div class="cell ' + cls + '">' + txt + (tag ? '<span class="tag">' + tag + '</span>' : '') + '</div>';
}

function showHelp() {
  var h = '';
  h += '<h2>Cara main</h2>';
  h += '<p>Tebak kata <b>tiga suku kata</b> dalam enam kesempatan.</p>';
  h += '<p>Ketik kata lalu tekan <b>\u2713</b>. Kata langsung dipecah per suku kata. ' +
       'Tiap suku punya tiga kotak: huruf <b>awal</b>, <b>vokal</b> (kotak bulat), dan huruf <b>akhir</b>.</p>';
  h += '<table class="legend">';
  h += '<tr><td>' + legendCell('correct', 'M') + '</td><td>Hitam: huruf benar di kotak ini.</td></tr>';
  h += '<tr><td>' + legendCell('present', 'A', '\u25a1') + '</td><td>Abu-abu: ada di kata, tapi di kotak lain.</td></tr>';
  h += '<tr><td>' + legendCell('absent', 'R', '\u00d7') + '</td><td>Silang: tidak ada di kata.</td></tr>';
  h += '<tr><td>' + legendCell('emptyok', '\u2013') + '</td><td>Kotak ini memang kosong.</td></tr>';
  h += '<tr><td>' + legendCell('missing', '?') + '</td><td>Kotak ini seharusnya berisi huruf.</td></tr>';
  h += '</table>';
  h += '<p>Contoh: jawabannya <b>' + prettySplit('jendela').toUpperCase() + '</b>, tebakan <b>' +
       prettySplit('kelapa').toUpperCase() + '</b>:</p>';
  h += miniRow('kelapa', 'jendela');
  h += '<p><b>NG, NY, SY, KH</b> dihitung satu bunyi. Kata berimbuhan dan ' +
       'akhiran -ku, -mu, -nya, -lah, -kah, -pun boleh dipakai untuk menebak.</p>';
  h += '<p><b>Harian</b>: satu kata yang sama setiap hari. <b>Latihan</b>: kata acak, sepuasnya.</p>';
  h += '<h2>Tentang</h2>';
  h += '<p class="small">KRangkai, tebak kata untuk Kindle. Daftar kata disusun dari data KBBI (Badan Bahasa) ' +
       'dan frekuensi kata dari wordfreq dan FrequencyWords. ' +
       'Cara pasang di Kindle mengikuti KWordle karya kurizu (lisensi MIT). ' +
       ANSWERS.length + ' kata jawaban, ' + GUESS3.length + ' kata tebakan.</p>';
  document.getElementById('help-content').innerHTML = h;
  openModal('help-modal');
}

function showStats() {
  var key = 'stats-' + (game ? game.mode : 'harian');
  var st = load(key, emptyStats());
  var pct = st.played ? Math.round(st.won * 100 / st.played) : 0;
  var h = '<h2>Statistik ' + (game && game.mode === 'latihan' ? 'Latihan' : 'Harian') + '</h2>';
  h += '<table class="stats"><tr>';
  h += '<td><b>' + st.played + '</b><br>main</td>';
  h += '<td><b>' + pct + '</b><br>% menang</td>';
  h += '<td><b>' + st.streak + '</b><br>beruntun</td>';
  h += '<td><b>' + st.maxStreak + '</b><br>terbaik</td>';
  h += '</tr></table>';
  h += '<h3>Sebaran tebakan</h3>';
  var max = 1, i;
  for (i = 0; i < st.dist.length; i++) { if (st.dist[i] > max) { max = st.dist[i]; } }
  for (i = 0; i < st.dist.length; i++) {
    var w = Math.max(8, Math.round(st.dist[i] * 100 / max));
    var mine = game && game.over && game.won && game.rows.length === i + 1;
    h += '<div class="dist"><span class="n">' + (i + 1) + '</span><span class="barwrap">' +
         '<span class="bar' + (mine ? ' mine' : '') + '" style="width:' + w + '%">' + st.dist[i] + '</span></span></div>';
  }
  if (game && game.over) {
    h += '<p class="answer">Jawaban: <b>' + prettySplit(game.answer).toUpperCase() + '</b></p>';
    h += game.mode === 'harian'
      ? '<p>Kata baru besok. Mau lanjut? Coba <b>Latihan</b>.</p>'
      : '<p>Tekan <b>Kata baru</b> untuk main lagi.</p>';
  }
  document.getElementById('stats-content').innerHTML = h;
  openModal('stats-modal');
}

/* ---------- layout ---------- */

// Size everything from one number so it fits any Kindle (600 px to 1860 px wide)
// and also looks right in a desktop browser. Every length in main.css is in rem.
function fitScreen() {
  var w = window.innerWidth || document.documentElement.clientWidth || 600;
  var h = window.innerHeight || document.documentElement.clientHeight || 800;
  var unit = Math.min(w / 25, h / 35.5);
  if (unit < 10) { unit = 10; }
  document.documentElement.style.fontSize = unit.toFixed(2) + 'px';
  centerApp();
}

// Split leftover height above and below the game instead of leaving it all at the bottom.
function centerApp() {
  var app = document.getElementById('app');
  if (!app) { return; }
  app.style.marginTop = '0px';
  var h = window.innerHeight || document.documentElement.clientHeight || 800;
  var spare = h - app.offsetHeight;
  app.style.marginTop = (spare > 0 ? Math.floor(spare / 2) : 0) + 'px';
}

/* ---------- start ---------- */

function onPageLoad() {
  fitScreen();
  window.onresize = function () { fitScreen(); };
  buildBoard();
  buildKeyboard();
  document.onkeydown = function (e) {
    e = e || window.event;
    if (e.ctrlKey || e.metaKey || e.altKey) { return true; }
    var anyOpen = document.getElementById('help-modal').style.display === 'block' ||
                  document.getElementById('stats-modal').style.display === 'block';
    var code = e.keyCode || e.which;
    if (anyOpen) {
      if (code === 27 || code === 13) { closeModal('help-modal'); closeModal('stats-modal'); return false; }
      return true;
    }
    if (code === 13) { pressKey('ENTER'); return false; }
    if (code === 8 || code === 46) { pressKey('BACK'); return false; }
    if (code >= 65 && code <= 90) { pressKey(String.fromCharCode(code).toLowerCase()); return false; }
    return true;
  };
  var mode = load('mode', 'harian');
  if (mode === 'latihan') { startPractice(false); } else { startDaily(); }
  centerApp();
  if (!load('seen-help', false)) { save('seen-help', true); showHelp(); }
}

function chooseMode(mode) {
  save('mode', mode);
  if (mode === 'latihan') { startPractice(false); } else { startDaily(); }
}

function newPractice() {
  save('mode', 'latihan');
  startPractice(true);
}
