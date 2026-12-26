import { useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH, ROOM_CODE_LENGTH } from '@party/shared';

const NAME_KEY = 'party:name';

interface Props {
  initialCode: string;
  busy: boolean;
  error: string;
  onCreate: (name: string) => void;
  onJoin: (code: string, name: string) => void;
}

export function HomeScreen({ initialCode, busy, error, onCreate, onJoin }: Props) {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [code, setCode] = useState(initialCode);
  const invited = initialCode !== '';

  function rememberName(): string {
    const trimmed = name.trim();
    localStorage.setItem(NAME_KEY, trimmed);
    return trimmed;
  }

  function join(event: FormEvent) {
    event.preventDefault();
    onJoin(code, rememberName());
  }

  return (
    <>
      <h1>Шпион</h1>

      <label className="field">
        <span>Твоё имя</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          autoCapitalize="words"
          enterKeyHint="next"
          placeholder="Имя или прозвище"
        />
      </label>

      <form className="card" onSubmit={join}>
        <label className="field">
          <span>Код комнаты</span>
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={ROOM_CODE_LENGTH + 2}
            autoCapitalize="characters"
            autoComplete="off"
            enterKeyHint="go"
            spellCheck={false}
            placeholder="ABCD"
          />
        </label>
        <button type="submit" className={invited ? 'primary' : ''} disabled={busy}>
          Войти в комнату
        </button>
      </form>

      {!invited && (
        <button type="button" className="primary" disabled={busy} onClick={() => onCreate(rememberName())}>
          Создать комнату
        </button>
      )}

      {error && <p className="error">{error}</p>}

      {!invited && (
        <a className="hint muted pack-link" href="/packs">
          Мои паки — свои локации и слова
        </a>
      )}
    </>
  );
}
