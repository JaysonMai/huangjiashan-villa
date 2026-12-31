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

let activeTab = 'exterior'; // 'exterior' | 'interior_3d' | 'dollhouse' | 'accord' | 'cctv_fpv'
let viewMode3d = 'exterior';
let station3d = null;
let cutFloor = '3f';
let preset = 'sw';
let orbit = false;
let night = false;
let cctvOn = false;
let hotwaterOn = true;
const gallery = $('#gallery');
let images = [];
let photo = 0;
let flyTourActive = false;
let accordActive = false;
let simSpeedIdx = 1;
let tipTimer = 0;
let toastTimer = 0;

const STATION_LABELS = {
  '1f_garage': '1F 西南车库 · 缓坡与视野',
  '2f_terrace': '2F 94㎡ 分户大露台',
  '2f_west': '2F 西户 · 两房一厅（原图布局）',
  '2f_east': '2F 东户 · 阳光客厅与东向主卧',
  '2f_lobby': '2F 公共梯厅 · 电梯与北侧入户',
  '3f_living': '3F 中空挑高客厅',
  '3f_bar': '客餐交界 · 橡木吧台',
  '3f_dining': '3F 全景餐厅',
  '3f_bath': '3F 干湿分离公卫',
  '4f_mezzanine': '4F 玻璃回廊俯瞰',
};

