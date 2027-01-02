/**
 * Compresses and optionally center-crops a user-selected gallery image
 * into a compact WebP or JPEG data URL suitable for chat media, localStorage, and avatars.
 */
function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const canObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
    if (canObjectUrl) {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, cleanup: () => URL.revokeObjectURL(objectUrl) });
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        loadImageViaFileReader(file).then(resolve, reject);
      };
      img.src = objectUrl;
      return;
    }
    loadImageViaFileReader(file).then(resolve, reject);
  });
}

function loadImageViaFileReader(file: File): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat dibuka.'));
      img.onload = () => resolve({ img, cleanup: () => {} });
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  preferredMime: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const attempt = canvas.toDataURL(preferredMime, quality);
  if (preferredMime === 'image/webp' && !attempt.startsWith('data:image/webp')) {
    return canvas.toDataURL('image/jpeg', quality);
  }
  return attempt;
}

export async function compressImageFileToDataUrl(
  file: File,
  opts?: {
    size?: number;
    cropSquare?: boolean;
    quality?: number;
    mimeType?: 'image/webp' | 'image/jpeg';
    maxDataUrlBytes?: number;
  }
): Promise<string> {
  const maxSize = opts?.size ?? 256;
  const cropSquare = opts?.cropSquare ?? true;
  const initialQuality = opts?.quality ?? 0.82;
  const preferredMime = opts?.mimeType ?? 'image/jpeg';
  const maxDataUrlBytes = opts?.maxDataUrlBytes ?? (cropSquare ? 350_000 : 1_400_000);

  const { img, cleanup } = await loadImageFromFile(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas tidak tersedia.');
    }

    if (cropSquare) {
      const side = Math.min(img.width, img.height);
      const sx = Math.max(0, (img.width - side) / 2);
      const sy = Math.max(0, (img.height - side) / 2);
      canvas.width = maxSize;
      canvas.height = maxSize;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
    } else {
      const ratio = Math.min(1, maxSize / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    let dataUrl = encodeCanvas(canvas, preferredMime, initialQuality);
    if (dataUrl.length > maxDataUrlBytes) {
      for (const q of [0.68, 0.54, 0.42]) {
        if (q >= initialQuality) continue;
        dataUrl = encodeCanvas(canvas, preferredMime, q);
        if (dataUrl.length <= maxDataUrlBytes) break;
      }
    }

    if (dataUrl.length > maxDataUrlBytes && !cropSquare && canvas.width > 480) {
      const scaled = document.createElement('canvas');
      scaled.width = Math.max(1, Math.round(canvas.width * 0.72));
      scaled.height = Math.max(1, Math.round(canvas.height * 0.72));
      const sCtx = scaled.getContext('2d');
      if (sCtx) {
        sCtx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
        dataUrl = encodeCanvas(scaled, preferredMime, 0.65);
      }
    }

    return dataUrl;
  } finally {
    cleanup();
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}
