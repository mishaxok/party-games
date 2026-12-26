import { spyHint, type SpyDifficulty, type SpyMode } from '@party/shared';
import type { Texts } from '../i18n';

/** One card of the "how to play" screen. */
export interface HowToPlayCard {
  icon: string;
  title: string;
  text: string;
}

/** What the spy sees, in one sentence (SPEC 2.2 via spyHint): for the lobby and the rules. */
export function spyHintText(t: Texts, mode: SpyMode, difficulty: SpyDifficulty): string {
  const { list, category } = spyHint(mode, difficulty);
  return t.rules.spySees[mode][list && category ? 'both' : list ? 'list' : category ? 'category' : 'nothing'];
}

/** The room's choices in one line, shown under the rules title: "Words · Hardcore · Online". */
export function rulesLabel(t: Texts, mode: SpyMode, difficulty: SpyDifficulty, online: boolean): string {
  const { modes, difficulties, online: onlineName, live } = t.settings;
  return [modes[mode], difficulties[difficulty], online ? onlineName : live].join(' · ');
}

/**
 * The basic rules of Spy, one idea per card, told for the room's mode, difficulty and way of
 * asking (outside a room: locations on normal, live). The screen just shows whatever list it gets.
 */
export function spyRules(
  t: Texts,
  mode: SpyMode = 'locations',
  difficulty: SpyDifficulty = 'normal',
  online = false,
): readonly HowToPlayCard[] {
  const { rules } = t;
  const oneTry = rules.oneTry[mode][spyHint(mode, difficulty).list ? 'list' : 'type'];
  return [
    { icon: '🕵️', title: rules.spyTitle, text: rules.spyText[mode] },
    { icon: '👆', title: rules.lookTitle, text: rules.lookText },
    online
      ? { icon: '💬', title: rules.onlineTitle, text: rules.onlineText }
      : { icon: '🎤', title: rules.liveTitle, text: rules.liveText },
    { icon: '🗳', title: rules.voteTitle, text: rules.voteText },
    {
      icon: '🎯',
      title: rules.difficultyTitle(t.settings.difficulties[difficulty]),
      text: `${spyHintText(t, mode, difficulty)} ${oneTry} ${rules.oneTryRest}`,
    },
  ];
}