function notice(msg, ms = 2200) {
  const el = $('#toast');
  clearTimeout(toastTimer);
  $('#gestureTip').hidden = true;
  clearTimeout(tipTimer);
  el.textContent = msg;
  el.hidden = false;
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function showTip(msg, ms = 3600) {
  const el = $('#gestureTip');
  clearTimeout(tipTimer);
  if (!msg) { el.hidden = true; return; }
  $('#toast').hidden = true;
  clearTimeout(toastTimer);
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
    pressed(btn, btn.dataset.tab === (gallery.open ? 'gallery' : activeTab));
  }
  $('#subExterior').hidden = activeTab !== 'exterior';
  $('#subInterior').hidden = activeTab !== 'interior_3d';
  $('#subDollhouse').hidden = activeTab !== 'dollhouse';
  const monitoring = activeTab === 'cctv_fpv';
  $('#compass').title = monitoring ? '监控归位 (R)' : '指北复位';
  $('#compass').setAttribute('aria-label', $('#compass').title);
  $('#subCctv').hidden = $('#cctvOsd').hidden = !monitoring;
  $('#subAccord').hidden = activeTab !== 'accord';

  for (const btn of all('[data-preset]')) pressed(btn, btn.dataset.preset === preset);
  const note = $('#renovationNote');
  if (activeTab !== 'exterior') note.hidden = true;
  const section = activeTab === 'exterior' && ['site_context','rain','entry_first','entry_section','wind_terrace'].includes(preset);
  if (preset) {
    note.hidden = !section;
    if (section) {
      note.dataset.view = preset;
      const descriptions = {
        site_context: ['红框地块与周边', '沿邻房校正主巷与支巷 · 高度及路宽为示意'],
        rain: ['西立面雨水短移示意', '西墙一根主管 + 4F/2F 细支管 · 切回常规视角默认显示 V3.3 中庭隐身管'],
        entry_first: ['打开西入户门', '左手靠西墙起步 · 折返梯直达 3F · 入户厅通西车库'],
        entry_section: ['入户交通剖视', '西墙起步折返到 3F · 2F 只通北梯和电梯 · 电梯 1F—5F'],
        wind_terrace: ['二楼严格分户花槽', '墙边至栏杆 7 组满排饱满绿篱 · 零串户缺口 · 独立防风限位'],
      };
      const [title, hint] = descriptions[preset];
      note.querySelector('strong').textContent = title;
      note.querySelector('small').textContent = hint;
    }
  }
  for (const btn of all('[data-station]')) pressed(btn, btn.dataset.station === station3d);
  for (const btn of all('[data-cut]')) pressed(btn, btn.dataset.cut === cutFloor);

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
  } else if (activeTab === 'dollhouse') {
    txt.textContent = cutFloor === '2f' ? '2F 剖切 · 东西两套两房一厅 + 梯井' : '3F 剖切 · 挑空客厅与全景餐厅';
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
  gearEl.textContent = st.gear > 0 ? 'D' : (st.gear < 0 ? 'R' : (st.progress >= 1 ? 'P' : '停'));
  gearEl.className = 'simGear' + (st.gear < 0 ? ' rev' : (st.gear === 0 ? ' park' : ''));
  $('#simPhase').textContent = st.phase || st.title || '出入库模拟';

  const clr = st.minClearCm;
  const clearEl = $('#simClear');
  const mirror = st.mirrorsFolded ? '需收镜' : st.foldRecommended ? '建议收镜' : '展镜';
  clearEl.textContent = `最小余量 ${clr.toFixed(1)} cm · 换向 ${st.shifts} 把 · ${mirror}`;
  clearEl.title = `${st.obstacle} · 当前余量 ${st.clearCm.toFixed(1)} cm · 展镜最小 ${st.mirrorCm.toFixed(1)} cm`;
  for (const btn of all('[data-sim-vehicle]')) pressed(btn, btn.dataset.simVehicle === st.vehicleId);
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
    const { createModel } = await import('./model.js?v=20261231v32');
    model = createModel({
      container: $('#model'),
      reducedMotion: () => reduced,
      onLoad(fraction) {
        loadFraction = fraction;
        renderStatus();
      },
      onReady() {
        syncUI();
        buildCamList();
        showTip(`拖动旋转 · 双指缩放 · 点「监控」查看 ${model.getCctvViews().length} 路第一视角`, 4000);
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
      onCctvViewChange: syncCamera,
      onCctvPick(sp) {
        notice(`${sp.label} · ${sp.desc}`, sp.rack ? 8000 : 3800);
      },
    });
    model.setActive(!gallery.open);
    if (night) model.setNight(true);
    if (cctvOn) model.setCctvOverlay(true);
    model.setHotwater(hotwaterOn);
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
  $('#themeToggle use').setAttribute('href', night ? '#i-sun' : '#i-moon');
  $('#themeToggle span').textContent = night ? '切回日景' : '黄昏亮灯';
  $('#themeToggle').title = night ? '切回日景 (N)' : '黄昏亮灯 (N)';
  model?.setNight(night);
}

function setHotwater(enabled) {
  hotwaterOn = enabled;
  pressed($('#hotwaterToggle'), enabled);
  model?.setHotwater(enabled);
}

function showPhoto(index) {
  if (!images.length) return;
  photo = (index + images.length) % images.length;
  const item = images[photo];
  const image = $('#galleryImage');
  image.alt = item.label;
  image.src = $('#galleryFull').href = './assets/gallery/' + item.file + '?v=20261231v32';
  $('#galleryLabel').textContent = item.label;
  $('#galleryMeta').textContent = (photo + 1) + ' / ' + images.length + '　' +
    (item.final ? '高清' : 'Gate 3 预览') + '　' + item.width + ' × ' + item.height + '　点击查看原图';
  const thumbs = $('#galleryImages').children;
  for (const [i, thumb] of [...thumbs].entries()) pressed(thumb, i === photo);
  thumbs[photo].scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
}

async function openGallery() {
  if (gallery.open) return;
  if (viewMode3d === 'cctv_fpv') model.toggleCctvPatrol(false);
  model?.setActive(false);
  gallery.showModal();
  syncUI();
  const summary = $('#gallerySummary');
  summary.textContent = '正在读取图集…';
  try {
    const res = await fetch('./assets/gallery/gallery.json?v=20261231v32', {cache:'no-cache'});
    if (!res.ok) throw new Error('图集读取失败');
    images = await res.json();
    const ready = images.filter(i => i.final).length;
    summary.textContent = images.length ? '共 ' + images.length + ' 张　' +
      (ready ? ready + ' 张高清' : 'Gate 3 预览') : '等待预览图生成';
    $('#galleryImages').replaceChildren(...images.map((item, index) => {
      const button = document.createElement('button');
      button.textContent = item.short;
      button.title = item.label;
      button.onclick = () => showPhoto(index);
      return button;
    }));
    if (gallery.open) showPhoto(photo);
  } catch (error) {
    summary.textContent = '图集暂时无法读取，请关闭后重试。';
    console.error(error);
  }
}
$('#galleryClose').onclick = () => gallery.close();
$('#galleryPrev').onclick = () => showPhoto(photo - 1);
$('#galleryNext').onclick = () => showPhoto(photo + 1);
gallery.onclose = () => { model?.setActive(true); syncUI(); };
gallery.onkeydown = e => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    showPhoto(photo + (e.key === 'ArrowLeft' ? -1 : 1));
  }
};

