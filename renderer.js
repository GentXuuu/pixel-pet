// ============================================================================
//  Pixel Pet Electron — Renderer
// ============================================================================

// ── Constants ──────────────────────────────────────────────────────────────
const GRID = 48;
const SCALE = 4;
const BG_TOLERANCE = 40;
const DEFAULT_HABITS = [
  '在 Zotero 中精读并归档一篇文献',
  '优化与整理一段 R 脚本代码注释',
  '检查 AutoDL 服务器或 Mac 运行状态',
  '专注推进当前核心研究 25 分钟',
  '离开屏幕，做 3 分钟肩颈拉伸',
  '复盘今日核心数据与模型进度',
];
const DEFAULT_TIMES = ['13:00', '14:00', '15:00', '16:00', '17:00'];
const MASTERY_COUNT = 21;

// ── State ──────────────────────────────────────────────────────────────────
let state = null;
let isExpanded = false;
let remindedSlots = {};
let lastNotifiedDate = '';

// ── Helpers ────────────────────────────────────────────────────────────────
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
function formatTime(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
function parseTime(str) { const p = str.split(':'); return +p[0] * 60 + +p[1]; }

// ── IPC Data ───────────────────────────────────────────────────────────────
async function loadData() { state = await window.electronAPI.loadData(); }
async function saveData() { await window.electronAPI.saveData(state); }

// ── Custom Times Helper ────────────────────────────────────────────────────
function getCustomTimes() {
  try {
    const raw = localStorage.getItem('petTimes');
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) return arr.sort();
    }
  } catch (e) {}
  return [...DEFAULT_TIMES];
}

// ============================================================================
//  BACKGROUND REMOVAL
// ============================================================================
function removeBackground(canvas) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  function sample(x, y) {
    const i = (y * w + x) * 4;
    return { r: data[i], g: data[i + 1], b: data[i + 2] };
  }

  const corners = [sample(0, 0), sample(w - 1, 0), sample(0, h - 1), sample(w - 1, h - 1)];
  const bg = {
    r: corners.reduce((s, c) => s + c.r, 0) / 4,
    g: corners.reduce((s, c) => s + c.g, 0) / 4,
    b: corners.reduce((s, c) => s + c.b, 0) / 4,
  };

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - bg.r;
    const dg = data[i + 1] - bg.g;
    const db = data[i + 2] - bg.b;
    if (Math.sqrt(dr * dr + dg * dg + db * db) < BG_TOLERANCE) {
      data[i + 3] = 0;
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

// ============================================================================
//  PET RENDERING
// ============================================================================
const petCanvas = document.getElementById('petCanvas');
const petImg = document.getElementById('petImg');
const pctx = petCanvas.getContext('2d');
pctx.imageSmoothingEnabled = false;

function applyScale() {
  const size = state.petScale;
  petCanvas.style.width = size + 'px';
  petCanvas.style.height = size + 'px';
  petImg.style.width = size + 'px';
  petImg.style.height = size + 'px';
  syncWindowSize();
}

function syncWindowSize() {
  const size = state.petScale;
  const panel = document.getElementById('panel');
  if (panel.style.display !== 'none') {
    const totalW = Math.max(size + 16, 438);
    const totalH = Math.max(size + 16, 448);
    window.electronAPI.resizeWindow(totalW, totalH);
  } else {
    window.electronAPI.resizeWindow(size + 16, size + 16);
  }
}

function renderPet() {
  const mode = localStorage.getItem('petMode') || 'pixel';
  if (mode === 'original') {
    const original = localStorage.getItem('petImageOriginal');
    petCanvas.style.display = 'none';
    petImg.style.display = 'block';
    if (original) petImg.src = original;
  } else {
    const stored = localStorage.getItem('petImage');
    petCanvas.style.display = 'block';
    petImg.style.display = 'none';
    petCanvas.width = petCanvas.height = GRID * SCALE;
    if (stored) {
      const img = new Image();
      img.onload = () => {
        pctx.clearRect(0, 0, GRID * SCALE, GRID * SCALE);
        pctx.drawImage(img, 0, 0, GRID * SCALE, GRID * SCALE);
      };
      img.src = stored;
    } else {
      pctx.clearRect(0, 0, GRID * SCALE, GRID * SCALE);
    }
  }
  applyScale();
}

// ============================================================================
//  PHOTO UPLOAD → PIXEL ART CONVERSION
// ============================================================================
function processAndStoreImages(sourceImg) {
  const doRemoveBg = localStorage.getItem('petRemoveBg') === '1';
  const size = Math.min(sourceImg.width, sourceImg.height);
  const sx = (sourceImg.width - size) / 2;
  const sy = (sourceImg.height - size) / 2;

  // ── Original version (center-cropped 1:1, for <img> display) ──
  const origCanvas = document.createElement('canvas');
  origCanvas.width = GRID * SCALE;
  origCanvas.height = GRID * SCALE;
  const octx = origCanvas.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(sourceImg, sx, sy, size, size, 0, 0, GRID * SCALE, GRID * SCALE);
  if (doRemoveBg) removeBackground(origCanvas);
  localStorage.setItem('petImageOriginal', origCanvas.toDataURL('image/png'));

  // ── Pixel version (downsampled, for <canvas> display) ──
  const small = document.createElement('canvas');
  small.width = GRID; small.height = GRID;
  const sctx = small.getContext('2d');
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(sourceImg, sx, sy, size, size, 0, 0, GRID, GRID);
  if (doRemoveBg) removeBackground(small);

  const big = document.createElement('canvas');
  big.width = GRID * SCALE; big.height = GRID * SCALE;
  const bctx = big.getContext('2d');
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, GRID, GRID, 0, 0, GRID * SCALE, GRID * SCALE);

  localStorage.setItem('petImage', big.toDataURL('image/png'));
  localStorage.setItem('petMode', 'pixel');
  renderPet();
  showToast('宠物形象已更新！');
}

