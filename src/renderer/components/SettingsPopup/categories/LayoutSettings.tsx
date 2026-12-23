// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useState, type DragEvent, type KeyboardEvent } from 'react';
import {
  MAX_TAB_LIMIT,
  STATUS_ITEMS,
  TOOLBAR_BUTTONS,
  type StatusItemId,
  type ToolbarButtonId,
} from '@shared/settings';
import { ActionButton, Segmented, SettingRow, SettingSection, SliderNumber, Switch } from '../../SettingsControls';
import { useSettingField } from '../useSettingField';

/** Each toolbar button as the list names it. The settings wheel isn't here: it can't be hidden. */
const TOOLBAR_NAMES: Readonly<Record<ToolbarButtonId, string>> = {
  google: 'Search With Google',
  split: 'Split Screen',
  duplicate: 'Duplicate Tab',
  move: 'Move Tab to Workspace',
  searchTabs: 'Search Tabs',
  find: 'Find',
  zoom: 'Zoom',
};

/** Each status item as its switch names it. */
const STATUS_NAMES: Readonly<Record<StatusItemId, string>> = {
  clock: 'Clock',
  weather: 'Weather',
  sound: 'Sound',
  wifi: 'Wi-Fi',
  bluetooth: 'Bluetooth',
  battery: 'Battery',
  pageStats: 'Page Stats',
};

/**
 * The toolbar's buttons in their stored order, with any the stored list leaves out (a button added since) at the end,
 * as the toolbar itself shows them.
 * @param order The stored order.
 */
function fullOrder(order: readonly ToolbarButtonId[]): ToolbarButtonId[] {
  return [...order, ...TOOLBAR_BUTTONS.filter((id) => !order.includes(id))];
}

/**
 * `order` with `id` moved to `to`.
 * @param order The order now.
 * @param id The button to move.
 * @param to Its new index.
 */
function moveTo(order: readonly ToolbarButtonId[], id: ToolbarButtonId, to: number): ToolbarButtonId[] {
  const rest = order.filter((other) => other !== id);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
  return rest;
}

/** Settings → Layout (settings.md, "Layout"): the sidebars, tabs, toolbar and status bar. */
export function LayoutSettings() {
  return (
    <>
      <SidebarsSection />
      <TabsSection />
      <ToolbarSection />
      <StatusSection />
    </>
  );
}

/** Which side each sidebar takes. */
function SidebarsSection() {
  const swapped = useSettingField('layout', 'sidebarsSwapped');
  return (
    <SettingSection title="Sidebars">
      <SettingRow id="layout.sidebars" label="Swap sidebars" changed={swapped.changed} onReset={swapped.reset}>
        <ActionButton onClick={() => swapped.set(!swapped.value)}>Swap Sidebars</ActionButton>
      </SettingRow>
    </SettingSection>
  );
}

/** How many tabs a workspace holds, and where a new one goes. */
function TabsSection() {
  const maxTabs = useSettingField('layout', 'maxTabsPerWorkspace');
  const position = useSettingField('layout', 'newTabPosition');
  return (
    <SettingSection title="Tabs">
      <SettingRow id="layout.maxTabs" label="Tabs per workspace" changed={maxTabs.changed} onReset={maxTabs.reset}>
        <SliderNumber
          label="Tabs per workspace"
          value={maxTabs.value}
          min={1}
          max={MAX_TAB_LIMIT}
          onChange={maxTabs.set}
        />
      </SettingRow>
      <SettingRow id="layout.newTabPosition" label="New tabs open" changed={position.changed} onReset={position.reset}>
        <Segmented
          label="New tabs open"
          value={position.value}
          options={[
            { value: 'next', label: 'Next to This Tab' },
            { value: 'end', label: 'At the End' },
          ]}
          onChange={position.set}
        />
      </SettingRow>
    </SettingSection>
  );
}

/**
 * The toolbar's buttons: a switch each to show or hide it, in the toolbar's order. A row drags by its handle to a new
 * place, or moves with Alt+Up and Alt+Down while its handle has focus.
 */
