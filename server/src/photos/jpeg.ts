// What a phone has sent as a photo: is it a JPEG, how large, and without anything but the picture.
// A browser that is not ours could send a photo as the camera made it, with the place where it was taken.
import { PHOTO_LIMITS } from '@party/shared';

const START = 0xd8;
const END = 0xd9;
const SCAN = 0xda;
const COMMENT = 0xfe;

/** Sizes of the picture: every kind of frame, but not the tables that are numbered among them. */
const isFrame = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
/** APP0…APP15: Exif with the place and the time, thumbnails, colour profiles. */
const isAbout = (marker: number) => (marker >= 0xe0 && marker <= 0xef) || marker === COMMENT;
/** Inside the picture's data: a plain 0xff, or a restart. */
const isData = (byte: number) => byte === 0 || (byte >= 0xd0 && byte <= 0xd7);

/** Only the picture: no metadata, nothing after its end. null: not a JPEG, a broken one, or too large a picture. */
export function cleanJpeg(bytes: Buffer): Buffer | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== START) return null;
  const kept: Buffer[] = [bytes.subarray(0, 2)];
  let hasFrame = false;
  let hasScan = false;
  let at = 2;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      at++; // padding between the parts
      continue;
    }
    if (marker === END) {
      kept.push(bytes.subarray(at, at + 2));
      return hasFrame && hasScan ? Buffer.concat(kept) : null;
    }
    if (at + 4 > bytes.length) return null;
    const length = bytes.readUInt16BE(at + 2);
    let end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    if (isFrame(marker)) {
      if (hasFrame || length < 8) return null;
      const [height, width] = [bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 7)];
      if (width === 0 || height === 0 || Math.max(width, height) > PHOTO_LIMITS.side) return null;
      hasFrame = true;
    }
    if (marker === SCAN) {
      if (!hasFrame) return null;
      hasScan = true;
      while (end + 1 < bytes.length && !(bytes[end] === 0xff && !isData(bytes[end + 1]!))) end++;
    }
    if (!isAbout(marker)) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null; // cut off
}
