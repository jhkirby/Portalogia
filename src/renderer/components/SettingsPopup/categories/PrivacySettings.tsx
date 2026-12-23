// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useState } from 'react';
import type { HistoryClearRange, PrivacyInfo } from '@shared/ipc-contract';
import {
  ActionButton,
  ConfirmWordField,
  Dropdown,
  Segmented,
  SettingRow,
  SettingSection,
  Switch,
} from '../../SettingsControls';
import { useAdBlock } from '../../../hooks/useAdBlock';
import { useSettingField } from '../useSettingField';
import { CityField } from './CityField';

/** How long each unit shows before the next. */
const ROTATE_SECONDS = [
  { value: 5, label: '5 Seconds' },
  { value: 10, label: '10 Seconds' },
  { value: 20, label: '20 Seconds' },
  { value: 30, label: '30 Seconds' },
  { value: 60, label: '1 Minute' },
] as const;

/** How far back Clear browsing data reaches, for history and recent searches. */
const CLEAR_RANGES = [
  { value: 'hour', label: 'Last Hour' },
  { value: 'day', label: 'Last Day' },
  { value: 'week', label: 'Last Week' },
  { value: 'all', label: 'All Time' },
] as const;
type ClearRangeId = (typeof CLEAR_RANGES)[number]['value'];

const RANGE_OF: Record<ClearRangeId, HistoryClearRange> = {
  hour: { unit: 'hours', amount: 1 },
  day: { unit: 'days', amount: 1 },
  week: { unit: 'weeks', amount: 1 },
  all: { unit: 'all' },
};

/** The permissions a site can be given, as the list names them. */
const PERMISSION_NAMES: Readonly<Record<string, string>> = {
  fullscreen: 'Full screen',
  'clipboard-sanitized-write': 'Copy to the clipboard',
};

