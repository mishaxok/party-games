import type { WhoCatalogInfo, WhoRoomView } from '@party/shared';
import type { GameScreens } from '../../room/game';
import { Avatar, Avatars } from './Avatar';
import { whoError } from './actions';
import { tripCue, type PublicTrip } from './cues';
import { startHint } from './hint';
import { ResultsScreen } from './ResultsScreen';
import { SettingsPanel } from './SettingsPanel';
import { getWhoTexts } from './texts';
import { TripScreen } from './TripScreen';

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
  startLabel(_t, { game }) {
    const { start, startNew } = game.settings.program === 'trip' ? getWhoTexts() : getWhoTexts().jokes;
    return game.tripNumber > 0 ? startNew : start;
  },
  startHint: (_t, room, isHost) => startHint(getWhoTexts(), room, isHost),
  errorText: (t, code) => whoError(t, getWhoTexts(), code),
  Playing: TripScreen,
  Results: ResultsScreen,
  isWriting({ game }) {
    const card = game.trip?.card;
    return (card?.type === 'quip' || card?.type === 'truthWorld') && card.entry !== null;
  },
  rules: (_t, room) => ({ cards: room?.game.settings.program === 'jokes' ? getWhoTexts().jokes.rules : getWhoTexts().rules }),
  cue: (before, now) => tripCue(before && publicTrip(before), now && publicTrip(now)),
};
