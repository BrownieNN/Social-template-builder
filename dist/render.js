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
  drawName(ctx, template.name, draft.name);
  drawRole(ctx, template.role, draft.role);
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

function drawName(ctx, spec, value) {
  if (!value) return;
  const lines = value.split('\n');
  font(ctx, 'Enigma', spec.size, spec.tracking);
  const maxWidth = Math.max(1, ...lines.map(line => ctx.measureText(line).width));
  const blockHeight = .7 * spec.size + (lines.length - 1) * spec.leading;
  let scale = Math.min(1, spec.w / maxWidth, spec.h / blockHeight);
  // Figma's measured defaults include rounded layer dimensions.
  if (value === spec.value) scale = 1;
  font(ctx, 'Enigma', spec.size * scale, spec.tracking * scale);
  ctx.fillStyle = spec.color;
  lines.forEach((line, index) => {
    ctx.fillText(line, spec.x, spec.y + (.7 * spec.size + index * spec.leading) * scale);
  });
}

function drawRole(ctx, spec, value) {
  ctx.strokeStyle = spec.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(spec.x + 1, spec.y + 1, spec.w - 2, spec.h - 2, (spec.h - 2) / 2);
  ctx.stroke();
  const role = value.toUpperCase();
  font(ctx, 'Favorit', 21);
  const area = spec.w - spec.left - spec.right;
  const scale = value === spec.value ? 1 : Math.min(1, area / Math.max(1, ctx.measureText(role).width));
  font(ctx, 'Favorit', 21 * scale);
  ctx.fillStyle = spec.color;
  const x = value === spec.value ? spec.x + spec.left : spec.x + spec.left + (area - ctx.measureText(role).width) / 2;
  ctx.fillText(role, x, spec.y + spec.h / 2 + .35 * 21 * scale);
}
