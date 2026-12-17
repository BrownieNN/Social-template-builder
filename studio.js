import { templates, width, height } from './templates.js';
import { coverSize, defaultDraft, loadImage, render } from './render.js';
import { createZip } from './zip.js';

const el = id => document.getElementById(id);
const canvas = el('preview-canvas');
const fields = el('fields');
const picker = el('picker');
const options = el('template-options');
const artboard = el('artboard');
let template = templates[0];
let draft = defaultDraft(template);
let originals;
let currentImage = null;
let photoOperation = 0;
let selection = 0;
let drag = null;
let saveTimer;
let feedbackTimer;
let assetsReady = false;
const drafts = new Map();
const adjusted = new Map();
const media = new Map();
const cropControls = new Map();
const recordKey = item => item.draftKey ?? item.id;
const bytesToMB = 1024 * 1024;
let database;
const carousel = [];
const slideCanvases = new Map();
let pendingCarouselAdd = false;

function openDatabase(version) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const request = indexedDB.open('enigma-social-studio', version);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts');
      if (version > 1 && !db.objectStoreNames.contains('carousel')) db.createObjectStore('carousel');
    };
    request.onsuccess = () => { settled = true; resolve(request.result); };
    request.onerror = () => { settled = true; reject(request.error); };
    request.onblocked = () => { if (!settled) { settled = true; reject(new Error('blocked')); } };
    setTimeout(() => { if (!settled) { settled = true; reject(new Error('blocked')); } }, 1500);
  });
}

function localDB() {
  if (!database) {
    database = openDatabase(2).catch(() => {
      showFeedback('Close other Social Studio tabs to enable carousel saving — continuing without it for now.');
      return openDatabase(1);
    });
  }
  return database;
}

async function loadCarouselSlides() {
  const db = await localDB();
  if (!db.objectStoreNames.contains('carousel')) return [];
  return new Promise((resolve, reject) => {
    const request = db.transaction('carousel').objectStore('carousel').getAll();
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = () => reject(request.error);
  });
}

function persistCarousel() {
  return localDB().then(db => {
    if (!db.objectStoreNames.contains('carousel')) return;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('carousel', 'readwrite');
      const store = transaction.objectStore('carousel');
      store.clear();
      carousel.forEach((slide, index) => store.put({ ...slide, order: index }, slide.id));
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
  });
}

