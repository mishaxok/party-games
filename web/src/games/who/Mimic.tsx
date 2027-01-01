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
              <ul className="photo-list">
                {pictures.map(({ authorId, photo }) => {
                  const isOwn = authorId === playerId;
                  const name = names[authorId] ?? '';
                  return (
                    <li key={authorId} className={mine === authorId ? 'selected' : ''}>
                      {photo && <RoomPhoto id={photo} label={name} />}
                      {/* Its area is the whole tile, the photo too (index.css). */}
                      <button type="button" aria-pressed={mine === authorId} disabled={busy || !connected || !canVote || isOwn} onClick={() => void send(authorId)}>
                        <Avatar id={authorId} />
                        <span>
                          {name}
                          {isOwn && <span className="small"> ({text.yours})</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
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