function setupPhotoUpload() {
  const fileInput = document.getElementById('photoInput');
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      // Keep raw file for GIF playback when bg removal is off
      if (localStorage.getItem('petRemoveBg') !== '1') {
        localStorage.setItem('petImageOriginal', reader.result);
      }

      const img = new Image();
      img.onload = () => {
        if (localStorage.getItem('petRemoveBg') === '1') {
          // Process with bg removal (overwrites raw original)
          processAndStoreImages(img);
        } else {
          // No bg removal: raw kept above, only generate pixel version
          const size = Math.min(img.width, img.height);
          const sx = (img.width - size) / 2;
          const sy = (img.height - size) / 2;

          const small = document.createElement('canvas');
          small.width = GRID; small.height = GRID;
          const sctx = small.getContext('2d');
          sctx.imageSmoothingEnabled = false;
          sctx.drawImage(img, sx, sy, size, size, 0, 0, GRID, GRID);

          const big = document.createElement('canvas');
          big.width = GRID * SCALE; big.height = GRID * SCALE;
          const bctx = big.getContext('2d');
          bctx.imageSmoothingEnabled = false;
          bctx.drawImage(small, 0, 0, GRID, GRID, 0, 0, GRID * SCALE, GRID * SCALE);

          localStorage.setItem('petImage', big.toDataURL('image/png'));
          localStorage.setItem('petMode', 'pixel');
          renderPet();
          showToast('宠物形象已更新！');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    fileInput.value = '';
  });
}

function triggerUpload() {
  document.getElementById('photoInput').click();
}

// ============================================================================
//  TASK SYSTEM
// ============================================================================
function generateDailyTasks(dateStr) {
  const times = getCustomTimes();
  const sorted = [...state.habits].sort((a, b) => a.completeCount - b.completeCount);
  const count = Math.min(times.length, sorted.length);
  const picked = sorted.slice(0, count);
  return picked.map((h, i) => ({
    slot: i,
    text: h.text,
    time: parseTime(times[i]),
    done: false,
  }));
}

function getTodayTasks() {
  const date = todayStr();
  if (!state.dailyTasks[date]) {
    state.dailyTasks[date] = generateDailyTasks(date);
    saveData();
  }
  return state.dailyTasks[date];
}

async function completeTask(slotIndex) {
  const date = todayStr();
  const tasks = getTodayTasks();
  const task = tasks[slotIndex];
  if (!task || task.done) return;
  if (nowMinutes() < task.time) return;

  task.done = true;
  const habit = state.habits.find(h => h.text === task.text);
  if (habit) habit.completeCount++;

  if (!state.history[date]) state.history[date] = { completed: 0, total: tasks.length };
  state.history[date].completed++;

  await saveData();
  renderAll();
}