async function loadDraft(id) {
  const db = await localDB();
  return new Promise((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveDraft(id, value) {
  const db = await localDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('drafts', 'readwrite');
    transaction.objectStore('drafts').put(value, id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function showFeedback(message) {
  const box = el('feedback');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { box.hidden = true; }, 4500);
}

function persist(id = template.id, value = draft) {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const record = { ...value };
  if (id === template.id) el('save-state').textContent = 'Saving…';
  return saveDraft(recordKey(template), record).then(() => {
    if (id === template.id) el('save-state').textContent = 'Saved on this device';
  }).catch(() => {
    if (id === template.id) el('save-state').textContent = 'Draft open in this tab';
  });
}

function hasEdits() {
  return Object.entries(defaultDraft(template)).some(([key, value]) => draft[key] !== value);
}

function repaint() {
  if (!assetsReady) return;
  const overflow = render(canvas, template, draft, originals, currentImage, media);
  const warning = el('campaign-overflow');
  if (warning) warning.hidden = !overflow;
  el('download').disabled = !!overflow;
  const copy = template.layers ? Object.values(draft).filter(value => typeof value === 'string').join('. ') : [draft.name, draft.role].join('. ');
  canvas.setAttribute('aria-label', `${template.category}, ${template.title}. ${copy}`);
  artboard.classList.toggle('crop-ready', !!currentImage || template.layers?.some(layer => layer.kind === 'photo' && draft[layer.mediaKey]));
  el('reset').disabled = !hasEdits();
  refreshLiveCarouselThumbnails();
}

function update(changes, immediate = false) {
  Object.assign(draft, changes);
  repaint();
  clearTimeout(saveTimer);
  if (immediate) void persist();
  else {
    el('save-state').textContent = 'Saving…';
    saveTimer = setTimeout(() => void persist(), 150);
  }
}

function buildFields() {
  cropControls.clear();
  el('category').textContent = template.category;
  el('editor-title').textContent = template.title;
  if (template.layers) {
    fields.replaceChildren();
    const fieldKeys = new Set();
    for (const layer of template.layers) {
      if (!layer.editable || !layer.key || fieldKeys.has(layer.key)) continue;
      fieldKeys.add(layer.key);
      const field = document.createElement('label');
      field.className = 'field';
      const title = document.createElement('span');
      title.className = 'field-label';
      title.textContent = layer.label;
      const multiline = layer.flow || layer.multiline;
      const input = document.createElement(multiline ? 'textarea' : 'input');
      input.value = draft[layer.key];
      input.maxLength = layer.flow ? 1800 : layer.kind === 'title' ? 241 : 120;
      if (multiline) input.rows = layer.flow ? 9 : 2;
      input.addEventListener('input', () => update({ [layer.key]: input.value }));
      field.append(title, input);
      if (layer.wrapAbove !== undefined) {
        const warning = document.createElement('span');
        warning.id = 'campaign-overflow';
        warning.className = 'hint';
        warning.setAttribute('role', 'status');
        warning.hidden = true;
        warning.textContent = 'Shorten the campaign copy to fit at the original type size before downloading.';
        input.setAttribute('aria-describedby', warning.id);
        title.id = 'campaign-copy-label';
        input.setAttribute('aria-labelledby', title.id);
        field.append(warning);
      }
      if (layer.hint) {
        const hint = document.createElement('span');
        hint.className = 'hint';
        hint.id = `${layer.key.replace(':', '-')}-hint`;
        hint.textContent = layer.hint;
        input.setAttribute('aria-describedby', hint.id);
        field.append(hint);
      }
      if (layer.kind === 'title') {
        const hint = document.createElement('span');
        hint.className = 'hint';
        hint.id = 'job-title-hint';
        hint.textContent = 'Use a line break to split the two lines.';
        input.setAttribute('aria-describedby', hint.id);
        title.id = 'job-title-label';
        input.setAttribute('aria-labelledby', title.id);
        field.append(hint);
      }
      fields.append(field);
    }
    for (const layer of template.layers.filter(layer => layer.mediaKey)) buildMediaField(layer);
  } else {
    fields.innerHTML = `
      <div class="field"><label for="name-field" class="field-label">Name</label>
        <textarea id="name-field" rows="2" maxlength="120" aria-describedby="name-hint" spellcheck="false"></textarea>
        <span id="name-hint" class="hint">Use a line break for a two-line name.</span>
      </div>
      <label class="field"><span class="field-label">Role</span>
        <input id="role-field" type="text" maxlength="110" spellcheck="false">
      </label>`;
    el('name-field').value = draft.name;
    el('role-field').value = draft.role;
    el('name-field').addEventListener('input', event => update({ name: event.target.value }));
    el('role-field').addEventListener('input', event => update({ role: event.target.value }));
  }
  if (!template.photo?.editable) return;

  const portrait = document.createElement('section');
  portrait.className = 'field portrait';
  portrait.setAttribute('aria-labelledby', 'portrait-label');
  portrait.innerHTML = `
    <div class="portrait-head"><span id="portrait-label" class="field-label">Portrait</span><button type="button" class="button quiet" id="choose-photo">Replace photo</button></div>
    <input id="photo-file" type="file" accept="image/*" hidden>
    <div class="hint">${template.photo.w} × ${template.photo.h} px frame</div>
    <div class="portrait-controls" id="photo-controls">
      <p class="hint">Drag the photo in the preview or use the sliders.</p>
      <label class="adjust-row">Horizontal<input id="crop-x" type="range" min="0" max="100" step="1"></label>
      <label class="adjust-row">Vertical<input id="crop-y" type="range" min="0" max="100" step="1"></label>
      <label class="adjust-row">Zoom<input id="crop-zoom" type="range" min="100" max="400" step="1"></label>
      <label class="toggle-row"><input id="crop-desaturate" type="checkbox">Desaturate (black &amp; white)</label>
      <div class="adjust-actions">
        <button type="button" class="text-button" id="center-photo">Center photo</button>
        <button type="button" class="text-button" id="original-photo">Use original photo</button>
      </div>
    </div>`;
  fields.append(portrait);
  el('choose-photo').onclick = () => el('photo-file').click();
  el('photo-file').onchange = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) void replacePhoto(file);
  };
  for (const [id, key] of [['crop-x', 'x'], ['crop-y', 'y'], ['crop-zoom', 'zoom']]) {
    el(id).oninput = event => update({ [key]: Number(event.target.value) / 100 });
  }
  el('crop-desaturate').onchange = event => update({ desaturate: event.target.checked }, true);
  el('center-photo').onclick = () => {
    update({ x: .5, y: .5, zoom: 1 }, true);
    refreshCropControls();
  };
  el('original-photo').onclick = () => {
    photoOperation++;
    adjusted.delete(template.id);
    currentImage = null;
    update({ photo: null, x: .5, y: .5, zoom: 1, desaturate: false }, true);
    refreshCropControls();
    el('choose-photo').focus();
  };
  refreshCropControls();
}

function refreshCropControls() {
  if (!template.photo.editable) return;
  el('photo-controls').hidden = !currentImage;
  el('crop-x').value = draft.x * 100;
  el('crop-y').value = draft.y * 100;
  el('crop-zoom').value = draft.zoom * 100;
  el('crop-desaturate').checked = !!draft.desaturate;
}

async function imageFromBlob(blob) {
  const url = URL.createObjectURL(blob);
  try { return await loadImage(url); }
  finally { URL.revokeObjectURL(url); }
}

async function decodeSlideMedia(slideTemplate, slideDraft) {
  let replacement = null;
  const slideMedia = new Map();
  if (slideTemplate.layers) {
    for (const layer of slideTemplate.layers.filter(item => item.mediaKey)) {
      const blob = slideDraft[layer.mediaKey]?.blob;
      if (!blob) continue;
      const image = await imageFromBlob(blob).catch(() => null);
      if (image) slideMedia.set(layer.mediaKey, image);
    }
  } else if (slideDraft.photo) {
    replacement = await imageFromBlob(slideDraft.photo).catch(() => null);
  }
  return { replacement, media: slideMedia };
}

// Carousel slides track only a templateId and always resolve the current draft at
// render/export time, so editing a template after adding it keeps every slide (and the
// exported zip) in sync instead of freezing a snapshot from the moment it was added.
async function draftForTemplateId(templateId) {
  if (templateId === template.id) return draft;
  const slideTemplate = templates.find(item => item.id === templateId);
  if (!slideTemplate) return null;
  const key = recordKey(slideTemplate);
  if (drafts.has(key)) return drafts.get(key);
  const stored = await loadDraft(key).catch(() => null);
  return { ...defaultDraft(slideTemplate), ...stored };
}

async function renderSlide(slideCanvas, slide) {
  const slideTemplate = templates.find(item => item.id === slide.templateId);
  if (!slideTemplate) return;
  const slideDraft = await draftForTemplateId(slide.templateId);
  if (!slideDraft) return;
  const { replacement, media: slideMedia } = await decodeSlideMedia(slideTemplate, slideDraft);
  return render(slideCanvas, slideTemplate, slideDraft, originals, replacement, slideMedia);
}

function addCurrentToCarousel() {
  carousel.push({ id: crypto.randomUUID(), templateId: template.id });
  renderCarouselTray();
  showFeedback('Added to the carousel.');
  void persistCarousel();
}

function renderCarouselTray() {
  const count = carousel.length;
  el('carousel-count').textContent = `${count} slide${count === 1 ? '' : 's'}`;
  el('carousel-download').disabled = count === 0;
  const track = el('carousel-track');
  track.replaceChildren();
  slideCanvases.clear();

  const addTile = document.createElement('button');
  addTile.type = 'button';
  addTile.className = 'carousel-slide carousel-add-tile';
  addTile.innerHTML = '<span class="add-icon" aria-hidden="true">+</span><span class="add-label">Add template</span>';
  addTile.setAttribute('aria-label', 'Choose a template to add to the carousel');
  addTile.onclick = () => {
    pendingCarouselAdd = true;
    picker.showModal();
  };
  track.append(addTile);

  carousel.forEach((slide, index) => {
    const card = document.createElement('div');
    card.className = 'carousel-slide';
    const slideCanvas = document.createElement('canvas');
    slideCanvas.width = 160;
    slideCanvas.height = 200;
    slideCanvas.setAttribute('aria-hidden', 'true');
    card.append(slideCanvas);
    slideCanvases.set(slide.id, slideCanvas);
    void renderSlide(slideCanvas, slide);

    const actions = document.createElement('div');
    actions.className = 'carousel-slide-actions';
    const left = document.createElement('button');
    left.type = 'button';
    left.className = 'slide-move';
    left.textContent = '‹';
    left.disabled = index === 0;
    left.setAttribute('aria-label', `Move slide ${index + 1} earlier`);
    left.onclick = () => moveCarouselSlide(index, -1);
    const indexLabel = document.createElement('span');
    indexLabel.className = 'carousel-slide-index';
    indexLabel.textContent = String(index + 1);
    const right = document.createElement('button');
    right.type = 'button';
    right.className = 'slide-move';
    right.textContent = '›';
    right.disabled = index === count - 1;
    right.setAttribute('aria-label', `Move slide ${index + 1} later`);
    right.onclick = () => moveCarouselSlide(index, 1);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'slide-remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove slide ${index + 1}`);
    remove.onclick = () => removeCarouselSlide(index);
    actions.append(left, indexLabel, right, remove);
    card.append(actions);
    track.append(card);
  });
  syncCarouselBarHeight();
}

function syncCarouselBarHeight() {
  const bar = el('carousel-bar');
  document.documentElement.style.setProperty('--carousel-bar-height', bar.hidden ? '0px' : `${bar.offsetHeight}px`);
}

// Keeps carousel thumbnails for the template currently being edited in sync as you type,
// without rebuilding the whole tray (and losing scroll position) on every keystroke.
function refreshLiveCarouselThumbnails() {
  if (el('carousel-bar').hidden || !carousel.length) return;
  const activeKey = recordKey(template);
  for (const slide of carousel) {
    if (recordKey(templates.find(item => item.id === slide.templateId) ?? {}) !== activeKey) continue;
    const slideCanvas = slideCanvases.get(slide.id);
    if (slideCanvas) void renderSlide(slideCanvas, slide);
  }
}

function moveCarouselSlide(index, delta) {
  const next = index + delta;
  if (next < 0 || next >= carousel.length) return;
  [carousel[index], carousel[next]] = [carousel[next], carousel[index]];
  renderCarouselTray();
  void persistCarousel();
}

function removeCarouselSlide(index) {
  carousel.splice(index, 1);
  renderCarouselTray();
  void persistCarousel();
}

async function replacePhoto(file) {
  const id = template.id;
  const operation = ++photoOperation;
  try {
    if (file.size > 40 * bytesToMB) throw new Error('Choose an image under 40 MB.');
    const source = await imageFromBlob(file);
    const factor = Math.min(1, 3200 / Math.max(source.naturalWidth, source.naturalHeight));
    const upload = document.createElement('canvas');
    upload.width = Math.max(1, Math.round(source.naturalWidth * factor));
    upload.height = Math.max(1, Math.round(source.naturalHeight * factor));
    upload.getContext('2d').drawImage(source, 0, 0, upload.width, upload.height);
    const blob = await new Promise(resolve => upload.toBlob(resolve, 'image/webp', .95));
    if (!blob) throw new Error('This photo could not be prepared.');
    const nextImage = await imageFromBlob(blob);
    if (id !== template.id || operation !== photoOperation) return;
    currentImage = nextImage;
    adjusted.set(id, nextImage);
    update({ photo: blob, x: .5, y: .5, zoom: 1, desaturate: false }, true);
    refreshCropControls();
  } catch (error) {
    if (id === template.id && operation === photoOperation) showFeedback(error.message);
  }
}

async function selectTemplate(next) {
  const request = ++selection;
  photoOperation++;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    if (drafts.has(recordKey(template))) await persist();
    if (request !== selection) return;
  }
  const key = recordKey(next);
  if (!drafts.has(key)) {
    const previous = await loadDraft(key).catch(() => null);
    if (request !== selection) return;
    const record = { ...defaultDraft(next), ...previous };
    const title = next.layers?.find(layer => layer.kind === 'title');
    if (title && previous) {
      if (!(title.key in previous) && title.lines.some(line => line.key in previous)) {
        record[title.key] = title.lines.map(line => previous[line.key] ?? line.value).join('\n');
      }
      for (const line of title.lines) delete record[line.key];
    }
    drafts.set(key, record);
  }
  if (request !== selection) return;
  const nextDraft = drafts.get(key);
  for (const [field, value] of Object.entries(defaultDraft(next))) {
    if (!(field in nextDraft)) nextDraft[field] = value;
  }
  const files = (next.layers ?? []).filter(layer => layer.mediaKey && nextDraft[layer.mediaKey]?.blob);
  const decoded = await Promise.all(files.map(async layer =>
    [layer.mediaKey, await imageFromBlob(nextDraft[layer.mediaKey].blob).catch(() => null)]));
  if (request !== selection) return;
  media.clear();
  for (const [field, image] of decoded) {
    if (image) media.set(field, image);
    else nextDraft[field] = null;
  }
  if (nextDraft.photo && !adjusted.has(next.id)) {
    const image = await imageFromBlob(nextDraft.photo).catch(() => null);
    if (request !== selection) return;
    if (image) adjusted.set(next.id, image);
    else nextDraft.photo = null;
  }
  template = next;
  draft = nextDraft;
  currentImage = adjusted.get(template.id) || null;
  try { localStorage.setItem('enigma-active-template', template.id); } catch {}
  buildFields();
  repaint();
  for (const option of options.querySelectorAll('.template-option')) option.setAttribute('aria-pressed', option.dataset.template === template.id);
}

function canvasPoint(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: (event.clientX - bounds.left) * width / bounds.width,
    y: (event.clientY - bounds.top) * height / bounds.height };
}

