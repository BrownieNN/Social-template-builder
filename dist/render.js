import { width, height } from './templates.js';

export function defaultDraft(template) {
  return { name: template.name.value, role: template.role.value, photo: null, x: .5, y: .5, zoom: 1 };
}

export function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('This image could not be loaded.'));
    image.src = source;
  });
}

export function coverSize(photo, image, zoom) {
  const factor = Math.max(photo.w / image.naturalWidth, photo.h / image.naturalHeight) * zoom;
  return { w: image.naturalWidth * factor, h: image.naturalHeight * factor };
}

export function render(canvas, template, draft, originals, replacement = null) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (template.background) {
    ctx.fillStyle = template.background;
    ctx.fillRect(0, 0, width, height);
  }
  const parade = template.parade;
  const drawParade = () => ctx.drawImage(originals[parade.src], parade.x, parade.y, parade.w, parade.h);

  if (!parade.front) drawParade();
  drawPhoto(ctx, template.photo, draft, originals.portrait, replacement);
  const badgeTop = drawRole(ctx, template.role, draft.role, template.textRight);
  drawName(ctx, template.name, draft.name, template.textRight, badgeTop);
  if (parade.front) drawParade();
}

function drawPhoto(ctx, photo, draft, original, replacement) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(photo.x, photo.y, photo.w, photo.h);
  ctx.clip();

  if (replacement && photo.editable) {
    const size = coverSize(photo, replacement, draft.zoom);
    ctx.fillStyle = '#201e19';
    ctx.fillRect(photo.x, photo.y, photo.w, photo.h);
    ctx.drawImage(replacement, photo.x + (photo.w - size.w) * draft.x,
      photo.y + (photo.h - size.h) * draft.y, size.w, size.h);
  } else {
    const [scaleX, scaleY, offsetX, offsetY] = photo.crop;
    const w = photo.w / scaleX;
    const h = photo.h / scaleY;
    ctx.drawImage(original, photo.x - w * offsetX, photo.y - h * offsetY, w, h);
  }

  ctx.fillStyle = 'rgba(0,0,0,.1)';
  ctx.fillRect(photo.x, photo.y, photo.w, photo.h);
  ctx.restore();
}

function font(ctx, family, size, spacing = 0) {
  ctx.font = `${size}px ${family}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.letterSpacing = `${spacing}px`;
}

function textWidth(ctx, text) {
  const metrics = ctx.measureText(text);
  return Math.max(metrics.width, metrics.actualBoundingBoxRight);
}

function drawName(ctx, spec, value, right, badgeTop) {
  const name = value.trim();
  if (!name) return;

  const lines = name.split('\n');
  const availableWidth = right - spec.x;
  const lastBaseline = badgeTop - spec.badgeGap;
  font(ctx, 'Enigma', spec.size, spec.tracking);
  const widestLine = Math.max(1, ...lines.map(line => textWidth(ctx, line)));
  const blockHeight = .7 * spec.size + (lines.length - 1) * spec.leading;
  const scale = Math.min(1, availableWidth / widestLine, spec.height / blockHeight);
  font(ctx, 'Enigma', spec.size * scale, spec.tracking * scale);
  ctx.fillStyle = spec.color;
  lines.forEach((line, index) => {
    const baseline = lastBaseline - (lines.length - 1 - index) * spec.leading * scale;
    ctx.fillText(line, spec.x, baseline);
  });
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function roleLines(ctx, role, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of role.split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (textWidth(ctx, next) <= maxWidth) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const { segment } of graphemes.segment(word)) {
      if (line && textWidth(ctx, line + segment) > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += segment;
    }
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

function drawRole(ctx, spec, value, right) {
  const size = 21;
  const leading = 26;
  font(ctx, 'Favorit', size);
  const availableWidth = right - spec.x - spec.left - spec.right;
  const lines = roleLines(ctx, value.trim().toUpperCase(), availableWidth);
  const labelWidth = Math.max(...lines.map(line => textWidth(ctx, line)));
  const badgeWidth = Math.min(right - spec.x, Math.round(labelWidth + spec.left + spec.right));
  const extraHeight = (lines.length - 1) * leading;
  const badgeTop = spec.y - extraHeight;
  const badgeHeight = spec.h + extraHeight;

  ctx.strokeStyle = spec.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(spec.x + 1, badgeTop + 1, badgeWidth - 2, badgeHeight - 2, (spec.h - 2) / 2);
  ctx.stroke();

  ctx.fillStyle = spec.color;
  lines.forEach((line, index) => {
    const x = spec.x + spec.left + (labelWidth - textWidth(ctx, line)) / 2;
    const baseline = badgeTop + spec.h / 2 + .35 * size + index * leading;
    ctx.fillText(line, x, baseline);
  });
  return badgeTop;
}