// ============================================================================
//  UI RENDERING
// ============================================================================
function renderTasks() {
  const tasks = getTodayTasks();
  const nowMin = nowMinutes();
  const list = document.getElementById('taskList');
  let html = '';
  tasks.forEach((t, i) => {
    const unlocked = nowMin >= t.time;
    let cls = 'task-item';
    if (!unlocked) cls += ' locked';
    if (t.done) cls += ' done';
    html += `<div class="${cls}" data-slot="${i}">
      <span class="task-time">${formatTime(t.time)}</span>
      <span class="task-text">${t.text}</span>
      <span class="task-check">${t.done ? '✅' : unlocked ? '⬜' : '🔒'}</span>
    </div>`;
  });
  if (tasks.every(t => t.done)) {
    html += '<div style="text-align:center;padding:10px;font-size:8px;color:#6BCB77">🎉 今日全部完成！</div>';
  }
  list.innerHTML = html;
  list.querySelectorAll('.task-item:not(.locked):not(.done)').forEach(el => {
    el.addEventListener('click', () => completeTask(parseInt(el.dataset.slot)));
  });

  const totalHabits = state.habits.length;
  const mastered = state.habits.filter(h => h.completeCount >= MASTERY_COUNT).length;
  const ps = document.getElementById('progressSummary');
  ps.innerHTML = `<span class="ps-icon">📊</span>
    <span class="ps-text">共 <span class="ps-highlight">${totalHabits}</span> 个习惯 · <span class="ps-highlight">${mastered}</span> 个已达成</span>`;
}

function renderSettings() {
  const body = document.getElementById('settingsBody');
  let html = '';

  // Upload section
  html += `<div class="upload-section settings-section">
    <button class="pixel-btn" id="uploadBtn">📷 上传照片</button>
  </div>`;

  // Display settings
  html += `<div class="settings-section"><h3 style="color:#FFD93D">🎨 显示</h3>
    <div class="toggle-row">
      <span class="toggle-label">像素风</span>
      <div class="toggle-switch${(localStorage.getItem('petMode') || 'pixel') === 'pixel' ? ' on' : ''}" id="modeToggle"></div>
    </div>
    <div class="toggle-row">
      <span class="toggle-label">智能抠图</span>
      <div class="toggle-switch${localStorage.getItem('petRemoveBg') === '1' ? ' on' : ''}" id="bgToggle"></div>
    </div>
    <div class="scale-row">
      <span class="scale-label">大小</span>
      <input type="range" class="scale-slider" id="scaleSlider" min="40" max="200" value="${state.petScale}">
      <span class="scale-val" id="scaleVal">${state.petScale}px</span>
    </div>
  </div>`;

  // Time settings
  const times = getCustomTimes();
  html += `<div class="settings-section"><h3 style="color:#FFD93D">⏰ 打卡时间</h3>
    <div class="time-list">`;
  times.forEach((t, i) => {
    html += `<div class="time-edit-row">
      <input type="time" class="time-input" data-index="${i}" value="${t}">
      <button class="time-del-btn" data-index="${i}"${times.length <= 1 ? ' disabled style="opacity:.3;cursor:not-allowed"' : ''}>×</button>
    </div>`;
  });
  html += `</div>
    <div class="time-add-row">
      <input type="time" class="time-input-new" id="timeInputNew" value="09:00">
      <button class="time-add-btn pixel-btn" id="timeAddBtn">+</button>
    </div>
  </div>`;

  // Habit management
  html += `<div class="settings-section"><h3 style="color:#6BCB77">📝 习惯管理</h3>
    <div class="habit-list">`;
  state.habits.forEach((h, i) => {
    const mastered = h.completeCount >= MASTERY_COUNT;
    html += `<div class="habit-row${mastered ? ' mastered' : ''}" data-index="${i}">
      ${mastered ? '<span class="habit-crown">👑</span>' : ''}
      <span class="habit-text" title="${h.text.replace(/"/g, '&quot;')}">${h.text}</span>
      <span class="habit-count">已完成:${h.completeCount}次</span>
      <button class="habit-del-btn" data-index="${i}">×</button>
    </div>`;
  });
  html += `</div>
    <div class="habit-add-row">
      <input type="text" class="habit-input" id="habitInput" placeholder="新习惯..." maxlength="60">
      <button class="habit-add-btn pixel-btn" id="habitAddBtn">+</button>
    </div>
  </div>`;

  body.innerHTML = html;

  // Upload button
  document.getElementById('uploadBtn').addEventListener('click', triggerUpload);

  // Mode toggle
  document.getElementById('modeToggle').addEventListener('click', function () {
    this.classList.toggle('on');
    const mode = this.classList.contains('on') ? 'pixel' : 'original';
    localStorage.setItem('petMode', mode);
    renderPet();
  });

  // Background removal toggle
  document.getElementById('bgToggle').addEventListener('click', function () {
    this.classList.toggle('on');
    localStorage.setItem('petRemoveBg', this.classList.contains('on') ? '1' : '0');
  });

  // Scale slider
  document.getElementById('scaleSlider').addEventListener('input', function () {
    state.petScale = parseInt(this.value);
    document.getElementById('scaleVal').textContent = state.petScale + 'px';
    applyScale();
    saveData();
  });

  // Time inputs — change
  body.querySelectorAll('.time-input').forEach(input => {
    input.addEventListener('change', () => {
      const times = getCustomTimes();
      times[parseInt(input.dataset.index)] = input.value;
      times.sort();
      localStorage.setItem('petTimes', JSON.stringify(times));
      const date = todayStr();
      delete state.dailyTasks[date];
      saveData();
      renderSettings();
    });
  });

  // Time delete
  body.querySelectorAll('.time-del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const times = getCustomTimes();
      if (times.length <= 1) return;
      times.splice(parseInt(btn.dataset.index), 1);
      localStorage.setItem('petTimes', JSON.stringify(times));
      const date = todayStr();
      delete state.dailyTasks[date];
      saveData();
      renderSettings();
    });
  });

  // Time add
  document.getElementById('timeAddBtn').addEventListener('click', () => {
    const input = document.getElementById('timeInputNew');
    const val = input.value;
    if (!val) return;
    const times = getCustomTimes();
    times.push(val);
    times.sort();
    localStorage.setItem('petTimes', JSON.stringify(times));
    const date = todayStr();
    delete state.dailyTasks[date];
    saveData();
    renderSettings();
  });

  // Habit add — button
  document.getElementById('habitAddBtn').addEventListener('click', () => {
    const input = document.getElementById('habitInput');
    const val = input.value.trim();
    if (!val) return;
    state.habits.push({ text: val, completeCount: 0 });
    input.value = '';
    saveData().then(() => renderSettings());
  });

  // Habit add — Enter key
  document.getElementById('habitInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('habitAddBtn').click();
    }
  });

  // Habit delete
  body.querySelectorAll('.habit-del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.habits.splice(parseInt(btn.dataset.index), 1);
      saveData().then(() => renderSettings());
    });
  });
}

