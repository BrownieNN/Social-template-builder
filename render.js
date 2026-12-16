import { width, height } from './templates.js';

export function defaultDraft(template) {
  const crop = { photo: null, x: .5, y: .5, zoom: 1, desaturate: false };
  if (template.layers) {
    const fields = Object.fromEntries(template.layers.filter(layer => layer.editable && layer.key)
      .map(layer => [layer.key, layer.value]));
    for (const layer of template.layers.filter(layer => layer.mediaKey)) fields[layer.mediaKey] = null;
    return template.photo ? { ...fields, ...crop } : fields;
  }
  return { name: template.name.value, role: template.role.value, ...crop };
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

export function render(canvas, template, draft, originals, replacement = null, media = new Map()) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (template.background) {
    ctx.fillStyle = template.background;
    ctx.fillRect(0, 0, width, height);
  }
  if (template.layers) {
    return drawLayers(ctx, template.layers, draft, originals, replacement, media);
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
  ctx.filter = draft?.desaturate ? 'grayscale(1)' : 'none';

  if (replacement && photo.editable) {
    const size = coverSize(photo, replacement, draft.zoom);
    ctx.fillStyle = '#201e19';
    ctx.fillRect(photo.x, photo.y, photo.w, photo.h);
    ctx.drawImage(replacement, photo.x + (photo.w - size.w) * draft.x,
      photo.y + (photo.h - size.h) * draft.y, size.w, size.h);
  } else if (photo.centerCrop) {
    const size = coverSize(photo, original, 1);
    ctx.drawImage(original, photo.x + (photo.w - size.w) / 2, photo.y + (photo.h - size.h) / 2, size.w, size.h);
  } else {
    const [scaleX, scaleY, offsetX, offsetY] = photo.crop;
    const w = photo.w / scaleX;
    const h = photo.h / scaleY;
    ctx.drawImage(original, photo.x - w * offsetX, photo.y - h * offsetY, w, h);
  }

  ctx.filter = 'none';
  ctx.fillStyle = `rgba(0,0,0,${photo.overlay ?? .1})`;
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

const roleSize = 21;
const roleLeading = 26;

function roleBadgeLines(ctx, spec, value, right) {
  font(ctx, 'Favorit', roleSize);
  return roleLines(ctx, value.trim().toUpperCase(), right - spec.x - spec.left - spec.right);
}

function roleBadgeTop(ctx, spec, value, right) {
  return spec.y - (roleBadgeLines(ctx, spec, value, right).length - 1) * roleLeading;
}

function drawRole(ctx, spec, value, right) {
  const size = roleSize;
  const leading = roleLeading;
  const lines = roleBadgeLines(ctx, spec, value, right);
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

function drawLayers(ctx, layers, draft, originals, replacement, media) {
  let overflow;
  const role = layers.find(layer => layer.kind === 'rolebadge');
  const badgeTop = role &&
    roleBadgeTop(ctx, role, (draft[role.key] ?? role.value).trim(), role.textRight);
  for (const layer of layers) {
    const { x, y, w, h, kind } = layer;
    if (kind === 'vector') {
      ctx.drawImage(originals[layer.src], x, y, w, h);
    } else if (kind === 'logo') {
      drawLogo(ctx, layer, originals[layer.src], media.get(layer.mediaKey));
    } else if (kind === 'photo') {
      const source = layer.src === 'portrait.png' || !layer.src ? originals.portrait : originals[layer.src];
      if (layer.mediaKey) drawPhoto(ctx, layer, draft[layer.mediaKey], source, (draft[layer.mediaKey] && media.get(layer.mediaKey)));
      else drawPhoto(ctx, layer, draft, source, replacement);
    } else if (kind === 'rect') {
      ctx.fillStyle = layer.color;
      ctx.fillRect(x, y, w, h);
    } else {
      const copy = (draft[layer.key] ?? layer.value).trim();
      const value = layer.uppercase ? copy.toUpperCase() : copy;
      if (kind === 'badge') drawHiringBadge(ctx, layer, value);
      else if (kind === 'rolebadge') drawRole(ctx, layer, copy, layer.textRight);
      else if (kind === 'name') drawName(ctx, layer, copy, layer.textRight, badgeTop);
      else if (kind === 'title') {
        const [first, ...rest] = (draft[layer.key] ?? layer.value).split('\n');
        [first, rest.join(' ')].forEach((line, index) => {
          if (line.trim()) drawHiringText(ctx, layer.lines[index], line.trim());
        });
      } else if (value) {
        if (layer.wrapAbove !== undefined) {
          if (drawFixedCampaignCopy(ctx, layer, value)) overflow = layer;
        } else if (layer.rotation) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(-layer.rotation * Math.PI / 180);
          drawHiringText(ctx, { ...layer, x: 0, y: 0 }, value);
          ctx.restore();
        } else {
          drawHiringText(ctx, layer, value);
        }
      }
    }
  }
  return overflow;
}

function drawHiringBadge(ctx, layer, value) {
  font(ctx, layer.font, layer.size);
  const lines = roleLines(ctx, value, layer.maxWidth - 2 * layer.padding);
  const labelWidth = Math.max(...lines.map(line => textWidth(ctx, line)));
  const w = value === layer.value ? layer.w : Math.round(labelWidth + 2 * layer.padding);
  const leading = layer.size * 1.22;
  const h = layer.h + (lines.length - 1) * leading;
  let x = layer.x;
  if (layer.anchor === 'right') x += layer.w - w;
  if (layer.anchor === 'center') x += (layer.w - w) / 2;

  ctx.beginPath();
  const inset = layer.stroke ? 1 : 0;
  ctx.roundRect(x + inset, layer.y + inset, w - 2 * inset, h - 2 * inset, layer.h / 2 - inset);
  if (layer.fill) {
    ctx.fillStyle = layer.fill;
    ctx.fill();
  }
  if (layer.stroke) {
    ctx.strokeStyle = layer.stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = layer.color;
  lines.forEach((line, index) => {
    const lineX = lines.length === 1 ? x + layer.padding : x + (w - ctx.measureText(line).width) / 2;
    ctx.fillText(line, lineX, layer.y + layer.h / 2 + layer.size * .35 + index * leading);
  });
}

function drawHiringText(ctx, layer, value) {
  const { x, y, w, size, tracking } = layer;
  const align = layer.align.toLowerCase();
  const origin = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
  const available = layer.maxWidth ?? (align === 'center' ?
    2 * Math.min(origin - 49, 1031 - origin) : (layer.right ?? 1031) - x);
  const sourceLeading = layer.leading ?? size * 1.05;
  const original = value === layer.value;
  const paragraphs = value.split('\n');
  let letters = size;
  let layout;

  function fitAt(fontSize) {
    const scale = fontSize / size;
    const leading = sourceLeading * scale;
    const lines = paragraphs.flatMap((paragraph, index) => {
      const family = layer.italicLast && paragraphs.length > 1 && index === paragraphs.length - 1 ?
        'EnigmaItalic' : layer.font;
      const spacing = family === "EnigmaItalic" ? layer.italicTracking ?? tracking : tracking;
      font(ctx, family, fontSize, spacing * scale);
      const wrapped = layer.flow && !original ? roleLines(ctx, paragraph, available) : [paragraph];
      return wrapped.map(text => {
        const m = ctx.measureText(text);
        return { text, family, spacing, width: textWidth(ctx, text), descent: m.actualBoundingBoxDescent };
      });
    });
    const bottom = y + .7 * fontSize + (lines.length - 1) * leading + Math.max(0, lines.at(-1).descent);
    return { lines, leading, fits: lines.every(line => line.width <= available + .05) &&
      bottom <= (layer.bottom ?? height) };
  }

  layout = fitAt(size);
  if (!original && !layout.fits) {
    let low = 0;
    let high = size;
    for (let i = 0; i < 18; i++) {
      const mid = (low + high) / 2;
      if (fitAt(mid).fits) low = mid;
      else high = mid;
    }
    letters = low;
    layout = fitAt(letters);
  }

  ctx.fillStyle = layer.color;
  layout.lines.forEach((line, index) => {
    font(ctx, line.family, letters, line.spacing * letters / size);
    ctx.textAlign = align;
    ctx.fillText(line.text, origin, y + .7 * letters + index * layout.leading);
  });
}


function drawLogo(ctx, layer, original, replacement) {
  const { x, y, w, h } = layer;
  if (!replacement) {
    ctx.drawImage(original, x, y, w, h);
    return;
  }
  const scale = Math.min(layer.maxW / replacement.naturalWidth, layer.maxH / replacement.naturalHeight);
  const width = replacement.naturalWidth * scale;
  const height = replacement.naturalHeight * scale;
  const top = layer.anchor === 'bottom-right' ? y + h - height : y;
  ctx.drawImage(replacement, x + w - width, top, width, height);
}


function drawFixedCampaignCopy(ctx, layer, value) {
  const { x, y, size, font: family, tracking, maxWidth, leading, wrapAbove } = layer;
  font(ctx, family, size, tracking);
  const paragraphs = value.split('\n');
  const lines = paragraphs.flatMap(paragraph => roleLines(ctx, paragraph, maxWidth));
  const baseline = y + .7 * size + (layer.value.split('\n').length - 1) * leading;
  const maxLines = Math.floor((baseline - .7 * size - wrapAbove) / leading) + 1;
  const visible = lines.slice(0, maxLines);
  const first = Math.min(y + .7 * size, baseline - (visible.length - 1) * leading);
  ctx.fillStyle = layer.color;
  const rightAligned = layer.align === 'RIGHT';
  ctx.textAlign = rightAligned ? 'right' : 'left';
  const anchor = rightAligned ? x + maxWidth : x;
  visible.forEach((line, i) => ctx.fillText(line, anchor, first + i * leading));
  return lines.length > maxLines;
}
