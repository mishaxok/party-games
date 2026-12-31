// What a game is for the site: everything the common screens ask it for. The common part (this
// folder) brings the players together and keeps them connected; what they play is the game's.
import type { ComponentType } from 'react';
import type { GameInfo, RoomViewOf } from '@party/shared';
import type { Texts } from '../i18n';
import type { Part } from '../part';
import type { Cue } from '../sound/cues';
import type { SettingsOutcome } from './outcomes';

/** A room of whatever game: who is in it is known, what is in `game` only the game knows. */
export type AnyRoom = RoomViewOf<{ id: string }>;

/** One card of the "how to play" screen. */
export interface HowToPlayCard {
  icon: string;
  title: string;
  text: string;
}

export interface LobbySettingsProps<Room, Catalog> {
  room: Room;
  /** The built-in content to choose from, in the player's language. */
  catalog: Catalog;
  isHost: boolean;
  /** Only the fields that change. */
  onUpdate: (patch: object) => Promise<SettingsOutcome>;
  /** Copies one of the host's own packs into the room and chooses it. */
  onAddPack: (packId: string, ownerToken: string) => Promise<SettingsOutcome>;
}

export interface GameScreenProps<Room> {
  room: Room;
  playerId: string;
  /** The player's key to the room, for what doesn't go through the socket (photos/). */
  sessionToken: string;
  /** false: moves would be lost, so the buttons are disabled. */
  connected: boolean;
  onLeave: () => void;
}

/** The site's part of a game: one file, downloaded when somebody opens the game. */
export interface GameScreens<Room extends AnyRoom, Catalog> {
  /** The game's settings in the lobby: the host changes them, the others read them. */
  LobbySettings: ComponentType<LobbySettingsProps<Room, Catalog>>;
  /** Before every name in the lobby, if the players have something of the game's there. */
  PlayerIcon?: ComponentType<{ room: Room; playerId: string }>;
  /** If it depends on the settings; otherwise it is `GameInfo.minPlayers`. */
  minPlayers?: (room: Room) => number;
  /** The host's button in the lobby. */
  startLabel: (t: Texts, room: Room) => string;
  /** Under that button, once there are enough players. `blocked`: the game can't start yet, and why. */
  startHint: (t: Texts, room: Room, isHost: boolean) => { text: string; blocked?: boolean };
  /** Why the server refused to start the game or to make a move. */
  errorText: (t: Texts, code: string) => string;
  Playing: ComponentType<GameScreenProps<Room>>;
  Results: ComponentType<GameScreenProps<Room>>;
  /**
   * Is the player writing now? Then a lost connection doesn't lock the screen: the keyboard stays and
   * the text goes on. The screen has to disable its buttons itself (`connected`).
   */
  isWriting?: (room: Room) => boolean;
  /** For the "?" button. `label`: what this room has chosen; `room` is null outside a room. */
  rules: (t: Texts, room: Room | null) => { cards: readonly HowToPlayCard[]; label?: string };
  /**
   * What the phone says when the room changes. The whole table hears it: only what everybody in the
   * room knows may decide, never what the server showed this player alone.
   */
  cue: (before: Room | null, now: Room | null, playerId: string) => Cue | null;
}

/** The common screens give a game only what the server sent for it, so they needn't know the types. */
export type AnyGameScreens = GameScreens<any, any>;

/** A game in the site's list (games/index.ts): what is known before its screens have come. */
export interface SiteGame {
  info: GameInfo;
  name: (t: Texts) => string;
  screens: Part<AnyGameScreens>;
}
