// The texts of the interface. Every player reads their own language, even in one room: the server
// sends codes and never texts of ours. ru.tsx says which texts there are, the types make the other
// languages have the same ones. Pages loaded lazily keep their texts with them (packs/texts, stats/texts).
import { useSyncExternalStore } from 'react';
import { getLang, onSettingsChange } from '../settings/settings';
import { en } from './en';
import type { Lang } from './languages';
import { ru, type Texts } from './ru';
import { uk } from './uk';

const TEXTS: Record<Lang, Texts> = { ru, uk, en };

/** The language now; the component renders again when the player changes it. */
export const useLang = (): Lang => useSyncExternalStore(onSettingsChange, getLang);

export const useT = (): Texts => TEXTS[useLang()];

/** Outside of rendering (a failed request, say). */
export const getT = (): Texts => TEXTS[getLang()];

export type { Texts };
