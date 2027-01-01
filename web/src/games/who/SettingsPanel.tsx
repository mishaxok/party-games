import { useState } from 'react';
import {
  chosenSpecialCards,
  cameraStops,
  finalOf,
  minPlayersOf,
  HEROES_PER_STOP,
  MIN_ANONYMOUS_PLAYERS,
  specialCards,
  stopsNeeded,
  WHO_FINALS,
  WHO_LANGS,
  WHO_LENGTHS,
  WHO_LEVELS,
  WHO_PACES,
  WHO_PROGRAMS,
  type WhoCatalogInfo,
  type WhoRoomView,
  type WhoSettings,
  type WhoTheme,
} from '@party/shared';
import { useLang, useT } from '../../i18n';
import { LANG_NAME } from '../../i18n/languages';
import type { LobbySettingsProps } from '../../room/game';
import type { SettingsOutcome } from '../../room/outcomes';
import { AdultPanel } from './AdultPanel';
import { Narrator } from './Narrator';
import { OwnPacks, PROGRAMS_WITH_OWN } from './OwnPacks';
import { useWhoTexts } from './texts';

interface ChoiceProps<Option extends string | number> {
  label: string;
  options: readonly Option[];
  names: Record<Option, string>;
  chosen: Option;
  onChoose: (option: Option) => void;
  hint: string;
}

function Choice<Option extends string | number>({ label, options, names, chosen, onChoose, hint }: ChoiceProps<Option>) {
  return (
    <div className="setting">
      <span>{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === chosen}
            className={option === chosen ? 'selected' : ''}
            onClick={() => onChoose(option)}
          >
            {names[option]}
          </button>
        ))}
      </div>
      <p className="muted hint-left">{hint}</p>
    </div>
  );
}

