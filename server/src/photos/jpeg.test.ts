import { describe, expect, it } from 'vitest';
import { cleanJpeg } from './jpeg.js';
import { END, frame, jpeg, part, photoOf, scan, START } from './jpeg.fixture.js';

const table = part(0xdb, 'table');

describe('cleanJpeg', () => {
  it('leaves a clean photo as it is', () => {
    expect(cleanJpeg(photoOf())).toEqual(photoOf());
    const progressive = jpeg(table, frame(720, 720, 0xc2), scan(), part(0xc4, 'more'), scan());
    expect(cleanJpeg(progressive)).toEqual(progressive);
  });

  it('throws away everything that is not the picture', () => {
    const exif = part(0xe1, 'Exif\0\0 GPS 50.45 30.52');
    const dirty = jpeg(part(0xe0, 'JFIF'), exif, table, part(0xfe, 'a comment'), frame(300, 200), scan(), exif, scan());
    expect(cleanJpeg(dirty)).toEqual(jpeg(table, frame(300, 200), scan(), scan()));
    // Phones hide videos and second photos after the end.
    expect(cleanJpeg(Buffer.concat([photoOf(), exif]))).toEqual(photoOf());
  });

  it('knows about the padding between the parts', () => {
    expect(cleanJpeg(jpeg(table, Buffer.from([0xff, 0xff]), frame(300, 200), scan()))).toEqual(jpeg(table, frame(300, 200), scan()));
  });

  it.each([
    ['nothing', Buffer.alloc(0)],
    ['a page', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['a PNG', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['a page after the first bytes of a JPEG', Buffer.concat([START, Buffer.from('<script>alert(1)</script>')])],
    ['only the start and the end', jpeg()],
    ['no picture data', jpeg(table, frame(300, 200))],
    ['no sizes', jpeg(table, scan())],
    ['two sizes', jpeg(frame(300, 200), frame(300, 200), scan())],
    ['cut off in the data', photoOf().subarray(0, -10)],
    ['cut off in a part', Buffer.concat([START, table.subarray(0, 6)])],
    ['cut off in the length of a part', Buffer.concat([START, table.subarray(0, 3)])],
    ['a part of no length', Buffer.concat([START, Buffer.from([0xff, 0xdb, 0, 0]), END])],
    ['sizes cut off', jpeg(part(0xc0, 'abc'), scan())],
    ['too wide', jpeg(frame(721, 200), scan())],
    ['too high', jpeg(frame(200, 60_000), scan())],
    ['empty', jpeg(frame(0, 200), scan())],
  ])('refuses %s', (_, bytes) => {
    expect(cleanJpeg(bytes)).toBeNull();
  });
});
