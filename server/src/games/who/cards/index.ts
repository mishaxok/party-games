// Every kind of card the game can play: a new one is a file here and a line in this list.
import type { TripCardType } from '../plan.js';
import { aboutUs } from './aboutUs.js';
import type { CardModule } from './card.js';
import { context } from './context.js';
import { doodle } from './doodle.js';
import { hero } from './hero.js';
import { mimic } from './mimic.js';
import { passItOn } from './passItOn.js';
import { quip } from './quip.js';
import { remix } from './remix.js';
import { sync } from './sync.js';
import { truthHero } from './truthHero.js';
import { truthWorld } from './truthWorld.js';
import { twoTruths } from './twoTruths.js';
import { vote } from './vote.js';
import { warp } from './warp.js';
import { whose } from './whose.js';

/** The trip gives a module only its own card and data, so it needn't know their types. */
type AnyCardModule = CardModule<any, any>;

export const CARD_MODULES: Record<TripCardType, AnyCardModule> = { vote, hero, quip, truthHero, truthWorld, twoTruths, aboutUs, whose, sync, remix, context, mimic, doodle, warp, passItOn };