function renderAll() {
  renderPet();
  if (isExpanded) {
    renderTasks();
    renderSettings();
  }
}

// ============================================================================
//  PANEL EXPAND / COLLAPSE
// ============================================================================
async function expandPanel() {
  isExpanded = true;
  document.getElementById('panel').style.display = 'block';
  renderAll();
}

async function collapsePanel() {
  isExpanded = false;
  document.getElementById('panel').style.display = 'none';
  renderAll();
}

// ============================================================================
//  REMINDER SYSTEM
// ============================================================================
function showReminder(taskText) {
  new window.Notification('⏰ 桌宠提醒', {
    body: '时间到啦！当前任务：' + taskText,
  });
}

function checkReminders() {
  const date = todayStr();
  if (date !== lastNotifiedDate) {
    remindedSlots = {};
    lastNotifiedDate = date;
  }

  const currentMin = nowMinutes();
  const times = getCustomTimes();
  const tasks = state.dailyTasks[date];

  times.forEach((timeStr, i) => {
    const timeMin = parseTime(timeStr);
    if (currentMin !== timeMin) return;
    const key = date + '_' + timeStr;
    if (remindedSlots[key]) return;
    remindedSlots[key] = true;
    const taskText = tasks && tasks[i] ? tasks[i].text : '该打卡啦！';
    showReminder(taskText);
  });
}

// ── Debug: test reminder — bypasses ALL dedup logic ─────────────────────
function testAtTime(timeString) {
  var timeMin = parseTime(timeString);
  var date = todayStr();
  var times = getCustomTimes();
  var tasks = state.dailyTasks[date];

  console.log('=== testAtTime("' + timeString + '") [无敌模式] ===');
  console.log('Target minutes:', timeMin);
  console.log('Today:', date);
  console.log('Configured times:', times.join(', '));
  console.log('Tasks today:', tasks ? tasks.map(function(t) { return t.text; }).join(' | ') : '(none)');
  console.log('Current remindedSlots:', JSON.stringify(remindedSlots));

  var fired = 0;
  times.forEach(function(timeStr, i) {
    if (parseTime(timeStr) === timeMin) {
      fired++;
      var taskText = tasks && tasks[i] ? tasks[i].text : '该打卡啦！';
      console.log('✅ MATCH slot ' + i + ' (' + timeStr + '): ' + taskText + ' → 强制触发通知');
      showReminder(taskText);
    }
  });

  if (fired === 0) {
    console.log('❌ 未配置此时间点，当前时间点列表: ' + times.join(', '));
  } else {
    console.log('已触发 ' + fired + ' 条通知（已跳过所有防重复拦截）');
  }
  console.log('===============================');
}
window.testAtTime = testAtTime;