function ToolbarSection() {
  const hidden = useSettingField('layout', 'toolbarHidden');
  const order = useSettingField('layout', 'toolbarOrder');
  const shown = fullOrder(order.value);
  const [dragging, setDragging] = useState<ToolbarButtonId | null>(null);

  const setShown = (id: ToolbarButtonId, on: boolean): void => {
    hidden.set(on ? hidden.value.filter((other) => other !== id) : [...hidden.value, id]);
  };
  const dropOn = (event: DragEvent<HTMLLIElement>, index: number): void => {
    event.preventDefault();
    if (dragging !== null) {
      order.set(moveTo(shown, dragging, index));
    }
    setDragging(null);
  };
  const nudge = (event: KeyboardEvent<HTMLButtonElement>, id: ToolbarButtonId, index: number): void => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) {
      return;
    }
    event.preventDefault();
    order.set(moveTo(shown, id, index + (event.key === 'ArrowUp' ? -1 : 1)));
  };

  return (
    <SettingSection title="Toolbar">
      <SettingRow
        id="layout.toolbar"
        label="Toolbar buttons"
        changed={hidden.changed || order.changed}
        onReset={() => {
          hidden.reset();
          order.reset();
        }}
      >
        <ol className="settings-order" aria-label="Toolbar buttons">
          {shown.map((id, index) => (
            <li
              key={id}
              className={`settings-order__item${dragging === id ? ' settings-order__item--dragging' : ''}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => dropOn(event, index)}
            >
              <button
                type="button"
                className="settings-order__handle"
                draggable
                aria-label={`Move ${TOOLBAR_NAMES[id]}`}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  setDragging(id);
                }}
                onDragEnd={() => setDragging(null)}
                onKeyDown={(event) => nudge(event, id, index)}
              >
                <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true">
                  {[2, 7, 12].map((y) => (
                    <g key={y}>
                      <circle cx="2.5" cy={y} r="1.3" />
                      <circle cx="7.5" cy={y} r="1.3" />
                    </g>
                  ))}
                </svg>
              </button>
              <span className="settings-order__name">{TOOLBAR_NAMES[id]}</span>
              <Switch
                label={`Show ${TOOLBAR_NAMES[id]}`}
                checked={!hidden.value.includes(id)}
                onChange={(on) => setShown(id, on)}
              />
            </li>
          ))}
        </ol>
      </SettingRow>
    </SettingSection>
  );
}

/** The status items in the title bar and below a page, and how the clock reads. */
function StatusSection() {
  const hidden = useSettingField('layout', 'statusHidden');
  const hour24 = useSettingField('layout', 'clock24h');
  const seconds = useSettingField('layout', 'clockSeconds');
  return (
    <SettingSection title="Status Bar">
      {STATUS_ITEMS.map((id) => (
        <SettingRow
          key={id}
          id={`layout.status.${id}`}
          label={`Show ${id === 'wifi' ? 'Wi-Fi' : STATUS_NAMES[id].toLowerCase()}`}
        >
          <Switch
            label={`Show ${STATUS_NAMES[id]}`}
            checked={!hidden.value.includes(id)}
            onChange={(on) => hidden.set(on ? hidden.value.filter((other) => other !== id) : [...hidden.value, id])}
          />
        </SettingRow>
      ))}
      <SettingRow id="layout.clock24h" label="Clock" changed={hour24.changed} onReset={hour24.reset}>
        <Segmented
          label="Clock"
          value={hour24.value ? '24' : '12'}
          options={[
            { value: '24', label: '24-Hour' },
            { value: '12', label: '12-Hour' },
          ]}
          onChange={(value) => hour24.set(value === '24')}
        />
      </SettingRow>
      <SettingRow id="layout.clockSeconds" label="Show seconds" changed={seconds.changed} onReset={seconds.reset}>
        <Switch label="Show seconds" checked={seconds.value} onChange={seconds.set} />
      </SettingRow>
    </SettingSection>
  );
}
