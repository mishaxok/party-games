import { spyRoom, type GameErrorCode, type SpyCatalogInfo, type SpyRoomView } from '@party/shared';
import type { GameScreens } from '../../room/game';
import { roomCue } from '../../sound/cues';
import { gameActions, gameError } from './actions';
import { GameScreen } from './GameScreen';
import { ResultsScreen } from './ResultsScreen';
import { rulesLabel, spyRules } from './rules';
import { SettingsPanel } from './SettingsPanel';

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
  cue: (before, now, playerId) => roomCue(before && spyRoom(before), now && spyRoom(now), playerId),
};
