import { WHO_NO_PHOTO, type WhoDoodleCard, type WhoStep } from '@party/shared';
import { PhotoTaker } from '../../photos/PhotoTaker';
import { RoomDrawing } from '../../photos/Picture';
import { sendDraft } from './actions';
import { Avatar } from './Avatar';
import { CardStep } from './CardStep';
import { DrawingPad } from './DrawingPad';
import { Portrait } from './Portrait';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoDoodleCard;
  names: Record<string, string>;
  step: WhoStep;
  playerId: string;
  connected: boolean;
  line: string | null;
}

/** The hero takes a selfie, everybody draws on it, then the best drawing is chosen. */
export function DoodleStep({ card, names, step, playerId, connected, line }: Props) {
  const { doodle: text, mimic, quip } = useWhoTexts();
  const { heroId, stage, photo, entry, drawings, own, canVote, mine } = card;
  const hero = names[heroId] ?? '';
  return (
    <CardStep card={card} step={step} hint={line ?? (mine !== null ? quip.voted : '')} counted={stage !== 'photo'}>
      {(send, busy) => (
        <>
          {stage === 'photo' && heroId === playerId && (
            <>
              <p className="muted hint">{text.pose}</p>
              <PhotoTaker sent={photo} connected={connected} />
              <button type="button" disabled={busy || !connected} onClick={() => void send(WHO_NO_PHOTO)}>
                {mimic.skip}
              </button>
            </>
          )}
          {stage === 'photo' && heroId !== playerId && (
            <p className="turn about-hero">
              <Avatar id={heroId} big />
              <span>{text.waits(hero)}</span>
            </p>
          )}
          {/* No key: if the hero leaves, their photo turns into the animal, and what is drawn stays. */}
          {entry && (
            <DrawingPad
              entry={entry}
              playerId={heroId}
              photo={photo}
              label={text.canvas}
              step={step}
              busy={busy}
              connected={connected}
              onDraft={(drawing) => sendDraft(step.id, drawing)}
              onSend={send}
            />
          )}
          {drawings && (
            <>
              <p className="muted hint">{text.choose}</p>
              <ul className="photo-list">
                {drawings.map((id, i) => (
                  <li key={id} className={mine === i ? 'selected' : ''}>
                    <Doodle id={id} card={card} label={text.number(i + 1)} />
                    {/* Its area is the whole tile, the drawing too (index.css). */}
                    <button type="button" aria-pressed={mine === i} disabled={busy || !connected || !canVote || own === i} onClick={() => void send(i)}>
                      <span>
                        {text.number(i + 1)}
                        {own === i && <span className="small"> ({text.yours})</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </CardStep>
  );
}

/** One of the drawings, on the hero. */
export function Doodle({ id, card: { heroId, photo }, label }: { id: string; card: WhoDoodleCard; label: string }) {
  return <RoomDrawing id={id}>{(drawing) => <Portrait playerId={heroId} photo={photo} label={label} drawing={drawing} />}</RoomDrawing>;
}