function setClean(enable) {
  body.classList.toggle('clean', enable);
  $('#restoreUi').hidden = !enable;
}

const pad = n => String(n).padStart(2, '0');
function tickClock() {
  if ($('#cctvOsd').hidden) return;
  const d = new Date();
  $('#camClock').textContent = [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-')
    + ' ' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':');
}
setInterval(tickClock, 1000);

function buildCamList() {
  $('#camList').replaceChildren(...model.getCctvViews().map((cam, i) => {
    const btn = document.createElement('button');
    btn.textContent = btn.dataset.cam = cam.id;
    btn.dataset.power = cam.power;
    btn.title = cam.full_label + ' (' + (i + 1) + ')';
    btn.onclick = () => model.enterCctvView(cam.id);
    return btn;
  }));
}

function syncCamera({ active, cam, index, total, zoom, patrol, offCenter }) {
  if (!active) {
    $('#camList').removeAttribute('data-current');
    cctvOn = model.getState().cctvOverlay;
    pressed($('#cctvToggle'), cctvOn);
    return;
  }
  pressed($('#camPatrol'), patrol);
  $('#camReset').classList.toggle('adjusted', offCenter);
  const zoomLabel = zoom.toFixed(1) + '×';
  if ($('#camZoom').textContent !== zoomLabel) $('#camZoom').textContent = zoomLabel;
  const list = $('#camList');
  if (list.dataset.current === cam.id) return;
  list.dataset.current = cam.id;
  showTip('');
  $('#toast').hidden = true;
  tickClock();
  $('#channel').textContent = 'CH ' + pad(index + 1) + '/' + pad(total);
  $('#camTitle').textContent = cam.floor + ' · ' + cam.full_label;
  $('#camPower').textContent = (cam.indoor ? '⚡ ' : '☀ ') + cam.power_tag;
  $('#camLens').textContent = 'H ' + cam.height_m.toFixed(2) + 'm · FOV ' + cam.h_fov + '°';
  const notes = $('#camNotes');
  notes.firstElementChild.textContent = cam.desc;
  notes.lastElementChild.textContent = cam.solar_note || 'Cat6 有线接入 3F 独立设备间 · 3F 室内无监控';
  notes.title = cam.desc + ' · ' + notes.lastElementChild.textContent;
  for (const btn of list.children) {
    pressed(btn, btn.dataset.cam === cam.id);
    if (btn.dataset.cam === cam.id) btn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }
}

$('#camPrev').onclick = () => model.stepCctv(-1);
$('#camNext').onclick = () => model.stepCctv(1);
$('#camReset').onclick = () => model.resetCctvAim();
$('#camPatrol').onclick = () => model.toggleCctvPatrol();
$('#camOverview').onclick = () => model.exitCctvToOverview();

function toggleCctv() {
  if (viewMode3d === 'cctv_fpv') return model.exitCctvToOverview();
  cctvOn = !cctvOn;
  pressed($('#cctvToggle'), cctvOn);
  model?.setCctvOverlay(cctvOn);
  showTip('');
  notice(cctvOn ? '7 路监控 · 6 路室外太阳能与 1 路室内 PoE，含 P01 对射。3F 室内无监控。' : '已隐藏监控设备、视野与 P01 对射', cctvOn ? 4800 : 2600);
}