const clamp = value => Math.max(0, Math.min(1, value));
canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  const point = canvasPoint(event);
  const contains = photo => point.x >= photo.x && point.x <= photo.x + photo.w &&
    point.y >= photo.y && point.y <= photo.y + photo.h;
  const layer = template.layers?.find(layer => layer.mediaKey && layer.kind === 'photo' &&
    media.has(layer.mediaKey) && contains(layer));
  const key = layer?.mediaKey;
  const photo = layer ?? template.photo;
  const image = key ? media.get(key) : currentImage;
  if (!image || !photo || !contains(photo)) return;
  const crop = key ? draft[key] : draft;
  const size = coverSize(photo, image, crop.zoom);
  drag = { ...point, key, left: crop.x, top: crop.y, dx: size.w - photo.w, dy: size.h - photo.h };
  canvas.setPointerCapture(event.pointerId);
  artboard.classList.add('dragging');
});
canvas.addEventListener('pointermove', event => {
  if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
  const point = canvasPoint(event);
  const crop = {
    x: drag.dx > .01 ? clamp(drag.left - (point.x - drag.x) / drag.dx) : drag.left,
    y: drag.dy > .01 ? clamp(drag.top - (point.y - drag.y) / drag.dy) : drag.top,
  };
  if (drag.key) {
    update({ [drag.key]: { ...draft[drag.key], ...crop } });
    cropControls.get(drag.key)?.();
  } else {
    update(crop);
    refreshCropControls();
  }
});
canvas.addEventListener('lostpointercapture', () => {
  if (!drag) return;
  drag = null;
  artboard.classList.remove('dragging');
  void persist();
});

