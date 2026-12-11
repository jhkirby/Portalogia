// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import type { RGB } from '@shared/color';
import { clampChannel, hexToRgb, rgbToHex } from '../../lib/color';

interface ColorFieldsProps {
  /** The color shown. */
  readonly value: RGB;
  /**
   * Called with each new color: on every keystroke that makes one (`commit` false), and once more at a settle point,
   * the field left or Enter pressed (`commit` true).
   */
  readonly onChange: (next: RGB, commit: boolean) => void;
}

/** One channel's box: R, G or B. */
interface ChannelSpec {
  readonly channel: keyof RGB;
  readonly label: string;
  readonly name: string;
}

const CHANNELS: readonly ChannelSpec[] = [
  { channel: 'r', label: 'R', name: 'Red' },
  { channel: 'g', label: 'G', name: 'Green' },
  { channel: 'b', label: 'B', name: 'Blue' },
];

/**
 * A color typed in: a box each for red, green and blue (0-255), and one for its hex. Used under a `ColorWheel` (the
 * accent picker, the workspace editor), each showing the other's changes.
 *
 * Each box keeps its own draft while it has the caret, so a keystroke is never overwritten by the color that same
 * keystroke made; boxes without the caret follow `value`. A half-typed or empty box goes back to the color when left.
 */
export function ColorFields({ value, onChange }: ColorFieldsProps) {
  const refs: Record<keyof RGB | 'hex', RefObject<HTMLInputElement | null>> = {
    r: useRef<HTMLInputElement>(null),
    g: useRef<HTMLInputElement>(null),
    b: useRef<HTMLInputElement>(null),
    hex: useRef<HTMLInputElement>(null),
  };
  const draftsOf = (color: RGB): Record<keyof RGB | 'hex', string> => ({
    r: String(color.r),
    g: String(color.g),
    b: String(color.b),
    hex: rgbToHex(color).slice(1),
  });
  const [drafts, setDrafts] = useState(() => draftsOf(value));

  // Boxes without the caret follow the color; the one being typed in keeps what's typed.
  useEffect(() => {
    const next = draftsOf(value);
    setDrafts((current) => {
      const merged = { ...current };
      for (const key of ['r', 'g', 'b', 'hex'] as const) {
        if (document.activeElement !== refs[key].current) {
          merged[key] = next[key];
        }
      }
      return merged;
    });
    // `refs` holds the same refs every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const setDraft = (key: keyof RGB | 'hex', text: string): void => setDrafts((current) => ({ ...current, [key]: text }));

  const handleChannelChange =
    (channel: keyof RGB) =>
    (event: ChangeEvent<HTMLInputElement>): void => {
      // Digits only, three at most; a keystroke past 255 is refused.
      const digits = event.target.value.replace(/\D/g, '').slice(0, 3);
      if (digits !== '' && Number(digits) > 255) {
        return;
      }
      setDraft(channel, digits);
      if (digits !== '') {
        onChange({ ...value, [channel]: Number(digits) }, false);
      }
    };

  const commitChannel = (channel: keyof RGB): void => {
    const typed = Number(drafts[channel]);
    const channelValue = drafts[channel] === '' || !Number.isFinite(typed) ? value[channel] : clampChannel(typed);
    setDraft(channel, String(channelValue));
    onChange({ ...value, [channel]: channelValue }, true);
  };

  const handleHexChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const digits = event.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
    setDraft('hex', digits);
    if (digits.length === 3 || digits.length === 6) {
      const parsed = hexToRgb(digits);
      if (parsed) {
        onChange(parsed, false);
      }
    }
  };

  const commitHex = (): void => {
    const next = hexToRgb(drafts.hex) ?? value;
    setDraft('hex', rgbToHex(next).slice(1));
    onChange(next, true);
  };

  // Enter settles the box's color and nothing more: it stays in the popup rather than also reaching, say, the
  // workspace editor's Enter-to-save.
  const commitOnEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.blur();
    }
  };

  return (
    <div className="color-fields">
      {CHANNELS.map(({ channel, label, name }) => (
        <label key={channel} className="color-fields__field">
          <span className="color-fields__label">{label}</span>
          <input
            ref={refs[channel]}
            className="color-fields__input"
            type="text"
            inputMode="numeric"
            value={drafts[channel]}
            onChange={handleChannelChange(channel)}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => commitChannel(channel)}
            onKeyDown={commitOnEnter}
            aria-label={name}
          />
        </label>
      ))}
      <label className="color-fields__field color-fields__field--hex">
        <span className="color-fields__label">#</span>
        <input
          ref={refs.hex}
          className="color-fields__input"
          type="text"
          value={drafts.hex}
          onChange={handleHexChange}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={commitHex}
          onKeyDown={commitOnEnter}
          aria-label="Hex color"
        />
      </label>
    </div>
  );
}
