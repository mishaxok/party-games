import type { WhoStep, WhoWarpCard } from '@party/shared';
import { RoomWarp } from '../../photos/Picture';
import { sendDraft } from './actions';
import { CardStep } from './CardStep';
import { FaceVote, Selfie } from './Mimic';
import { Stretched } from './Stretched';
import { StretchPad } from './StretchPad';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoWarpCard;
  names: Record<string, string>;
  step: WhoStep;
  playerId: string;
  connected: boolean;
  line: string | null;
}

/** Everybody takes a selfie, pulls and squeezes it, then the best face is chosen. */
export function WarpStep({ card, names, step, playerId, connected, line }: Props) {
  const { warp: text, doodle, quip } = useWhoTexts();
  const { selfie, photo, entry, faces, canVote, mine } = card;
  return (
    <CardStep card={card} step={step} hint={line ?? (mine !== null ? quip.voted : '')}>
      {(send, busy) => (
        <>
          {selfie && <Selfie entry={selfie} hint={text.pose} busy={busy} connected={connected} send={send} />}
          {entry && (
            <StretchPad
              entry={entry}
              playerId={playerId}
              photo={photo}
              label={doodle.canvas}
              step={step}
              busy={busy}
              connected={connected}
              onDraft={(warp) => sendDraft(step.id, warp)}
              onSend={send}
            />
          )}
          {faces && (
            <>
              <p className="muted hint">{text.choose}</p>
              <FaceVote
                faces={faces.map((face) => ({ authorId: face.authorId, picture: <StretchedFace face={face} label={names[face.authorId] ?? ''} /> }))}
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

/** One of the faces, as its author has left it. */
export function StretchedFace({ face: { authorId, photo, warp }, label }: { face: NonNullable<WhoWarpCard['faces']>[number]; label: string }) {
  return (
    <RoomWarp id={warp}>
      {(loaded) => <Stretched playerId={authorId} photo={photo} label={label} warp={loaded} />}
    </RoomWarp>
  );
}
