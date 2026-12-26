import { useEffect, useRef, useState } from 'react';
import {
  changeSettings,
  DEFAULT_SETTINGS,
  getSettings,
  resolveScheme,
  SCHEMES,
  THEMES,
  type PlayerSettings,
  type Scheme,
  type Theme,
} from './settings';

const THEME_NAME: Record<Theme, string> = {
  violet: 'Фиолетовая',
  newyear: 'Новогодняя',
  ocean: 'Океан',
  sunset: 'Закат',
  neon: 'Неон',
};

const SCHEME_NAME: Record<Scheme, string> = { auto: 'Авто', light: 'Светлый', dark: 'Тёмный' };

/** The gear in the corner of every page, and the settings it opens. */
export function SettingsButton({ besideHelp }: { besideHelp: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={besideHelp ? 'corner-btn second' : 'corner-btn on-page'}
        aria-label="Настройки сайта"
        onClick={() => setOpen(true)}
      >
        ⚙️
      </button>
      {open && <SettingsSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function SettingsSheet({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState(getSettings);
  const dialog = useRef<HTMLDivElement>(null);
  const isDefault = settings.theme === DEFAULT_SETTINGS.theme && settings.scheme === DEFAULT_SETTINGS.scheme;
  const scheme = resolveScheme(settings.scheme, window.matchMedia('(prefers-color-scheme: dark)').matches);

  // Focus the dialog so Esc works right away.
  useEffect(() => dialog.current?.focus(), []);

  function change(next: PlayerSettings) {
    changeSettings(next);
    setSettings(next);
  }

  return (
    <div
      ref={dialog}
      className="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-settings-title"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="sheet-body">
        <div className="how-to-play-top">
          <h2 id="site-settings-title">Настройки сайта</h2>
          <button type="button" className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="muted small">Только для тебя, на этом телефоне. Настройки игры выбирает хост в комнате.</p>

        <div className="setting">
          <span>Цвета</span>
          <div className="theme-list" role="radiogroup" aria-label="Цвета">
            {THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                role="radio"
                aria-checked={settings.theme === theme}
                className={settings.theme === theme ? 'selected' : ''}
                onClick={() => change({ ...settings, theme })}
              >
                <span className="swatch" data-theme={theme} data-scheme={scheme} aria-hidden="true" />
                {THEME_NAME[theme]}
              </button>
            ))}
          </div>
        </div>

        <div className="setting">
          <span>Фон</span>
          <div className="segmented" role="radiogroup" aria-label="Фон">
            {SCHEMES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={settings.scheme === option}
                className={settings.scheme === option ? 'selected' : ''}
                onClick={() => change({ ...settings, scheme: option })}
              >
                {SCHEME_NAME[option]}
              </button>
            ))}
          </div>
          {settings.scheme === 'auto' && <p className="muted hint-left">Светлый или тёмный — как на телефоне.</p>}
        </div>

        <button type="button" className="primary" onClick={onClose}>
          Готово
        </button>
        <button type="button" disabled={isDefault} onClick={() => change(DEFAULT_SETTINGS)}>
          Сбросить настройки
        </button>
      </div>
    </div>
  );
}
