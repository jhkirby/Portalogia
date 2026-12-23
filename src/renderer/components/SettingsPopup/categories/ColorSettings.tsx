// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useState, type CSSProperties } from 'react';
import {
  BUILTIN_DARK,
  BUILTIN_LIGHT,
  BUILTIN_PRIMARY,
  clampLightness,
  MAX_DARK_BACKGROUND,
  MIN_LIGHT_BACKGROUND,
  type RGB,
} from '@shared/color';
import { BUILTIN_THEME_ID, type Theme } from '@shared/settings';
import { rgbEquals, rgbToHex } from '../../../lib/color';
import { ColorFields } from '../../ColorFields';
import { ColorWheel } from '../../ColorWheel';
import { RevertIcon } from '../../icons';
import {
  ActionButton,
  ConfirmWordField,
  Segmented,
  SettingRow,
  SettingSection,
  SliderNumber,
  Switch,
  TextField,
} from '../../SettingsControls';
import { useSettings } from '../../../hooks/useSettings';
import { applyThemeColors, readThemeColors } from '../../../lib/themeColors';
import { useSettingField } from '../useSettingField';

type Swatch = 'primary' | 'light' | 'dark';

const SWATCHES: readonly { id: Swatch; label: string; fallback: RGB }[] = [
  { id: 'primary', label: 'Primary', fallback: BUILTIN_PRIMARY },
  { id: 'light', label: 'Light Background', fallback: BUILTIN_LIGHT },
  { id: 'dark', label: 'Dark Background', fallback: BUILTIN_DARK },
];

/** The lightness each background may have, which its colour wheel's square shows and no more. The primary has none. */
const LIGHTNESS: Partial<Record<Swatch, { min: number; max: number }>> = {
  light: { min: MIN_LIGHT_BACKGROUND, max: 1 },
  dark: { min: 0, max: MAX_DARK_BACKGROUND },
};

/** A colour as CSS. */
function css({ r, g, b }: RGB): string {
  return `rgb(${r}, ${g}, ${b})`;
}

/** A colour kept within its swatch's limits: a light background at least 85% light, a dark one at most 20%. */
function withinLimits(swatch: Swatch, color: RGB): RGB {
  if (swatch === 'light') {
    return clampLightness(color, MIN_LIGHT_BACKGROUND, 1);
  }
  if (swatch === 'dark') {
    return clampLightness(color, 0, MAX_DARK_BACKGROUND);
  }
  return color;
}

