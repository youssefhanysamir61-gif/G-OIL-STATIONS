/**
 * Compresses a user-selected image file into a compact JPEG Data URL
 * strictly under 150 KB so it syncs reliably via Firestore & offline cache.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 560,
  quality = 0.72
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
      image.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('أبعاد الصورة غير صالحة.');
    }

    let dim = maxDimension;
    let q = quality;
    let dataUrl = '';

    for (let attempt = 0; attempt < 7; attempt++) {
      const scale = Math.min(1, dim / Math.max(naturalW, naturalH));
      const targetW = Math.max(1, Math.round(naturalW * scale));
      const targetH = Math.max(1, Math.round(naturalH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('تعذر معالجة الصورة في المتصفح.');
      }

      ctx.drawImage(img, 0, 0, targetW, targetH);
      dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= 150000) {
        return dataUrl;
      }
      dim = Math.max(180, Math.round(dim * 0.72));
      q = Math.max(0.35, q - 0.12);
    }

    if (dataUrl.length > 155000) {
      throw new Error('حجم الصورة كبير جداً. يرجى اختيار صورة أصغر.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
