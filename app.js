const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const pressed = (button, value) => button?.setAttribute('aria-pressed', String(!!value));

const body = document.body;
const SIM_SPEEDS = [0.7, 1.0, 1.8];

let model = null;
let loadingModel = false;
let loadError = null;
let loadFraction = 0;
let reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;

let activeTab = 'exterior'; // 'exterior' | 'interior_3d' | 'vr_pano' | 'dollhouse' | 'accord'
let viewMode3d = 'exterior';
let station3d = null;
let preset = 'sw';
let orbit = false;
let night = false;
let flyTourActive = false;
let accordActive = false;
let simSpeedIdx = 1;
let tipTimer = 0;
let toastTimer = 0;

const STATION_LABELS = {
  '1f_garage': '1F 西南车库 · 缓坡与视野',
  '2f_terrace': '2F 94㎡ 分户大露台',
  '3f_living': '3F 中空挑高客厅',
  '3f_bar': '客餐交界 · 橡木吧台',
  '3f_dining': '3F 全景餐厅',
  '3f_bath': '3F 干湿分离公卫',
  '4f_mezzanine': '4F 玻璃回廊俯瞰',
};

function notice(msg, ms = 2200) {
  const el = $('#toast');
  clearTimeout(toastTimer);
  el.textContent = msg;
  el.hidden = false;
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function showTip(msg, ms = 3600) {
  const el = $('#gestureTip');
  clearTimeout(tipTimer);
  if (!msg) { el.hidden = true; return; }
  el.textContent = msg;
  el.hidden = false;
  tipTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function renderStatus() {
  const done = !loadError && loadFraction >= 1;
  $('#load').hidden = done;
  $('#retry').hidden = !loadError;
  $('#loadBar').hidden = !!loadError;
  $('#loadBar').value = loadFraction;
  $('#loadText').textContent = loadError || '正在载入 3D 实模 · ' + Math.round(loadFraction * 100) + '%';
}

function modelFailed(error) {
  console.error(error);
  loadError = /webgl/i.test(error?.message || '')
    ? '当前浏览器未开启 WebGL 图形加速，请刷新或更换浏览器打开。'
    : '3D 建筑实模加载失败，请点击重试。';
  renderStatus();
}

function syncUI() {
  activeTab = accordActive ? 'accord' : viewMode3d;

  for (const btn of all('[data-tab]')) {
    pressed(btn, btn.dataset.tab === activeTab);
  }
  $('#subExterior').hidden = activeTab !== 'exterior';
  $('#subInterior').hidden = activeTab !== 'interior_3d';
  $('#subVr').hidden = activeTab !== 'vr_pano';
  $('#subDollhouse').hidden = activeTab !== 'dollhouse';
  $('#subAccord').hidden = activeTab !== 'accord';

  for (const btn of all('[data-preset]')) pressed(btn, btn.dataset.preset === preset);
  for (const btn of all('[data-station]')) pressed(btn, btn.dataset.station === station3d);
  for (const btn of all('[data-vr]')) pressed(btn, btn.dataset.vr === station3d);

  pressed($('#orbit'), orbit);
  pressed($('#flyTour'), flyTourActive);
  $('#flyTour').innerHTML = icon(flyTourActive ? 'pause' : 'play') + '<span>' + (flyTourActive ? '暂停导览' : '穿窗导览') + '</span>';

  const pill = $('#statusPill');
  const txt = $('#statusText');
  if (flyTourActive) {
    pill.hidden = false;
  } else if (activeTab === 'interior_3d' && station3d) {
    txt.textContent = STATION_LABELS[station3d] || '室内真 3D 漫游';
    pill.hidden = false;
  } else if (activeTab === 'vr_pano') {
    txt.textContent = (STATION_LABELS[station3d] || '3F 室内') + ' · 360°实景';
    pill.hidden = false;
  } else if (activeTab === 'dollhouse') {
    txt.textContent = '3F / 2F 玩偶屋剖切视图';
    pill.hidden = false;
  } else {
    pill.hidden = true;
  }
}

function syncAccordHud(st) {
  accordActive = !!st?.active;
  if (!accordActive) {
    syncUI();
    return;
  }
  const gearEl = $('#simGear');
  gearEl.textContent = st.gear > 0 ? 'D' : (st.gear < 0 ? 'R' : 'P');
  gearEl.className = 'simGear' + (st.gear < 0 ? ' rev' : (st.gear === 0 ? ' park' : ''));
  $('#simPhase').textContent = st.phase || st.title || '雅阁出入库模拟';

  const clr = Math.round((st.clearCm || 0) * 10) / 10;
  const clearEl = $('#simClear');
  clearEl.textContent = '余量 ' + clr.toFixed(1) + ' cm · ' + (st.obstacle || '');
  clearEl.className = 'simClear ' + (clr >= 20 ? 'ok' : (clr >= 12 ? 'warn' : 'tight'));

  const pct = Math.round((st.progress || 0) * 1000);
  $('#simScrub').value = pct;
  $('#simScrubFill').style.width = (pct / 10).toFixed(1) + '%';
  $('#simPlay').innerHTML = icon(st.playing ? 'pause' : 'play');

  for (const btn of all('[data-sim-mode]')) pressed(btn, btn.dataset.simMode === st.modeId);
  for (const btn of all('[data-sim-cam]')) pressed(btn, btn.dataset.simCam === st.camMode);
  syncUI();
}

async function bootModel() {
  if (model || loadingModel) return;
  loadingModel = true;
  loadError = null;
  loadFraction = 0;
  renderStatus();
  try {
    const { createModel } = await import('./model.js');
    model = createModel({
      container: $('#model'),
      reducedMotion: () => reduced,
      onLoad(fraction) {
        loadFraction = fraction;
        renderStatus();
      },
      onReady() {
        syncUI();
        showTip('单指拖动旋转 · 双指缩放 · 点击底部「室内」或「雅阁」体验', 4000);
      },
      onError: modelFailed,
      onOrientation(deg) {
        $('#needle').setAttribute('transform', 'rotate(' + (-deg) + ')');
      },
      onOrbitChange(val) {
        orbit = val;
        syncUI();
      },
      onPresetChange(id) {
        preset = id;
        syncUI();
      },
      onViewModeChange(m) {
        viewMode3d = m;
        if (m === 'interior_3d') showTip('拖动环视 · 点击地面光环自由走动', 3200);
        else if (m === 'vr_pano') showTip('360° 照片级实景 · 拖动环视或点悬浮箭头换房', 3200);
        syncUI();
      },
      onStationChange(st) {
        station3d = st;
        syncUI();
      },
      onTourStatus({ active, label }) {
        flyTourActive = active;
        if (label) $('#statusText').textContent = label;
        syncUI();
      },
      onAccordStatus: syncAccordHud,
    });
    model.setActive(true);
    if (night) model.setNight(true);
  } catch (err) {
    modelFailed(err);
  } finally {
    loadingModel = false;
  }
}

function toggleNight() {
  night = !night;
  body.classList.toggle('night', night);
  pressed($('#themeToggle'), night);
  $('#themeToggle').innerHTML = icon(night ? 'sun' : 'moon');
  $('#themeToggle').title = night ? '切回日间光照' : '切换蓝调夜景';
  model?.setNight(night);
}

function setClean(enable) {
  body.classList.toggle('clean', enable);
  $('#restoreUi').hidden = !enable;
}

// Top bar controls
$('#themeToggle').onclick = toggleNight;
$('#compass').onclick = () => {
  model?.resetNorth();
  notice('已正北复位', 1300);
};
$('#hideUi').onclick = () => setClean(true);
$('#restoreUi').onclick = () => setClean(false);
$('#reload').onclick = () => {
  model?.dispose();
  model = null;
  bootModel();
};

// Main 5-tab switcher
for (const btn of all('[data-tab]')) {
  btn.onclick = () => {
    if (!model?.getState?.().loaded) return;
    const tab = btn.dataset.tab;
    if (tab === 'accord') {
      if (!accordActive) model.openAccordSim('rev_in_west');
      return;
    }
    if (accordActive) model.closeAccordSim(tab !== 'exterior');
    if (tab === 'exterior') {
      if (!accordActive) model.flyOutside('sw');
    } else if (tab === 'interior_3d') {
      if (viewMode3d === 'vr_pano') model.exitVRTo3D();
      else if (viewMode3d !== 'interior_3d') model.flyToStation(station3d || '3f_living');
    } else if (tab === 'vr_pano') {
      model.enterVRPano(station3d);
    } else if (tab === 'dollhouse') {
      model.toggleDollhouse(true);
    }
  };
}

// Exterior context actions
$('#flyTour').onclick = () => model?.toggleFlyTour();
$('#orbit').onclick = () => model?.setOrbit(!orbit);
for (const btn of all('[data-preset]')) {
  btn.onclick = () => {
    preset = btn.dataset.preset;
    orbit = false;
    model?.setPreset(preset);
    syncUI();
  };
}

// Interior & VR station selectors
for (const btn of all('[data-station]')) {
  btn.onclick = () => model?.flyToStation(btn.dataset.station);
}
for (const btn of all('[data-vr]')) {
  btn.onclick = () => model?.enterVRPano(btn.dataset.vr);
}

// Accord simulator controls
$('#simPlay').onclick = () => model?.toggleAccordPlay();
$('#simScrub').oninput = () => model?.setAccordProgress(Number($('#simScrub').value) / 1000);
$('#simSpeed').onclick = () => {
  simSpeedIdx = (simSpeedIdx + 1) % SIM_SPEEDS.length;
  const sp = SIM_SPEEDS[simSpeedIdx];
  $('#simSpeed').textContent = sp + '×';
  model?.setAccordSpeed(sp);
};
for (const btn of all('[data-sim-mode]')) {
  btn.onclick = () => model?.setAccordMode(btn.dataset.simMode);
}
for (const btn of all('[data-sim-cam]')) {
  btn.onclick = () => model?.setAccordCam(btn.dataset.simCam);
}

// Keyboard shortcuts (desktop convenience)
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if (e.key === 'Escape' && body.classList.contains('clean')) {
    setClean(false);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'h') setClean(!body.classList.contains('clean'));
  else if (k === ' ' && !e.target.closest('button,input')) {
    e.preventDefault();
    if (accordActive) model?.toggleAccordPlay();
    else model?.toggleFlyTour();
  } else if (k === 'n') toggleNight();
});

window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', e => {
  reduced = e.matches;
});

syncUI();
bootModel();
