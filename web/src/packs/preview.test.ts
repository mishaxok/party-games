import { describe, expect, it } from 'vitest';
import { parsePackText } from '@party/shared';
import { previewGroups } from './preview';

describe('previewGroups', () => {
  it('puts items without a category first, then categories in order, and marks lines with errors', () => {
    const result = parsePackText(
      [
        '# Места',
        '## Отдых',
        'Пляж: турист',
        'Порт: моряк',
        '## Город',
        'Парк:',
        '## Отдых',
        'Кемпинг: турист',
      ].join('\n'),
    );
    const groups = previewGroups(result);
    expect(groups.map((g) => [g.category, g.items.map((i) => i.text)])).toEqual([
      ['Отдых', ['Пляж', 'Порт', 'Кемпинг']],
      ['Город', ['Парк']],
    ]);
    expect(groups[1]!.items[0]).toMatchObject({ text: 'Парк', line: 6, hasError: true });
    expect(groups[0]!.items[0]!.hasError).toBe(false);
  });

  it('shows items without a category as one group', () => {
    const groups = previewGroups(parsePackText('# Звери\nКот\nПёс'));
    expect(groups).toEqual([
      {
        category: null,
        items: [expect.objectContaining({ text: 'Кот' }), expect.objectContaining({ text: 'Пёс' })],
      },
    ]);
  });

  it('shows nothing for an empty text', () => {
    expect(previewGroups(parsePackText(''))).toEqual([]);
  });
});
