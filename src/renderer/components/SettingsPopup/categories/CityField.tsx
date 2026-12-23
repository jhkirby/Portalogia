// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { CityMatch } from '@shared/ipc-contract';
import type { WeatherCity } from '@shared/settings';

/** How long typing must pause before the place search is asked, so each keystroke isn't a request. */
const SEARCH_DELAY_MS = 350;

/** Vertical gap, in CSS pixels, between the box's bottom edge and the list below it (as `UnitSelect`'s). */
const LIST_GAP_PX = 4;

/** How long after the list closes a row is still taken: the click that picks it also blurs the box. */
const SELECT_GRACE_MS = 400;

const CLOSED = { open: false, rect: null, suggestions: [], selectedIndex: 0 } as const;

interface CityFieldProps {
  /** The city chosen, or `null` for none (the location then comes from the IP address). */
  readonly city: WeatherCity | null;
  readonly onChange: (city: WeatherCity | null) => void;
}

/**
 * Privacy → Weather's one city: a box that searches as it's typed in, with the matches in a list below it to pick
 * one from. The list is drawn by the suggestions overlay's "menu" variant, as every Settings dropdown's is
 * (`UnitSelect`), so it looks the same and isn't hidden behind the tab's native view.
 *
 * Up/Down move through the matches, Enter or a click picks one, Escape closes the list and puts the chosen city's
 * name back. Emptying the box and leaving it (or Enter) removes the city.
 */
export function CityField({ city, onChange }: CityFieldProps) {
  const [text, setText] = useState(city?.name ?? '');
  const [editing, setEditing] = useState(false);
  const [matches, setMatches] = useState<readonly CityMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Only the newest search's answer is used: an older one arriving late would show matches for text since changed.
  const searchRef = useRef(0);
  const isOpen = editing && matches.length > 0;
  // The matches last shown: a click in the list blurs the box, which clears `matches`, before the pick arrives.
  const shownRef = useRef<readonly CityMatch[]>([]);
  if (matches.length > 0) {
    shownRef.current = matches;
  }

  // The box shows the chosen city while it isn't being typed in.
  useEffect(() => {
    if (!editing) {
      setText(city?.name ?? '');
    }
  }, [city, editing]);

  // Searches once typing pauses.
  useEffect(() => {
    if (!editing) {
      return;
    }
    const query = text.trim();
    const search = ++searchRef.current;
    if (query.length < 2 || query === city?.name) {
      setMatches([]);
      setMessage(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void window.portalogia.findCity(query).then((result) => {
        if (search !== searchRef.current) {
          return;
        }
        if (!result.ok) {
          setMatches([]);
          setMessage(result.message);
          return;
        }
        setMatches(result.data);
        setActiveIndex(0);
        setMessage(result.data.length === 0 ? 'No place by that name.' : null);
      });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text, editing, city]);

  useEffect(() => {
    const rect = inputRef.current?.getBoundingClientRect();
    if (!isOpen || !rect) {
      window.portalogia.syncAddressSuggestions({ ...CLOSED });
      return;
    }
    window.portalogia.syncAddressSuggestions({
      variant: 'menu',
      open: true,
      rect: { top: rect.bottom + LIST_GAP_PX, left: rect.left, width: rect.width },
      suggestions: matches.map((match, at) => ({ id: String(at), title: match.name, url: '' })),
      selectedIndex: activeIndex,
    });
  }, [isOpen, matches, activeIndex]);

  useEffect(
    () => () => {
      window.portalogia.syncAddressSuggestions({ ...CLOSED });
    },
    [],
  );

  const finish = (): void => {
    searchRef.current += 1;
    setEditing(false);
    setMatches([]);
  };
  const pick = (index: number): void => {
    const match = shownRef.current[index];
    if (match) {
      onChange({ name: match.name, latitude: match.latitude, longitude: match.longitude });
      setMessage(null);
    }
    finish();
    inputRef.current?.blur();
  };
  /** Leaving the box: an emptied box removes the city; anything else puts the chosen one's name back. */
  const leave = (): void => {
    if (text.trim() === '' && city !== null) {
      onChange(null);
    }
    setMessage(null);
    finish();
  };

  // A row clicked in the overlay comes back by index; the click has blurred the box by then.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const isOpenRef = useRef(isOpen);
  const closedAtRef = useRef(0);
  if (isOpenRef.current && !isOpen) {
    closedAtRef.current = Date.now();
  }
  isOpenRef.current = isOpen;
  useEffect(
    () =>
      window.portalogia.onAddressSuggestionSelected((index) => {
        if (isOpenRef.current || Date.now() - closedAtRef.current < SELECT_GRACE_MS) {
          pickRef.current(index);
        }
      }),
    [],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setText(city?.name ?? '');
      setMessage(null);
      finish();
      inputRef.current?.blur();
    } else if (event.key === 'ArrowDown' && isOpen) {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, matches.length - 1));
    } else if (event.key === 'ArrowUp' && isOpen) {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (isOpen) {
        pick(activeIndex);
      } else {
        leave();
        inputRef.current?.blur();
      }
    }
  };

  return (
    <div className="settings-text">
      <input
        ref={inputRef}
        className="settings-text__input"
        value={text}
        placeholder="Type a city"
        aria-label="City"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        spellCheck={false}
        onChange={(event) => {
          setEditing(true);
          setText(event.target.value);
        }}
        onFocus={() => setEditing(true)}
        onBlur={leave}
        onKeyDown={handleKeyDown}
      />
      {message && <span className="settings-text__error">{message}</span>}
    </div>
  );
}
