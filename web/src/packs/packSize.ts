import type { PackType } from '@party/shared';
import { plural } from '../spy/plural';

/** "Локации · 5 локаций" */
export function packSize(type: PackType, count: number): string {
  return type === 'locations'
    ? `Локации · ${count} ${plural(count, ['локация', 'локации', 'локаций'])}`
    : `Слова · ${count} ${plural(count, ['слово', 'слова', 'слов'])}`;
}
