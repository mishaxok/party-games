import { Avatar } from './Avatar';

/** Everybody who gave this answer flies in to it, one after another. */
export function Chosen({
  answers,
  answer,
  names,
  jokers,
}: {
  answers: Record<string, string | number>;
  answer: string | number;
  names: Record<string, string>;
  jokers: string[] | null;
}) {
  const ids = Object.keys(answers);
  return (
    <span className="chips">
      {ids.map(
        (id, i) =>
          answers[id] === answer && (
            <span key={id} className="chip fly-in" style={{ animationDelay: `${i * 80}ms` }}>
              <Avatar id={id} />
              <span>
                {names[id]}
                {jokers?.includes(id) && ' 🃏'}
              </span>
            </span>
          ),
      )}
    </span>
  );
}
