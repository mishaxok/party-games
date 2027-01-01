import type { ReactNode } from 'react';
import { WHO_NO_PHOTO, type WhoMimicCard, type WhoStep } from '@party/shared';
import { PhotoTaker } from '../../photos/PhotoTaker';
import { RoomPhoto } from '../../photos/Picture';
import { Avatar } from './Avatar';
import { CardStep, type Send } from './CardStep';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoMimicCard;
  names: Record<string, string>;
  step: WhoStep;
  playerId: string;
  connected: boolean;
  line: string | null;
}

/** Everybody takes a selfie, or plays without one, then all the photos are there and the best is chosen. */
export function MimicStep({ card, names, step, playerId, connected, line }: Props) {
  const { mimic: text, quip } = useWhoTexts();
  const { entry, pictures, canVote, mine } = card;
  return (
    <CardStep card={card} step={step} hint={line ?? (mine !== null ? quip.voted : '')}>
      {(send, busy) => (
        <>
          {entry && (
            <Selfie entry={entry} hint={text.take} busy={busy} connected={connected} send={send} />
          )}
          {pictures && (
            <>
              <p className="muted hint">{text.choose}</p>
              <FaceVote
                faces={pictures.map(({ authorId, photo }) => ({ authorId, picture: photo && <RoomPhoto id={photo} label={names[authorId] ?? ''} /> }))}
                names={names}
                playerId={playerId}
                mine={mine}
                canVote={canVote && connected && !busy}
                onVote={(authorId) => void send(authorId)}
              />
            </>
          )}
        </>
      )}
    </CardStep>
  );
}

interface SelfieProps {
  entry: { photo: string | null; skipped: boolean };
  /** What the photo is for. */
  hint: string;
  busy: boolean;
  connected: boolean;
  send: Send;
}

/** Everybody takes a photo of themselves, or plays without one. */
export function Selfie({ entry, hint, busy, connected, send }: SelfieProps) {
  const text = useWhoTexts().mimic;
  return (
    <>
      <p className="muted hint">{entry.skipped ? text.skipped : hint}</p>
      <PhotoTaker sent={entry.photo} connected={connected} />
      {!entry.skipped && (
        <button type="button" disabled={busy || !connected} onClick={() => void send(WHO_NO_PHOTO)}>
          {text.skip}
        </button>
      )}
    </>
  );
}

interface FaceVoteProps {
  faces: { authorId: string; picture: ReactNode }[];
  names: Record<string, string>;
  playerId: string;
  /** Whose face this player has chosen. */
  mine: string | null;
  canVote: boolean;
  onVote: (authorId: string) => void;
}

/** Tiles with the faces and the names: any but one's own can be chosen. */
export function FaceVote({ faces, names, playerId, mine, canVote, onVote }: FaceVoteProps) {
  const text = useWhoTexts().mimic;
  return (
    <ul className="photo-list">
      {faces.map(({ authorId, picture }) => {
        const isOwn = authorId === playerId;
        return (
          <li key={authorId} className={mine === authorId ? 'selected' : ''}>
            {picture}
            {/* Its area is the whole tile, the photo too (index.css). */}
            <button type="button" aria-pressed={mine === authorId} disabled={!canVote || isOwn} onClick={() => onVote(authorId)}>
              <Avatar id={authorId} />
              <span>
                {names[authorId] ?? ''}
                {isOwn && <span className="small"> ({text.yours})</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
