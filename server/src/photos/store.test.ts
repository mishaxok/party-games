import { describe, expect, it } from 'vitest';
import { createPhotoStore } from './store.js';

const photo = (bytes: number) => Buffer.alloc(bytes);

describe('the photo store', () => {
  it('gives a photo only with the code of its room', () => {
    const store = createPhotoStore();
    const id = store.add('AAAA', photo(10))!;
    expect(store.get('AAAA', id)).toEqual(photo(10));
    expect(store.get('BBBB', id)).toBeUndefined();
    expect(store.get('AAAA', 'another')).toBeUndefined();
  });

  it('holds only so much for a room and for the server', () => {
    const store = createPhotoStore({ room: 100, server: 150 });
    const first = store.add('AAAA', photo(60))!;
    expect(store.add('AAAA', photo(41))).toBeNull();
    expect(store.add('AAAA', photo(40))).not.toBeNull();
    expect(store.add('BBBB', photo(51))).toBeNull();
    expect(store.add('BBBB', photo(50))).not.toBeNull();
    expect(store.size()).toBe(150);
    store.keepOnly('AAAA', [first]);
    expect(store.size()).toBe(110);
    expect(store.add('AAAA', photo(40))).not.toBeNull();
  });

  it('deletes all but the needed ones, and only of this room', () => {
    const store = createPhotoStore();
    const [one, two] = [store.add('AAAA', photo(1))!, store.add('AAAA', photo(2))!];
    const other = store.add('BBBB', photo(4))!;
    store.keepOnly('AAAA', [two, 'gone long ago']);
    expect(store.get('AAAA', one)).toBeUndefined();
    expect(store.get('AAAA', two)).toBeDefined();
    store.keepOnly('AAAA', []);
    store.keepOnly('AAAA', []);
    expect(store.get('BBBB', other)).toBeDefined();
    expect(store.size()).toBe(4);
  });
});