el('browse').onclick = () => picker.showModal();
el('close-picker').onclick = () => { pendingCarouselAdd = false; picker.close(); };
picker.addEventListener('click', event => { if (event.target === picker) { pendingCarouselAdd = false; picker.close(); } });
picker.addEventListener('cancel', () => { pendingCarouselAdd = false; });
fields.addEventListener('submit', event => event.preventDefault());
el('reset').onclick = () => {
  photoOperation++;
  adjusted.delete(template.id);
  currentImage = null;
  media.clear();
  update(defaultDraft(template), true);
  buildFields();
};
el('download').onclick = () => {
  const slug = (draft.name ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const category = template.category.toLowerCase().replaceAll('’', '').replace(/[^a-z0-9]+/g, '-');
  const name = [category, slug, template.id].filter(Boolean).join('-');
  canvas.toBlob(blob => {
    if (!blob) return showFeedback('The PNG could not be exported. Try again.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${name}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }, 'image/png');
};

function setCarouselEnabled(enabled) {
  el('carousel-enable').checked = enabled;
  el('carousel-bar').hidden = !enabled;
  syncCarouselBarHeight();
  try { localStorage.setItem('enigma-carousel-enabled', enabled ? '1' : ''); } catch {}
}

el('carousel-enable').onchange = event => setCarouselEnabled(event.target.checked);
el('carousel-collapse').onclick = () => setCarouselEnabled(false);
window.addEventListener('resize', syncCarouselBarHeight);

el('carousel-download').onclick = async () => {
  if (!carousel.length) return;
  const button = el('carousel-download');
  button.disabled = true;
  try {
    const files = [];
    let overflowCount = 0;
    for (const [index, slide] of carousel.entries()) {
      const slideTemplate = templates.find(item => item.id === slide.templateId);
      if (!slideTemplate) continue;
      const slideCanvas = document.createElement('canvas');
      slideCanvas.width = width;
      slideCanvas.height = height;
      if (await renderSlide(slideCanvas, slide)) overflowCount++;
      const blob = await new Promise(resolve => slideCanvas.toBlob(resolve, 'image/png'));
      if (!blob) continue;
      const data = new Uint8Array(await blob.arrayBuffer());
      const number = String(index + 1).padStart(2, '0');
      files.push({ name: `${number}-${slideTemplate.id}.png`, data });
    }
    if (!files.length) throw new Error('The carousel could not be exported.');
    const zip = createZip(files);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(zip);
    link.download = 'enigma-carousel.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    if (overflowCount) showFeedback(`${overflowCount} slide${overflowCount === 1 ? '' : 's'} had copy that didn’t fit — exported as-is.`);
  } catch (error) {
    showFeedback(error.message ?? 'The carousel could not be exported.');
  } finally {
    button.disabled = carousel.length === 0;
  }
};

async function init() {
  let last;
  try { last = localStorage.getItem('enigma-active-template'); } catch {}
  const initial = templates.find(item => item.id === last) || templates[0];
  const assets = new Set(['portrait.png', ...templates.flatMap(item =>
    item.layers ? item.layers.filter(layer => layer.src).map(layer => layer.src) : [item.parade.src])]);
  const [images] = await Promise.all([
    Promise.all([...assets].map(async asset => [asset === 'portrait.png' ? 'portrait' : asset, await loadImage('./assets/' + asset)])),
    Promise.all([document.fonts.load('120px Enigma'), document.fonts.load('21px Favorit'), document.fonts.load('80px EnigmaItalic')]),
  ]);
  originals = Object.fromEntries(images);
  assetsReady = true;
  await selectTemplate(initial);

  const savedSlides = await loadCarouselSlides().catch(() => []);
  carousel.push(...savedSlides.sort((a, b) => a.order - b.order));
  let carouselEnabled = false;
  try { carouselEnabled = localStorage.getItem('enigma-carousel-enabled') === '1'; } catch {}
  el('carousel-bar').hidden = !carouselEnabled;
  el('carousel-enable').checked = carouselEnabled;
  renderCarouselTray();

  const groups = new Map();
  for (const item of templates) {
    if (!groups.has(item.category)) {
      const section = document.createElement('section');
      section.className = 'picker-category';
      const title = document.createElement('h3');
      title.textContent = item.category;
      const grid = document.createElement('div');
      grid.className = 'template-grid';
      section.append(title, grid);
      options.append(section);
      groups.set(item.category, grid);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'template-option';
    button.dataset.template = item.id;
    button.setAttribute('aria-pressed', item.id === template.id);
    const thumb = document.createElement('canvas');
    thumb.width = 324;
    thumb.height = 405;
    thumb.setAttribute('aria-hidden', 'true');
    render(thumb, item, defaultDraft(item), originals);
    const label = document.createElement('span');
    label.className = 'template-label';
    label.textContent = item.title;
    button.append(thumb, label);
    button.onclick = async () => {
      await selectTemplate(item);
      picker.close();
      if (pendingCarouselAdd) {
        pendingCarouselAdd = false;
        addCurrentToCarousel();
      }
    };
    groups.get(item.category).append(button);
  }
  artboard.setAttribute('aria-busy', 'false');
}

init().catch(() => {
  artboard.setAttribute('aria-busy', 'false');
  showFeedback('The template could not load. Please refresh to try again.');
});

function buildMediaField(layer) {
  const key = layer.mediaKey;
  const isLogo = layer.kind === 'logo';
  const panel = document.createElement('section');
  panel.className = 'field portrait';
  panel.innerHTML = `
    <div class="portrait-head"><span class="field-label"></span>
      <button type="button" class="button quiet">Replace ${isLogo ? 'logo' : 'photo'}</button></div>
    <input type="file" accept="image/*,.svg" hidden>
    <p class="hint media-hint"></p>
    <div class="portrait-controls">
      ${isLogo ? '' : `<label class="adjust-row">Horizontal<input type="range" min="0" max="100" step="1" data-crop="x"></label>
      <label class="adjust-row">Vertical<input type="range" min="0" max="100" step="1" data-crop="y"></label>
      <label class="adjust-row">Zoom<input type="range" min="100" max="400" step="1" data-crop="zoom"></label>
      <label class="toggle-row"><input type="checkbox" data-toggle="desaturate">Desaturate (black &amp; white)</label>`}
      <button type="button" class="text-button restore-media">Use original ${isLogo ? 'logo' : 'photo'}</button>
    </div>`;
  panel.querySelector('.field-label').textContent = layer.label;
  panel.setAttribute('aria-label', layer.label);
  panel.querySelector('.media-hint').textContent = isLogo ?
    `Fits proportionally, anchored ${layer.anchor.replace('-', ' ')}.` :
    `${layer.w} × ${layer.h} px frame. Drag the photo in the preview to position it.`;
  const input = panel.querySelector('input[type=file]');
  const choose = panel.querySelector('button');
  const controls = panel.querySelector('.portrait-controls');
  const ranges = [...controls.querySelectorAll('input[type=range]')];
  const desaturateToggle = controls.querySelector('input[data-toggle=desaturate]');
  const refresh = () => {
    controls.hidden = !draft[key];
    if (draft[key]) {
      ranges.forEach(range => { range.value = draft[key][range.dataset.crop] * 100; });
      if (desaturateToggle) desaturateToggle.checked = !!draft[key].desaturate;
    }
  };
  cropControls.set(key, refresh);
  choose.setAttribute('aria-label', isLogo ? 'Replace award logo' : `Replace ${layer.label.toLowerCase()}`);
  choose.onclick = () => input.click();
  let revision = 0;
  input.onchange = async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const request = ++revision;
    const active = selection;
    const resetVersion = photoOperation;
    try {
      if (file.size > 40 * bytesToMB) throw new Error('Choose an image under 40 MB.');
      const image = await imageFromBlob(file);
      if (request !== revision || active !== selection || resetVersion !== photoOperation) return;
      media.set(key, image);
      update({ [key]: { blob: file, x: .5, y: .5, zoom: 1, desaturate: false } }, true);
      refresh();
    } catch (error) {
      if (active === selection && request === revision) showFeedback(error.message);
    }
  };
  ranges.forEach(range => {
    range.oninput = () => update({ [key]: { ...draft[key], [range.dataset.crop]: Number(range.value) / 100 } });
  });
  if (desaturateToggle) desaturateToggle.onchange = () =>
    update({ [key]: { ...draft[key], desaturate: desaturateToggle.checked } }, true);
  controls.querySelector('button').onclick = () => {
    revision++;
    media.delete(key);
    update({ [key]: null }, true);
    refresh();
    choose.focus();
  };
  fields.append(panel);
  refresh();
}
