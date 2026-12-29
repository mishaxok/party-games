import { minPlayersOf, type WhoCatalogInfo, type WhoRoomView } from '@party/shared';
import type { GameScreens } from '../../room/game';
import { Avatar, Avatars } from './Avatar';
import { whoError } from './actions';
import { tripCue, type PublicTrip } from './cues';
import { isTripLike, startHint } from './hint';
import { ResultsScreen } from './ResultsScreen';
import { SettingsPanel } from './SettingsPanel';
import { getWhoTexts } from './texts';
import { TripScreen } from './TripScreen';
import { isWritten } from './written';

/** Only this of the room is heard. */
const publicTrip = ({ code, phase, game }: WhoRoomView): PublicTrip => ({ code, phase, step: game.trip?.step ?? null });

/** "Кто из нас?" for the common screens. */
export const whoScreens: GameScreens<WhoRoomView, WhoCatalogInfo> = {
  LobbySettings: SettingsPanel,
  PlayerIcon: ({ room, playerId }) => (
    <Avatars value={room.game.avatars}>
      <Avatar id={playerId} />
    </Avatars>
  ),
  minPlayers: ({ game }) => minPlayersOf(game.settings.program),
  startLabel(_t, { game }) {
    const texts = getWhoTexts();
    const { program } = game.settings;
    if (game.tripNumber > 0) return program === 'trip' ? texts.startNew : texts[program].startNew;
    return isTripLike(program) ? texts.start : texts.evening.start;
  },
  startHint: (_t, room, isHost) => startHint(getWhoTexts(), room, isHost),
  errorText: (t, code) => whoError(t, getWhoTexts(), code),
  Playing: TripScreen,
  Results: ResultsScreen,
  isWriting({ game }) {
    const card = game.trip?.card;
    return card !== undefined && card !== null && isWritten(card) && card.entry !== null;
  },
  rules(_t, room) {
    const program = room?.game.settings.program ?? 'trip';
    return { cards: program === 'trip' ? getWhoTexts().rules : getWhoTexts()[program].rules };
  },
  cue: (before, now) => tripCue(before && publicTrip(before), now && publicTrip(now)),
};