// Top bar controls
$('#cctvToggle').onclick = toggleCctv;
$('#themeToggle').onclick = toggleNight;
$('#hotwaterToggle').onclick = () => {
  setHotwater(!hotwaterOn);
  showTip('');
  notice(hotwaterOn ? '已显示热水器 S2 · 5F 空气能与 2F 双卫电热' : '已隐藏热水器 S2');
};
$('#compass').onclick = () => {
  if (viewMode3d === 'cctv_fpv') return model.resetCctvAim();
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

// Gallery remains available when WebGL is unavailable.
for (const btn of all('[data-tab]')) {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    if (tab === 'gallery') return openGallery();
    if (!model?.getState?.().loaded) return;
    if (tab === 'accord') {
      if (!accordActive) model.openAccordSim('rev_in_west')?.catch(error => {
        console.error(error);
        notice('试驾资源加载失败，请重试。');
        model.flyOutside('sw');
      });
      return;
    }
    if (accordActive) model.closeAccordSim(tab !== 'exterior');
    if (tab === 'cctv_fpv') {
      if (viewMode3d !== tab) model.enterCctvView();
    } else if (tab === 'exterior') {
      if (!accordActive) model.flyOutside('sw');
    } else if (tab === 'interior_3d') {
      if (viewMode3d !== 'interior_3d') model.flyToStation(station3d || '3f_living');
    } else if (tab === 'dollhouse') {
      model.toggleDollhouse(true, cutFloor);
    }
  };
}

// Dollhouse floor switcher (2F vs 3F cutaway)
for (const btn of all('[data-cut]')) {
  btn.onclick = () => {
    cutFloor = btn.dataset.cut;
    model?.toggleDollhouse(true, cutFloor);
    syncUI();
  };
}

// Exterior context actions
$('#flyTour').onclick = () => model?.toggleFlyTour();
$('#orbit').onclick = () => model?.setOrbit(!orbit);
for (const btn of all('[data-preset]')) {
  btn.onclick = () => {
    preset = btn.dataset.preset;
    orbit = false;
    if (preset === 'hotwater') {
      setHotwater(true);
      if (cctvOn) {
        cctvOn = false;
        pressed($('#cctvToggle'), false);
        model?.setCctvOverlay(false);
      }
      showTip('5F 露台与热水 · 拖动环视，滚轮或双指缩放');
    }
    model?.setPreset(preset);
    syncUI();
  };
}

// Interior station selectors
for (const btn of all('[data-station]')) {
  btn.onclick = () => model?.flyToStation(btn.dataset.station);
}

// Garage simulator controls
for (const btn of all('[data-sim-vehicle]')) {
  btn.onclick = () => model?.setAccordVehicle(btn.dataset.simVehicle);
}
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
  if (gallery.open || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if (viewMode3d === 'cctv_fpv' && /^(ArrowLeft|ArrowRight|[1-9]|r| |Escape)$/i.test(e.key)) {
    e.preventDefault();
    if (e.repeat && e.key === ' ') return;
    if (e.key === 'Escape') {
      setClean(false);
      model.exitCctvToOverview();
    } else if (e.key === ' ') model.toggleCctvPatrol();
    else if (e.key.toLowerCase() === 'r') model.resetCctvAim();
    else if (e.key.startsWith('Arrow')) model.stepCctv(e.key === 'ArrowRight' ? 1 : -1);
    else {
      const target = model.getCctvViews()[Number(e.key) - 1];
      if (target) model.enterCctvView(target.id);
    }
    return;
  }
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
  else if (k === 'c') toggleCctv();
  else if (k === 't') $('#hotwaterToggle').click();
});

window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', e => {
  reduced = e.matches;
});

syncUI();
bootModel();