export function SettingsPanel({ room, catalog, isHost, onUpdate, onAddPack }: LobbySettingsProps<WhoRoomView, WhoCatalogInfo>) {
  const t = useT();
  const lang = useLang();
  const texts = useWhoTexts();
  const text = texts.settings;
  const [error, setError] = useState('');
  const { settings, stopsAvailable, adults } = room.game;

  const isTrip = settings.program === 'trip';
  const isSync = settings.program === 'sync';
  const jokes = settings.jokes ? 'on' : 'off';
  const facts = settings.facts ? 'on' : 'off';
  // Its facts are for any table.
  const hasLevel = settings.program !== 'lies';
  const special = specialCards(settings, room.players.length);
  const hasFacts = isTrip && special.includes('truthWorld');
  const stops = stopsNeeded(settings);
  const hasStops = stops > 0;
  // Two are too few for the chosen programme: what is there for them?
  const forTwo = room.players.length === 2 && minPlayersOf(settings.program) > 2;
  const whose = settings.whose ? 'on' : 'off';
  const hasWhose = isTrip && special.includes('whose');
  const heroTruth = settings.heroTruth ? 'on' : 'off';
  const remix = settings.remix ? 'on' : 'off';
  const hasRemix = isTrip && special.includes('remix');
  const outOfContext = settings.context ? 'on' : 'off';
  const hasContext = isTrip && special.includes('context');
  const camera = settings.camera ? 'on' : 'off';
  // Not whether it is on now, but whether this length has a card for it.
  const hasCameraCards = cameraStops({ ...settings, camera: true }).length > 0;
  const final = settings.final ? settings.finalCard : 'off';
  // …or a final.
  const hasCamera = isTrip && (hasCameraCards || final === 'passItOn');
  const hasHeroTruth = isTrip && special.includes('truthHero');
  const heroes = stops * HEROES_PER_STOP + chosenSpecialCards(settings, room.players.length).filter((card) => card === 'truthHero').length;
  // A theme with nothing for this level would be a switch that does nothing.
  const themes = catalog.themes.filter((theme) => theme.stops[settings.level] > 0);
  const chosenThemes = themes.filter((theme) => settings.themes.includes(theme.id));

  const ownProgram = PROGRAMS_WITH_OWN.find((program) => program === settings.program);
  const ownChosen = room.game.ownPacks.filter(({ id }) => settings.packIds.includes(id));

  const update = (patch: Partial<WhoSettings>) => run(() => onUpdate(patch));

  async function run(change: () => Promise<SettingsOutcome>) {
    setError('');
    const result = await change();
    if (!result.ok) setError(result.error === 'INVALID_SETTINGS' ? texts.errors.INVALID_ANSWER : t.errors.settings[result.error]);
  }

  const toggle = (id: WhoTheme) =>
    void update({ themes: settings.themes.includes(id) ? settings.themes.filter((theme) => theme !== id) : [...settings.themes, id] });

  const votes = settings.anonymous ? 'anonymous' : 'open';
  // With three players the points tell who voted how anyway.
  const canBeAnonymous = !isSync && room.players.length >= MIN_ANONYMOUS_PLAYERS;

  const adultPanel = adults && <AdultPanel key={settings.level} adults={adults} />;

  if (!isHost) {
    return (
      <>
        <Narrator line={room.game.line} />
        <section className="settings">
          <h2>{t.settings.title}</h2>
          <p>
            {text.program}: <b>{text.programs[settings.program]}</b>
            <br />
            <span className="muted hint-left">{text.programHint[settings.program]}</span>
          </p>
          {isTrip && (
            <>
              <p>
                {text.length}: <b>{text.lengths[settings.length]}</b> <span className="muted">· {text.stops(stops)}</span>
              </p>
              <p>
                {text.jokes}: <b>{text.onOff[jokes]}</b>
              </p>
              {hasWhose && (
                <p>
                  {text.whose}: <b>{text.onOff[whose]}</b>
                </p>
              )}
              {hasHeroTruth && (
                <p>
                  {text.heroTruth}: <b>{text.onOff[heroTruth]}</b>
                </p>
              )}
              {hasFacts && (
                <p>
                  {text.facts}: <b>{text.onOff[facts]}</b>
                </p>
              )}
              {hasRemix && (
                <p>
                  {text.remix}: <b>{text.onOff[remix]}</b>
                </p>
              )}
              {hasContext && (
                <p>
                  {text.context}: <b>{text.onOff[outOfContext]}</b>
                </p>
              )}
              {hasCamera && (
                <p>
                  {text.camera}: <b>{text.onOff[camera]}</b>
                </p>
              )}
              <p>
                {text.final}: <b>{text.finals[finalOf(settings) ?? 'off']}</b>
              </p>
            </>
          )}
          {hasLevel && (
            <p>
              {text.level}: <b>{text.levels[settings.level]}</b>
              <br />
              <span className="muted hint-left">{text.levelHint[settings.level]}</span>
            </p>
          )}
          <p>
            {text.pace}: <b>{text.paces[settings.pace]}</b>
          </p>
          {canBeAnonymous && (
            <p>
              {text.votes}: <b>{text.votesNames[votes]}</b>
              <br />
              <span className="muted hint-left">{text.votesHint[votes]}</span>
            </p>
          )}
          {hasStops && (
            <p>
              {text.themes}: <b>{chosenThemes.map((theme) => text.themeNames[theme.id]).join(', ') || '—'}</b>
            </p>
          )}
          {ownProgram && ownChosen.length > 0 && (
            <p>
              {text.ownPacks}: <b>{ownChosen.map(({ title, questions }) => `${title} (${questions})`).join(', ')}</b>
            </p>
          )}
          {/* Who reads the site in this language expects the questions in it anyway. */}
          {settings.lang !== lang && (
            <p>
              {text.questionsLanguage}: <b>{LANG_NAME[settings.lang]}</b>
            </p>
          )}
          <p className="muted hint-left">{t.settings.hostOnly}</p>
        </section>
        {adultPanel}
      </>
    );
  }

  return (
    <>
      <Narrator line={room.game.line} />
      <section className="settings">
        <h2>{t.settings.title}</h2>
        <Choice
          label={text.program}
          options={WHO_PROGRAMS}
          names={text.programs}
          chosen={settings.program}
          onChoose={(program) => void update({ program })}
          hint={text.programHint[settings.program]}
        />
        {forTwo && <p className="muted hint-left">{text.forTwo}</p>}
        {isTrip && (
          <Choice
            label={text.length}
            options={WHO_LENGTHS}
            names={text.lengths}
            chosen={settings.length}
            onChoose={(length) => void update({ length })}
            hint={text.stops(stops)}
          />
        )}
        {isTrip && heroes < room.players.length && <p className="muted hint-left">{text.fewHeroes(heroes)}</p>}
        {hasLevel && (
          <Choice
            label={text.level}
            options={WHO_LEVELS}
            names={text.levels}
            chosen={settings.level}
            onChoose={(level) => void update({ level })}
            hint={text.levelHint[settings.level]}
          />
        )}
        <Choice
          label={text.pace}
          options={WHO_PACES}
          names={text.paces}
          chosen={settings.pace}
          onChoose={(pace) => void update({ pace })}
          hint={text.paceHint}
        />
        {canBeAnonymous && (
          <Choice
            label={text.votes}
            options={['open', 'anonymous'] as const}
            names={text.votesNames}
            chosen={votes}
            onChoose={(option) => void update({ anonymous: option === 'anonymous' })}
            hint={text.votesHint[votes]}
          />
        )}
        {isTrip && (
          <Choice
            label={text.jokes}
            options={['on', 'off'] as const}
            names={text.onOff}
            chosen={jokes}
            onChoose={(option) => void update({ jokes: option === 'on' })}
            hint={text.jokesHint}
          />
        )}
        {hasWhose && (
          <Choice
            label={text.whose}
            options={['on', 'off'] as const}
            names={text.onOff}
            chosen={whose}
            onChoose={(option) => void update({ whose: option === 'on' })}
            hint={text.whoseHint}
          />
        )}
        {hasHeroTruth && (
          <Choice
            label={text.heroTruth}
            options={['on', 'off'] as const}
            names={text.onOff}
            chosen={heroTruth}
            onChoose={(option) => void update({ heroTruth: option === 'on' })}
            hint={text.heroTruthHint}
          />
        )}
        {hasFacts && (
          <Choice
            label={text.facts}
            options={['on', 'off'] as const}
            names={text.onOff}
            chosen={facts}
            onChoose={(option) => void update({ facts: option === 'on' })}
            hint={text.factsHint}
          />
        )}
        {hasRemix && (
          <Choice
            label={text.remix}
            options={['on', 'off'] as const}
            names={text.onOff}
            chosen={remix}
            onChoose={(option) => void update({ remix: option === 'on' })}
            hint={text.remixHint}
          />
        )}
        {hasContext && (
          <Choice
            label={text.context}
            options={['on', 'off'] as const}
            names={text.onOff}
            chosen={outOfContext}
            onChoose={(option) => void update({ context: option === 'on' })}
            hint={text.contextHint}
          />
        )}
        {hasCamera && (
          <Choice
            label={text.camera}
            options={['on', 'off'] as const}
            names={text.onOff}
            chosen={camera}
            onChoose={(option) => void update({ camera: option === 'on' })}
            hint={hasCameraCards ? text.cameraHint : text.cameraForFinal}
          />
        )}
        {isTrip && (
          <Choice
            label={text.final}
            options={[...WHO_FINALS, 'off'] as const}
            names={text.finals}
            chosen={final}
            onChoose={(option) => void update(option === 'off' ? { final: false } : { final: true, finalCard: option })}
            hint={final === 'passItOn' && !settings.camera ? text.finalNeedsCamera : text.finalHint[final]}
          />
        )}
        {hasStops && (
          <div className="setting">
            <span>
              {text.themes} <span className="muted">· {text.stops(stopsAvailable)}</span>
            </span>
            <ul className="toggle-list">
              {themes.map((theme) => (
                <li key={theme.id}>
                  <label>
                    <input type="checkbox" checked={settings.themes.includes(theme.id)} onChange={() => toggle(theme.id)} />
                    <span className="toggle-name">{text.themeNames[theme.id]}</span>
                    <span className="muted">{theme.stops[settings.level]}</span>
                  </label>
                </li>
              ))}
            </ul>
            {stopsAvailable < stops && <p className="problem">{text.fewStops(stopsAvailable, stops)}</p>}
          </div>
        )}
        {ownProgram && (
          <OwnPacks
            program={ownProgram}
            inRoom={room.game.ownPacks}
            chosenIds={settings.packIds}
            onChoose={(packIds) => update({ packIds })}
            onAdd={(packId, token) => run(() => onAddPack(packId, token))}
          />
        )}
        <Choice
          label={text.questionsLanguage}
          options={WHO_LANGS}
          names={LANG_NAME}
          chosen={settings.lang}
          onChoose={(option) => void update({ lang: option })}
          hint={text.questionsLanguageHint}
        />
        {error && <p className="error">{error}</p>}
      </section>
      {adultPanel}
    </>
  );
}