/** A theme in small, as its tile shows it: a toolbar with a tab, in a background, with its primary. */
function ThemePreview({ theme, mode }: { theme: Theme; mode: 'light' | 'dark' }) {
  const background = mode === 'light' ? theme.light : theme.dark;
  const toward = mode === 'light' ? 'white 100%' : 'white 9.4%';
  return (
    <span
      className="theme-preview"
      style={
        {
          '--preview-bg': css(background),
          '--preview-tab': `color-mix(in srgb, ${css(background)}, ${toward})`,
          '--preview-primary': css(theme.primary),
          '--preview-text': mode === 'light' ? '#1a1a1a' : '#e8eaed',
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="theme-preview__tabs">
        <span className="theme-preview__tab" />
        <span className="theme-preview__tab theme-preview__tab--off" />
      </span>
      <span className="theme-preview__toolbar">
        <span className="theme-preview__address" />
      </span>
      <span className="theme-preview__strip" />
    </span>
  );
}

/** Settings → Color (settings.md, "Color"): the themes, light or dark, and the moving backgrounds. */
export function ColorSettings() {
  const { settings, update } = useSettings();
  const { themes, activeThemeId } = settings.color;
  const mode = useSettingField('color', 'mode');
  const backgrounds = useSettingField('color', 'backgroundsEnabled');
  const speed = useSettingField('color', 'backgroundSpeed');
  const shownMode: 'light' | 'dark' = document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';

  // The theme shown and edited is the one in use: picking a tile (or making a new theme) puts it in use at once.
  const editing = themes.find((theme) => theme.id === activeThemeId) ?? themes[0];
  const use = (id: string): void => void update('color', { activeThemeId: id });
  // A colour being dragged, before it's saved (at the drag's end): shown at once in the sample and, if it's the theme
  // in use, the whole app.
  const [draft, setDraft] = useState<Theme | null>(null);
  const [open, setOpen] = useState<Swatch | null>(null);
  const shown = draft && draft.id === editing?.id ? draft : editing;
  useEffect(() => setDraft(null), [activeThemeId]);

  useEffect(() => {
    if (shown && shown.id === activeThemeId) {
      applyThemeColors(shown.primary, { ...readThemeColors(), light: shown.light, dark: shown.dark });
    }
  }, [shown, activeThemeId]);

  if (!editing || !shown) {
    return null;
  }

  const saveThemes = (next: Theme[], patch: { activeThemeId?: string } = {}): void => {
    void update('color', { themes: next, ...patch });
  };
  const saveTheme = (theme: Theme): void => {
    saveThemes(themes.map((each) => (each.id === theme.id ? theme : each)));
  };
  const setColor = (swatch: Swatch, color: RGB, commit: boolean): void => {
    const next = { ...shown, [swatch]: withinLimits(swatch, color) };
    setDraft(next);
    if (commit) {
      saveTheme(next);
    }
  };
  const newTheme = (): void => {
    const id = `theme-${Date.now().toString(36)}`;
    const base = themes.find((theme) => theme.id === BUILTIN_THEME_ID) ?? editing;
    let number = themes.length;
    while (themes.some((theme) => theme.name === `Theme ${number}`)) {
      number += 1;
    }
    saveThemes([...themes, { ...base, id, name: `Theme ${number}` }], { activeThemeId: id });
  };
  // Deleting the theme in use falls back to the built-in one.
  const remove = (): void => {
    saveThemes(
      themes.filter((theme) => theme.id !== editing.id),
      { activeThemeId: BUILTIN_THEME_ID },
    );
  };
  const isBuiltin = editing.id === BUILTIN_THEME_ID;
  const atDefaults =
    rgbEquals(editing.primary, BUILTIN_PRIMARY) &&
    rgbEquals(editing.light, BUILTIN_LIGHT) &&
    rgbEquals(editing.dark, BUILTIN_DARK);

  return (
    <>
      <SettingSection title="Themes">
        <div className="theme-tiles" role="listbox" aria-label="Themes" data-setting="color.themes">
          {themes.map((theme) => (
            <button
              key={theme.id}
              type="button"
              role="option"
              aria-selected={theme.id === editing.id}
              className={`theme-tile hover-glow${theme.id === editing.id ? ' theme-tile--editing' : ''}`}
              onClick={() => use(theme.id)}
            >
              <ThemePreview theme={theme.id === shown.id ? shown : theme} mode={shownMode} />
              <span className="theme-tile__name">
                {theme.name}
                {theme.id === activeThemeId && <span className="theme-tile__in-use">In Use</span>}
              </span>
            </button>
          ))}
          {themes.length < 40 && (
            <button type="button" className="theme-tile theme-tile--new hover-glow" onClick={newTheme}>
              <span className="theme-tile__plus" aria-hidden="true">
                +
              </span>
              <span className="theme-tile__name">New Theme</span>
            </button>
          )}
        </div>
      </SettingSection>

      <SettingSection title={editing.name}>
        {!isBuiltin && (
          <SettingRow id="color.themeName" label="Name">
            <TextField
              label="Theme name"
              value={editing.name}
              onCommit={(name) => {
                const trimmed = name.trim();
                if (trimmed === '' || trimmed.length > 40) {
                  return 'A name of 1 to 40 characters';
                }
                saveTheme({ ...editing, name: trimmed });
                return null;
              }}
            />
          </SettingRow>
        )}
        {SWATCHES.map((swatch) => {
          const value = shown[swatch.id];
          const changed = !rgbEquals(value, swatch.fallback);
          return (
            <div key={swatch.id} className="theme-swatch" data-setting={`color.${swatch.id}`}>
              <SettingRow
                label={swatch.label}
                changed={changed}
                onReset={() => setColor(swatch.id, swatch.fallback, true)}
              >
                <button
                  type="button"
                  className="theme-swatch__chip hover-glow"
                  aria-label={`${swatch.label}: ${rgbToHex(value)}`}
                  aria-expanded={open === swatch.id}
                  onClick={() => {
                    const opening = open !== swatch.id;
                    setOpen(opening ? swatch.id : null);
                    // Editing a background shows the app in it: light or dark switches to match, as the toolbar's
                    // button would.
                    if (opening && (swatch.id === 'light' || swatch.id === 'dark') && mode.value !== swatch.id) {
                      mode.set(swatch.id);
                    }
                  }}
                >
                  <span className="theme-swatch__color" style={{ background: css(value) }} />
                  <span className="theme-swatch__hex">{rgbToHex(value).toUpperCase()}</span>
                </button>
              </SettingRow>
              {open === swatch.id && (
                <div className="theme-swatch__editor">
                  <ColorWheel
                    value={value}
                    onChange={(next, commit) => setColor(swatch.id, next, commit)}
                    {...(LIGHTNESS[swatch.id] ? { lightness: LIGHTNESS[swatch.id] } : {})}
                  />
                  <ColorFields value={value} onChange={(next, commit) => setColor(swatch.id, next, commit)} />
                </div>
              )}
            </div>
          );
        })}
        <SettingRow id="color.resetTheme" label={isBuiltin ? 'Reset to the defaults' : 'Reset to the built-in colors'}>
          <ActionButton
            disabled={atDefaults}
            onClick={() =>
              saveTheme({ ...editing, primary: BUILTIN_PRIMARY, light: BUILTIN_LIGHT, dark: BUILTIN_DARK })
            }
          >
            <RevertIcon /> Reset
          </ActionButton>
        </SettingRow>
        {!isBuiltin && (
          <SettingRow id="color.deleteTheme" label="Delete this theme">
            <ConfirmWordField action={`Delete ${editing.name}`} word="DELETE" onConfirm={remove} />
          </SettingRow>
        )}
      </SettingSection>

      <SettingSection title="Light and Dark">
        <SettingRow id="color.mode" label="Light or dark" changed={mode.changed} onReset={mode.reset}>
          <Segmented<'light' | 'dark'>
            label="Light or dark"
            value={mode.value}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            onChange={mode.set}
          />
        </SettingRow>
      </SettingSection>

      <SettingSection title="Moving Backgrounds">
        <SettingRow
          id="color.backgrounds"
          label="Moving backgrounds"
          changed={backgrounds.changed}
          onReset={backgrounds.reset}
        >
          <Switch label="Moving backgrounds" checked={backgrounds.value} onChange={backgrounds.set} />
        </SettingRow>
        <SettingRow id="color.backgroundSpeed" label="Speed" changed={speed.changed} onReset={speed.reset}>
          <SliderNumber
            label="Background speed"
            value={speed.value}
            min={0.25}
            max={2}
            step={0.25}
            unit="×"
            onChange={speed.set}
          />
        </SettingRow>
      </SettingSection>
    </>
  );
}
