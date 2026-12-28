import { Track } from '../types';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function downloadLyricCardPng(
  track: Track,
  lyricLines: string[],
  styleLabel: string
): Promise<boolean> {
  try {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    // Deep obsidian gradient background
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, track.c1 || '#163024');
    grad.addColorStop(0.45, '#0b0e12');
    grad.addColorStop(1, '#060709');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle soft ambient radial glow
    const rad = ctx.createRadialGradient(W * 0.25, H * 0.2, 40, W * 0.25, H * 0.2, 540);
    rad.addColorStop(0, 'rgba(30,215,96,0.28)');
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);

    // Glass card frame
    ctx.fillStyle = 'rgba(18, 20, 24, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(72, 110, W - 144, H - 220, 48);
    ctx.fill();
    ctx.stroke();

    // Header row: Cover art + Title + Artist
    let loadedImg: HTMLImageElement | null = null;
    if (track.cover) {
      loadedImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = track.cover;
      });
    }

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(128, 170, 148, 148, 28);
    ctx.clip();
    if (loadedImg) {
      ctx.drawImage(loadedImg, 128, 170, 148, 148);
    } else {
      ctx.fillStyle = '#1ed760';
      ctx.fillRect(128, 170, 148, 148);
    }
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(track.title.slice(0, 26), 306, 232);

    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '500 30px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(track.artist.slice(0, 32), 306, 284);

    // Lyric lines body
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 50px -apple-system, BlinkMacSystemFont, sans-serif';
    let y = 460;
    const picked = lyricLines.filter(Boolean).slice(0, 4);
    for (const rawLine of picked) {
      const wrapped = wrapLines(ctx, rawLine, W - 260);
      for (const l of wrapped) {
        if (y > 1060) break;
        ctx.fillText(l, 128, y);
        y += 72;
      }
      y += 22;
    }

    // Bottom brand footer
    ctx.fillStyle = '#1ed760';
    ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('AURALIEYS STUDIO', 128, H - 175);

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`Gaya Suara: ${styleLabel}`, W - 440, H - 175);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auralieys-lirik-${track.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}
