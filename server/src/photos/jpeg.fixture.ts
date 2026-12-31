// JPEGs made by hand: the parts are real, the picture in them is not.
import { PHOTO_LIMITS } from '@party/shared';

export const START = Buffer.from([0xff, 0xd8]);
export const END = Buffer.from([0xff, 0xd9]);

export function part(marker: number, body: Buffer | string): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, Buffer.from(body)]);
}

export function frame(width: number, height: number, marker = 0xc0): Buffer {
  const body = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  body.writeUInt16BE(height, 1);
  body.writeUInt16BE(width, 3);
  return part(marker, body);
}

/** With a plain 0xff and a restart inside: neither ends the data. */
export const scan = (data: Buffer = Buffer.from([1, 0xff, 0, 2, 0xff, 0xd0, 3])) => Buffer.concat([part(0xda, 'scan'), data]);

export const jpeg = (...parts: Buffer[]) => Buffer.concat([START, ...parts, END]);

/** A photo as the site sends it, of about so many bytes. */
export const photoOf = (bytes = 100, width: number = PHOTO_LIMITS.side) => jpeg(part(0xdb, 'table'), frame(width, 540), scan(Buffer.alloc(bytes, 7)));
