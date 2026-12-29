import { spyRoom, type GameErrorCode, type SpyCatalogInfo, type SpyRoomView } from '@party/shared';
import type { GameScreens } from '../../room/game';
import { roomCue, type PublicRoom } from '../../sound/cues';
import { gameActions, gameError } from './actions';
import { GameScreen } from './GameScreen';
import { ResultsScreen } from './ResultsScreen';
import { rulesLabel, spyRules } from './rules';
import { SettingsPanel } from './SettingsPanel';

/** The room as the sounds know it: being asked is your turn aloud too, not only in writing. */
function heardRoom(view: SpyRoomView): PublicRoom {
  const room = spyRoom(view);
  return { ...room, round: room.round && { askerId: room.round.askerId, waitingForId: room.round.waitingForId ?? room.round.askingId } };
}

/** "Spy" for the common screens. The game's own screens read the room side by side (spyRoom). */
export const spyScreens: GameScreens<SpyRoomView, SpyCatalogInfo> = {
  LobbySettings: ({ room: { game }, catalog, isHost, onUpdate, onAddPack }) => (
    <SettingsPanel
      settings={game.settings}
      locationSets={catalog.locationSets}
      wordSets={catalog.wordSets}
      customSets={game.customSets}
      customWordSets={game.customWordSets}
      isHost={isHost}
      onUpdate={onUpdate}
      onAddPack={onAddPack}
    />
  ),
  startLabel: (t, room) => (room.game.roundNumber > 0 ? t.lobby.startNew : t.lobby.start),
  startHint: (t, _room, isHost) => ({ text: isHost ? t.lobby.ready : t.lobby.waitHost }),
  errorText: (t, code) => gameError(t, code as GameErrorCode),

  Playing: ({ room, ...player }) => <GameScreen room={spyRoom(room)} actions={gameActions} {...player} />,
  Results: ({ room, ...player }) => <ResultsScreen room={spyRoom(room)} actions={gameActions} {...player} />,

  rules(t, room) {
    if (!room) return { cards: spyRules(t) };
    const { mode, difficulty, online } = room.game.settings;
    return { cards: spyRules(t, mode, difficulty, online), label: rulesLabel(t, mode, difficulty, online) };
  },
  cue(before, now, playerId) {
    // The spy is voted out: the same sound for everyone, and everyone knows who it is already.
    const wasPlaying = before?.code === now?.code && before?.game.round;
    if (wasPlaying && !wasPlaying.lastChance && now?.game.round?.lastChance) return 'reveal';
    return roomCue(before && heardRoom(before), now && heardRoom(now), playerId);
  },
};