// ── Debug: clear ALL reminder records ───────────────────────────────────
function clearRecords() {
  remindedSlots = {};
  lastNotifiedDate = '';
  console.log('✅ 已清空所有提醒记录 (remindedSlots + lastNotifiedDate)');
}
window.clearRecords = clearRecords;

// ============================================================================
//  TOAST
// ============================================================================
function showToast(msg) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const t = document.createElement('div');
  t.className = 'toast pixel-box';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}

// ============================================================================
//  DRAG & CLICK  (pure JS, no CSS -webkit-app-region)
// ============================================================================
let dragActive = false;
let dragMoved = false;
let dragStartX = 0, dragStartY = 0;

const petArea = document.getElementById('petArea');

function onPetMouseDown(e) {
  dragActive = true;
  dragMoved = false;
  dragStartX = e.screenX;
  dragStartY = e.screenY;
  window.electronAPI.startDrag(e.screenX, e.screenY);
}
petCanvas.addEventListener('mousedown', onPetMouseDown);
petImg.addEventListener('mousedown', onPetMouseDown);

document.addEventListener('mousemove', (e) => {
  if (!dragActive) return;
  if (Math.abs(e.screenX - dragStartX) > 2 || Math.abs(e.screenY - dragStartY) > 2) {
    dragMoved = true;
  }
  window.electronAPI.moveDrag(e.screenX, e.screenY);
});

document.addEventListener('mouseup', () => {
  if (!dragActive) return;
  dragActive = false;
  if (!dragMoved) {
    isExpanded ? collapsePanel() : expandPanel();
  }
});

// Scroll-wheel zoom
petArea.addEventListener('wheel', (e) => {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -5 : 5;
  state.petScale = Math.max(40, Math.min(200, state.petScale + delta));
  applyScale();
  saveData();
  const slider = document.getElementById('scaleSlider');
  const val = document.getElementById('scaleVal');
  if (slider) slider.value = state.petScale;
  if (val) val.textContent = state.petScale + 'px';
}, { passive: false });

// Panel tab switching
document.querySelector('.panel-tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.panel-tab');
  if (!tab) return;
  e.stopPropagation();
  document.querySelectorAll('.panel-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
  document.getElementById('tab-' + tab.dataset.tab).style.display = 'block';
  renderAll();
});

// ============================================================================
//  INITIALIZATION
// ============================================================================
async function init() {
  await loadData();

  // First-run defaults
  let dirty = false;
  if (!state.habits || !Array.isArray(state.habits) || state.habits.length === 0) {
    state.habits = DEFAULT_HABITS.map(t => ({ text: t, completeCount: 0 }));
    dirty = true;
  }
  if (!state.dailyTasks) { state.dailyTasks = {}; dirty = true; }
  if (!state.history) { state.history = {}; dirty = true; }
  if (state.petScale === undefined || state.petScale === null) { state.petScale = 80; dirty = true; }
  if (dirty) await saveData();

  // Migrate old pet image from state to localStorage
  if (!localStorage.getItem('petImage') && state.petPixel) {
    localStorage.setItem('petImage', state.petPixel);
  } else if (!localStorage.getItem('petImage') && state.petImage) {
    localStorage.setItem('petImage', state.petImage);
  }
  if (!localStorage.getItem('petImageOriginal') && state.petImage) {
    localStorage.setItem('petImageOriginal', state.petImage);
  }
  if (!localStorage.getItem('petMode')) {
    localStorage.setItem('petMode', 'pixel');
  }
  if (localStorage.getItem('petRemoveBg') === null) {
    localStorage.setItem('petRemoveBg', '0');
  }

  // Migrate custom times from old state to localStorage
  if (!localStorage.getItem('petTimes') && state.customTimes) {
    localStorage.setItem('petTimes', JSON.stringify(state.customTimes));
  }
  if (!localStorage.getItem('petTimes')) {
    localStorage.setItem('petTimes', JSON.stringify(DEFAULT_TIMES));
  }

  // Prevent browser default image drag (fixes drag ghosting)
  [petCanvas, petImg].forEach(el => {
    el.addEventListener('dragstart', (e) => e.preventDefault());
  });

  setupPhotoUpload();
  renderPet();

  document.getElementById('panel').style.display = 'none';

  // Per-minute reminder check
  setInterval(checkReminders, 60000);
  checkReminders();
}

init();
