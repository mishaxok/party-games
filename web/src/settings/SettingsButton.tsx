import { useEffect, useRef, useState } from 'react';
import {
  changeSettings,
  DEFAULT_SETTINGS,
  FONTS,
  getSettings,
  resolveScheme,
  SCHEMES,
  TEXT_SIZES,
  THEMES,
  type PlayerSettings,
} from './settings';
import { useLang, useT } from '../i18n';
import { LANG_NAME, LANGS } from '../i18n/languages';

/** The gear in the corner of every page, and the settings it opens. */
export function SettingsButton({ besideHelp }: { besideHelp: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={besideHelp ? 'corner-btn second' : 'corner-btn on-page'}
        aria-label={t.site.title}
        onClick={() => setOpen(true)}
      >
        ⚙️
      </button>
      {open && <SettingsSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function SettingsSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const [settings, setSettings] = useState(getSettings);
  const dialog = useRef<HTMLDivElement>(null);
  const isDefault = (Object.keys(DEFAULT_SETTINGS) as (keyof PlayerSettings)[]).every(
    (key) => settings[key] === DEFAULT_SETTINGS[key],
  );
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
          <h2 id="site-settings-title">{t.site.title}</h2>
          <button type="button" className="icon-btn" aria-label={t.close} onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="muted small">{t.site.about}</p>

        <div className="setting">
          <span>{t.site.language}</span>
          <div className="segmented" role="radiogroup" aria-label={t.site.language}>
            {LANGS.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                lang={option}
                aria-checked={lang === option}
                className={lang === option ? 'selected' : ''}
                onClick={() => change({ ...settings, lang: option })}
              >
                {LANG_NAME[option]}
              </button>
            ))}
          </div>
        </div>

        <div className="setting">
          <span>{t.site.colours}</span>
          <div className="theme-list" role="radiogroup" aria-label={t.site.colours}>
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
                {t.site.themes[theme]}
              </button>
            ))}
          </div>
        </div>

        <div className="setting">
          <span>{t.site.background}</span>
          <div className="segmented" role="radiogroup" aria-label={t.site.background}>
            {SCHEMES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={settings.scheme === option}
                className={settings.scheme === option ? 'selected' : ''}
                onClick={() => change({ ...settings, scheme: option })}
              >
                {t.site.schemes[option]}
              </button>
            ))}
          </div>
          {settings.scheme === 'auto' && <p className="muted hint-left">{t.site.autoHint}</p>}
        </div>

        <div className="setting">
          <span>{t.site.textSize}</span>
          <div className="segmented" role="radiogroup" aria-label={t.site.textSize}>
            {TEXT_SIZES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={settings.size === option}
                className={settings.size === option ? 'selected' : ''}
                onClick={() => change({ ...settings, size: option })}
              >
                {t.site.sizes[option]}
              </button>
            ))}
          </div>
        </div>

        <div className="setting">
          <span>{t.site.font}</span>
          <div className="theme-list" role="radiogroup" aria-label={t.site.font}>
            {FONTS.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={settings.font === option}
                className={settings.font === option ? 'selected' : ''}
                onClick={() => change({ ...settings, font: option })}
              >
                {t.site.fonts[option]}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="primary" onClick={onClose}>
          {t.site.done}
        </button>
        <button type="button" disabled={isDefault} onClick={() => change(DEFAULT_SETTINGS)}>
          {t.site.reset}
        </button>
      </div>
    </div>
  );
}
