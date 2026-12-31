// A photo from the camera -> a small JPEG for the server. Drawing it anew leaves the metadata behind,
// the place where it was taken too.
import { PHOTO_LIMITS } from '@party/shared';

/** The same shape with the longer side at most `side`; a small one stays as it is. */
export function fitInside(width: number, height: number, side: number = PHOTO_LIMITS.side): { width: number; height: number } {
  const scale = Math.min(1, side / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** From good to still fine on a phone's screen. */
const QUALITIES = [0.85, 0.7, 0.5, 0.3];

/** The best one that the server will take; null: none of them, or the browser can't make a JPEG. */
export async function bestThatFits(encode: (quality: number) => Promise<Blob | null>): Promise<Blob | null> {
  for (const quality of QUALITIES) {
    const photo = await encode(quality);
    // A browser without JPEG gives a PNG instead of an error.
    if (photo?.type !== 'image/jpeg') return null;
    if (photo.size <= PHOTO_LIMITS.bytes) return photo;
  }
  return null;
}

/** null: not a picture, or one that this browser can't read. */
export async function shrinkPhoto(file: Blob): Promise<Blob | null> {
  let picture: ImageBitmap | undefined;
  try {
    // The camera writes which way is up into the metadata: it has to be turned before they are gone.
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    Object.assign(canvas, fitInside(picture.width, picture.height));
    const pen = canvas.getContext('2d');
    if (!pen) return null;
    pen.fillStyle = '#fff'; // under a transparent picture: a JPEG would make it black
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return await bestThatFits((quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality)));
  } catch {
    return null;
  } finally {
    picture?.close(); // tens of megabytes: not left for the garbage collector
  }
}