/** Settings → Privacy (settings.md, "Privacy"): ad blocking, tracking, weather, clearing data, cookies, permissions. */
export function PrivacySettings() {
  const [info, setInfo] = useState<PrivacyInfo | null>(null);
  useEffect(() => {
    let cancelled = false;
    void window.portalogia.getPrivacyInfo().then((next) => {
      if (!cancelled) {
        setInfo(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <AdBlockSection onInfo={setInfo} />
      <TrackingSection />
      <WeatherSection />
      <ClearDataSection />
      <CookiesSection />
      <SettingSection title="Site Permissions">
        <SettingRow id="privacy.permissions" label="Allowed sites">
          {info === null || info.permissions.length === 0 ? (
            <span className="settings-list__empty">No site has been given a permission.</span>
          ) : (
            <ul className="settings-list__items settings-list__items--wide">
              {info.permissions.map((entry) => (
                <li key={`${entry.origin} ${entry.permission}`} className="settings-list__item">
                  <span className="settings-list__name">
                    {entry.origin.replace(/^https?:\/\//, '')}
                    <span className="settings-list__detail">
                      {PERMISSION_NAMES[entry.permission] ?? entry.permission}
                    </span>
                  </span>
                  <ActionButton
                    onClick={() =>
                      void window.portalogia.revokePermission(entry.origin, entry.permission).then((next) => {
                        if (next) {
                          setInfo(next);
                        }
                      })
                    }
                  >
                    Revoke
                  </ActionButton>
                </li>
              ))}
            </ul>
          )}
        </SettingRow>
      </SettingSection>
    </>
  );
}

/** Ad blocker: the switch and the filter lists. */
function AdBlockSection({ onInfo }: { onInfo: (info: PrivacyInfo) => void }) {
  const adBlock = useAdBlock();
  const listRefresh = useSettingField('privacy', 'adBlockListRefresh');
  const [refresh, setRefresh] = useState<'idle' | 'busy' | string>('idle');
  const refreshNow = async (): Promise<void> => {
    setRefresh('busy');
    const result = await window.portalogia.refreshAdBlockLists();
    if (result.ok) {
      onInfo(result.data);
      setRefresh('Refreshed.');
    } else {
      setRefresh(result.message);
    }
  };
  return (
    <SettingSection title="Ad Blocker">
      <SettingRow id="privacy.adBlock" label="Block ads">
        <Switch
          label="Block ads"
          checked={adBlock.enabled}
          onChange={(on) => window.portalogia.setAdBlockEnabled(on)}
        />
      </SettingRow>
      <SettingRow
        id="privacy.adBlockRefresh"
        label="Filter lists"
        description={refresh !== 'idle' && refresh !== 'busy' ? refresh : undefined}
      >
        <ActionButton disabled={refresh === 'busy'} onClick={() => void refreshNow()}>
          {refresh === 'busy' ? 'Refreshing' : 'Refresh Now'}
        </ActionButton>
      </SettingRow>
      <SettingRow
        id="privacy.adBlockListRefresh"
        label="Refresh the lists while the app runs"
        changed={listRefresh.changed}
        onReset={listRefresh.reset}
      >
        <Switch label="Refresh the lists while the app runs" checked={listRefresh.value} onChange={listRefresh.set} />
      </SettingRow>
    </SettingSection>
  );
}

/** Tracking: Do Not Track, Global Privacy Control, and tracking parameters. */
function TrackingSection() {
  const dnt = useSettingField('privacy', 'doNotTrack');
  const gpc = useSettingField('privacy', 'globalPrivacyControl');
  const strip = useSettingField('privacy', 'stripTracking');
  return (
    <SettingSection title="Tracking">
      <SettingRow id="privacy.doNotTrack" label="Send Do Not Track" changed={dnt.changed} onReset={dnt.reset}>
        <Switch label="Send Do Not Track" checked={dnt.value} onChange={dnt.set} />
      </SettingRow>
      <SettingRow
        id="privacy.globalPrivacyControl"
        label="Send Global Privacy Control"
        changed={gpc.changed}
        onReset={gpc.reset}
      >
        <Switch label="Send Global Privacy Control" checked={gpc.value} onChange={gpc.set} />
      </SettingRow>
      <SettingRow
        id="privacy.stripTracking"
        label="Remove tracking from addresses"
        changed={strip.changed}
        onReset={strip.reset}
      >
        <Switch label="Remove tracking from addresses" checked={strip.value} onChange={strip.set} />
      </SettingRow>
    </SettingSection>
  );
}

/** Weather (SEC-024): off until turned on; typed cities instead of the IP address; units and rotation. */
function WeatherSection() {
  const enabled = useSettingField('privacy', 'weatherEnabled');
  const cities = useSettingField('privacy', 'weatherCities');
  const unit = useSettingField('privacy', 'weatherUnit');
  const rotate = useSettingField('privacy', 'weatherRotateSeconds');
  const rotateOn = useSettingField('privacy', 'weatherRotate');
  return (
    <SettingSection title="Weather">
      <SettingRow id="privacy.weather" label="Show the weather" changed={enabled.changed} onReset={enabled.reset}>
        <Switch label="Show the weather" checked={enabled.value} onChange={enabled.set} />
      </SettingRow>
      {/* One city: the first of the saved list (an older profile may hold more; only the first was ever shown). */}
      <SettingRow id="privacy.weatherCities" label="City">
        <CityField city={cities.value[0] ?? null} onChange={(city) => cities.set(city ? [city] : [])} />
      </SettingRow>
      <SettingRow id="privacy.weatherUnit" label="Default unit" changed={unit.changed} onReset={unit.reset}>
        <Segmented
          label="Default unit"
          value={unit.value}
          options={[
            { value: 'F', label: '°F' },
            { value: 'C', label: '°C' },
          ]}
          onChange={unit.set}
        />
      </SettingRow>
      {/* One setting: the switch decides whether the units rotate at all (from the default unit), the list how often. */}
      <SettingRow
        id="privacy.weatherRotate"
        label="Rotate units"
        changed={rotateOn.changed || rotate.changed}
        onReset={() => {
          rotateOn.reset();
          rotate.reset();
        }}
      >
        {rotateOn.value && (
          <Dropdown<number> label="Rotate every" value={rotate.value} options={ROTATE_SECONDS} onChange={rotate.set} />
        )}
        <Switch label="Rotate Units" checked={rotateOn.value} onChange={rotateOn.set} />
      </SettingRow>
    </SettingSection>
  );
}

/** Clear browsing data: what to clear, how far back, and DELETE typed in to do it. */
function ClearDataSection() {
  const [history, setHistory] = useState(true);
  const [cookies, setCookies] = useState(false);
  const [cache, setCache] = useState(true);
  const [searches, setSearches] = useState(true);
  const [range, setRange] = useState<ClearRangeId>('hour');
  const [done, setDone] = useState<string | null>(null);
  const clear = async (): Promise<void> => {
    const result = await window.portalogia.clearBrowsingData({
      history,
      cookies,
      cache,
      searches,
      range: RANGE_OF[range],
    });
    setDone(result.ok ? 'Cleared.' : result.message);
  };
  const nothing = !history && !cookies && !cache && !searches;
  return (
    <SettingSection title="Clear Browsing Data">
      <SettingRow id="privacy.clearHistory" label="History">
        <Switch label="Clear history" checked={history} onChange={setHistory} />
      </SettingRow>
      <SettingRow id="privacy.clearSearches" label="Recent searches">
        <Switch label="Clear recent searches" checked={searches} onChange={setSearches} />
      </SettingRow>
      <SettingRow
        id="privacy.clearCookiesNow"
        label="Cookies and site data"
      >
        <Switch label="Clear cookies and site data" checked={cookies} onChange={setCookies} />
      </SettingRow>
      <SettingRow id="privacy.clearCache" label="Cache">
        <Switch label="Clear the cache" checked={cache} onChange={setCache} />
      </SettingRow>
      <SettingRow id="privacy.clearRange" label="From">
        <Dropdown<ClearRangeId> label="Clear from" value={range} options={CLEAR_RANGES} onChange={setRange} />
      </SettingRow>
      <SettingRow id="privacy.clearData" label="Clear browsing data" description={done ?? undefined}>
        {nothing ? (
          <span className="settings-list__empty">Choose something to clear.</span>
        ) : (
          <ConfirmWordField action="Clear browsing data" word="DELETE" onConfirm={() => void clear()} />
        )}
      </SettingRow>
    </SettingSection>
  );
}

/** Cookies: third-party blocking. */
function CookiesSection() {
  const thirdParty = useSettingField('privacy', 'blockThirdPartyCookies');
  return (
    <SettingSection title="Cookies">
      <SettingRow
        id="privacy.thirdPartyCookies"
        label="Block third-party cookies"
        changed={thirdParty.changed}
        onReset={thirdParty.reset}
      >
        <Switch label="Block third-party cookies" checked={thirdParty.value} onChange={thirdParty.set} />
      </SettingRow>
    </SettingSection>
  );
}
