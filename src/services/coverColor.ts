import { useEffect, useState } from 'react';

const colorCache = new Map<string, string>();

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

/**
 * Extracts a vivid, balanced dominant accent color from an album cover URL.
 * Falls back cleanly to `fallbackHex` if CORS blocks pixel access.
 */
export function useDominantCoverColor(coverUrl: string | undefined, fallbackHex = '#1ed760'): string {
  const [color, setColor] = useState<string>(() => {
    if (coverUrl && colorCache.has(coverUrl)) return colorCache.get(coverUrl)!;
    return fallbackHex;
  });

  useEffect(() => {
    if (!coverUrl) {
      setColor(fallbackHex);
      return;
    }
    const cached = colorCache.get(coverUrl);
    if (cached) {
      setColor(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;
          const [, s, l] = rgbToHsl(r, g, b);
          // Skip near-black and near-white pixels so glow stays vivid on dark obsidian
          if (l < 0.14 || l > 0.88) continue;
          const weight = 0.2 + s * s * 2.4;
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          wSum += weight;
        }

        if (wSum > 0) {
          const [h, s, l] = rgbToHsl(rSum / wSum, gSum / wSum, bSum / wSum);
          // Normalize luminance & saturation gently for tasteful dark-mode ambient glow
          const [nr, ng, nb] = hslToRgb(
            h,
            Math.max(0.42, Math.min(0.85, s * 1.15)),
            Math.max(0.42, Math.min(0.62, l))
          );
          const hex = rgbToHex(nr, ng, nb);
          colorCache.set(coverUrl, hex);
          setColor(hex);
          return;
        }
      } catch {
        // CORS-tainted canvas: keep fallback color silently
      }
      colorCache.set(coverUrl, fallbackHex);
      setColor(fallbackHex);
    };
    img.onerror = () => {
      if (!cancelled) setColor(fallbackHex);
    };
    img.src = coverUrl;

    return () => {
      cancelled = true;
    };
  }, [coverUrl, fallbackHex]);

  return color;
}
