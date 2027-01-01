import type { WhoPassCard, WhoPortrait, WhoStep } from '@party/shared';
import { RoomDrawings } from '../../photos/Picture';
import { sendDraft } from './actions';
import { Avatar } from './Avatar';
import { CardStep } from './CardStep';
import { DrawingPad } from './DrawingPad';
import { Selfie } from './Mimic';
import { Portrait } from './Portrait';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoPassCard;
  names: Record<string, string>;
  step: WhoStep;
  connected: boolean;
  line: string | null;
}

/** The final "pass it on": selfies, then everybody draws on one portrait after another, then the best drawings are chosen. */
export function PassStep({ card, names, step, connected, line }: Props) {
  const { passItOn: text, doodle, quip } = useWhoTexts();
  const { selfie, portrait, entry, portraits, own, canVote, mine } = card;
  const nameOf = ({ ownerId }: WhoPortrait) => names[ownerId] ?? '';
  return (
    <CardStep card={card} step={step} hint={line ?? (mine !== null ? quip.voted : '')}>
      {(send, busy) => (
        <>
          {selfie && <Selfie entry={selfie} hint={doodle.pose} busy={busy} connected={connected} send={send} />}
          {portrait && entry && (
            <RoomDrawings ids={portrait.drawings}>
              {(under) => (
                <DrawingPad
                  entry={entry}
                  playerId={portrait.ownerId}
                  photo={portrait.photo}
                  under={under}
                  label={doodle.canvas}
                  step={step}
                  busy={busy}
                  connected={connected}
                  onDraft={(drawing) => sendDraft(step.id, drawing)}
                  onSend={send}
                />
              )}
            </RoomDrawings>
          )}
          {portraits && (
            <>
              <p className="muted hint">{doodle.choose}</p>
              <ul className="photo-list">
                {portraits.map((one, i) => (
                  <li key={one.ownerId} className={mine === i ? 'selected' : ''}>
                    <FullPortrait portrait={one} label={text.portrait(nameOf(one))} />
                    {/* Its area is the whole tile, the portrait too (index.css). */}
                    <button type="button" aria-pressed={mine === i} disabled={busy || !connected || !canVote || own === i} onClick={() => void send(i)}>
                      <Avatar id={one.ownerId} />
                      <span>
                        {nameOf(one)}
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

/** With everything that is drawn on it. */
export function FullPortrait({ portrait: { ownerId, photo, drawings }, label }: { portrait: WhoPortrait; label: string }) {
  return <RoomDrawings ids={drawings}>{(drawing) => <Portrait playerId={ownerId} photo={photo} label={label} drawing={drawing} />}</RoomDrawings>;
}

/** Under the results: what has come of the final, to look at once more. */
export function Keepsakes({ portraits, names }: { portraits: WhoPortrait[]; names: Record<string, string> }) {
  const text = useWhoTexts().passItOn;
  return (
    <section className="keepsakes">
      <h2>{text.keepsakes}</h2>
      <p className="muted hint">{text.keepsakesHint}</p>
      <ul className="photo-list">
        {portraits.map((portrait) => {
          /** Whoever has left is not in the table: only their animal is known. */
          const name = names[portrait.ownerId];
          return (
            <li key={portrait.ownerId}>
              <FullPortrait portrait={portrait} label={name ? text.portrait(name) : text.keepsakes} />
              <span className="reveal-name">
                <Avatar id={portrait.ownerId} />
                {name && <b>{name}</b>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
