import { GeotagPosition } from '../types/ekinerja';

export interface GeotagStampOptions {
  label: string;
  coordsText: string;
  timestampText: string;
  logoDataUrl?: string;
  position: GeotagPosition;
  showLogo: boolean;
  showCoords: boolean;
  showTimestamp: boolean;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawBadgeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function renderGeotagOnCanvas(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
  options: GeotagStampOptions,
): Promise<string> {
  let safeW = Math.max(1, Math.round(targetWidth));
  let safeH = Math.max(1, Math.round(targetHeight));
  const minDim = Math.min(safeW, safeH);
  if (minDim < 320) {
    const upScale = 320 / minDim;
    safeW = Math.round(safeW * upScale);
    safeH = Math.round(safeH * upScale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = safeW;
  canvas.height = safeH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia pada browser.');
  }

  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

  const lines: { text: string; bold: boolean; color: string }[] = [];
  if (options.label.trim()) {
    lines.push({ text: options.label.trim(), bold: true, color: '#FFFFFF' });
  }
  if (options.showTimestamp && options.timestampText.trim()) {
    lines.push({ text: options.timestampText.trim(), bold: false, color: '#E2E8F0' });
  }
  if (options.showCoords && options.coordsText.trim()) {
    lines.push({ text: options.coordsText.trim(), bold: false, color: '#93C5FD' });
  }

  if (lines.length === 0 && !options.showLogo) {
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  const scale = Math.max(0.7, Math.min(1.25, Math.min(canvas.width, canvas.height) / 560));
  const padX = Math.round(14 * scale);
  const padY = Math.round(11 * scale);
  const logoSize = options.showLogo ? Math.round(44 * scale) : 0;
  const logoGap = options.showLogo ? Math.round(12 * scale) : 0;
  const lineHeight = Math.round(18 * scale);
  const fontSizeTitle = Math.round(14 * scale);
  const fontSizeSub = Math.round(12 * scale);

  let maxTextWidth = 0;
  for (const line of lines) {
    ctx.font = `${line.bold ? '700' : '500'} ${line.bold ? fontSizeTitle : fontSizeSub}px system-ui, -apple-system, sans-serif`;
    const measured = ctx.measureText(line.text).width;
    if (measured > maxTextWidth) maxTextWidth = measured;
  }

  const margin = Math.round(14 * scale);
  const maxCardWidth = Math.max(120, canvas.width - margin * 2);
  const cardWidth = Math.min(maxCardWidth, padX * 2 + logoSize + logoGap + maxTextWidth + 8);
  const contentHeight = Math.max(logoSize, lines.length * lineHeight);
  const cardHeight = Math.min(canvas.height - margin * 2, padY * 2 + contentHeight);

  const isRight = options.position === 'bottom-right' || options.position === 'top-right';
  const isTop = options.position === 'top-left' || options.position === 'top-right';

  const cardX = Math.max(
    margin,
    Math.min(canvas.width - margin - cardWidth, isRight ? canvas.width - margin - cardWidth : margin),
  );
  const cardY = Math.max(
    margin,
    Math.min(canvas.height - margin - cardHeight, isTop ? margin : canvas.height - margin - cardHeight),
  );

  // Measured dark contrast scrim for legibility across bright/dark camera frames
  ctx.save();
  drawBadgeRoundedRect(ctx, cardX, cardY, cardWidth, cardHeight, Math.round(10 * scale));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.lineWidth = Math.max(1, Math.round(1.2 * scale));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.stroke();

  if (options.showLogo) {
    const lx = cardX + padX;
    const ly = cardY + Math.round((cardHeight - logoSize) / 2);
    const logoImg = options.logoDataUrl ? await loadImageElement(options.logoDataUrl) : null;

    if (logoImg) {
      ctx.save();
      drawBadgeRoundedRect(ctx, lx, ly, logoSize, logoSize, Math.round(8 * scale));
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(lx, ly, logoSize, logoSize);
      ctx.drawImage(logoImg, lx, ly, logoSize, logoSize);
      ctx.restore();
    } else {
      // Built-in default geotag pin emblem when no custom logo uploaded
      ctx.save();
      drawBadgeRoundedRect(ctx, lx, ly, logoSize, logoSize, Math.round(8 * scale));
      ctx.fillStyle = '#1E3A8A';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      const cx = lx + logoSize / 2;
      const cy = ly + logoSize * 0.42;
      const pinR = logoSize * 0.24;
      ctx.beginPath();
      ctx.arc(cx, cy, pinR, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - pinR * 0.8, cy + pinR * 0.4);
      ctx.lineTo(cx + pinR * 0.8, cy + pinR * 0.4);
      ctx.lineTo(cx, ly + logoSize * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1E3A8A';
      ctx.beginPath();
      ctx.arc(cx, cy, pinR * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const textStartX = cardX + padX + logoSize + logoGap;
  const maxAvailableTextW = Math.max(40, cardWidth - (padX * 2 + logoSize + logoGap));
  let currentY =
    cardY + Math.round((cardHeight - lines.length * lineHeight) / 2) + Math.round(13 * scale);

  for (const line of lines) {
    ctx.font = `${line.bold ? '700' : '500'} ${line.bold ? fontSizeTitle : fontSizeSub}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = line.color;
    let display = line.text;
    while (ctx.measureText(display).width > maxAvailableTextW && display.length > 8) {
      display = `${display.slice(0, -4)}...`;
    }
    ctx.fillText(display, textStartX, currentY);
    currentY += lineHeight;
  }

  ctx.restore();
  return canvas.toDataURL('image/jpeg', 0.86);
}
