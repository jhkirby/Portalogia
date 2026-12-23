// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useState, type CSSProperties } from 'react';

interface SliderNumberProps {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  /** Shown after the number ("×", " s"). */
  readonly unit?: string;
  readonly onChange: (value: number) => void;
  readonly label: string;
}

/**
 * How many characters the widest number in the range takes: the longer end, plus the step's decimals (0.25 → 0.25).
 * @returns At least 1.
 */
function widestChars(min: number, max: number, step: number): number {
  const decimals = (String(step).split('.')[1] ?? '').length;
  const longest = (end: number): number => String(Math.trunc(end)).length + (decimals > 0 ? decimals + 1 : 0);
  return Math.max(1, longest(min), longest(max));
}

/**
 * A slider with the number beside it, which can also be typed. A typed number is kept within the range. The box is
 * as wide as the range's widest number and no wider, with the number centred in it.
 */
export function SliderNumber({ value, min, max, step = 1, unit = '', onChange, label }: SliderNumberProps) {
  const [typed, setTyped] = useState(String(value));
  useEffect(() => setTyped(String(value)), [value]);
  const commit = (text: string): void => {
    const number = Number(text);
    if (Number.isFinite(number)) {
      onChange(Math.min(max, Math.max(min, Math.round(number / step) * step)));
    } else {
      setTyped(String(value));
    }
  };
  return (
    <div className="settings-slider">
      {/* Drawn as a note's width bar is (note-width.css): a hairline track filled in the accent up to the thumb. */}
      <input
        type="range"
        className="note-width__slider settings-slider__range"
        style={{ '--note-width-fill': `${max > min ? ((value - min) / (max - min)) * 100 : 0}%` } as CSSProperties}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <input
        className="settings-slider__number"
        style={{ '--number-chars': widestChars(min, max, step) } as CSSProperties}
        inputMode="decimal"
        value={typed}
        aria-label={`${label}, as a number`}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit(event.currentTarget.value);
          }
        }}
      />
      {unit && <span className="settings-slider__unit">{unit}</span>}
    </div>
  );
}
