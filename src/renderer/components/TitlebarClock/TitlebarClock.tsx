// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { Fragment, useEffect, useState } from 'react';
import { BatteryIcon, BluetoothIcon, SpeakerIcon, WifiIcon } from '../icons';
import { FadeSwap } from '../FadeSwap';
import { batteryLevel, formatBatteryTimeLeft, useBattery } from '../../hooks/useBattery';
import {
  displayDeviceName,
  formatTemperature,
  speakerWaves,
  useSystemStatus,
  weatherTurn,
  wifiBars,
} from '../../hooks/useSystemStatus';

/** How long each Bluetooth device's name shows before the next takes its turn. */
const TURN_MS = 10_000;

import { formatClockDate, formatClockTime, formatClockTimeZone, msUntilNextSecond } from '../../lib/clockFormat';
import { useSettings } from '../../hooks/useSettings';
import type { StatusItemId } from '@shared/settings';


/**
 * The date and time in the window's top-right corner, where the window
 * controls are: the date ("Monday, October 19th") over the 24-hour time with seconds, in
 * the computer's own time zone, with the outside temperature before the time. To its left, in sections split by thin
 * rules: the sound (the playback device and its volume), then Bluetooth (with a connected device's name) and the
 * Wi-Fi network, then the battery, since Portalogia may cover the whole screen, taskbar included. The device names
 * take turns every 10 seconds; the temperature's units, as Privacy → Weather says (`weatherTurn`). Shown while the pointer is away from the tab
 * row; hovering the row swaps it for the window controls and the new-tab
 * button (see titlebar-clock.css and app.css's `.titlebar`).
 */
export function TitlebarClock() {
  const [now, setNow] = useState(() => new Date());
  const { audio, wifi, bluetooth, weather } = useSystemStatus();
  const battery = useBattery();
  const batteryTimeLeft = battery ? formatBatteryTimeLeft(battery.secondsLeft) : null;
  // Counts the turns: the next connected device's name every TURN_MS, the next unit of the temperature every
  // TURNS_PER_UNIT of them.
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTurn((current) => current + 1), TURN_MS);
    return () => window.clearInterval(timer);
  }, []);
  const deviceName = bluetooth.names[turn % Math.max(1, bluetooth.names.length)] ?? null;
  const { privacy, layout } = useSettings().settings;
  // Settings → Layout → Status bar: each item can be hidden.
  const showing = (item: StatusItemId): boolean => !layout.statusHidden.includes(item);
  const shown = weatherTurn(
    weather.readings,
    privacy.weatherUnit,
    privacy.weatherRotate ? privacy.weatherRotateSeconds : 0,
    Math.floor(now.getTime() / 1000),
  );

  // Wakes at the start of each second, when the shown time changes, rather than polling. A computer back from sleep
  // fires the waiting timer late, and the window regaining focus catches up at once.
  useEffect(() => {
    let timer = 0;
    const tick = (): void => {
      const current = new Date();
      setNow(current);
      window.clearTimeout(timer);
      timer = window.setTimeout(tick, msUntilNextSecond(current));
    };
    tick();
    window.addEventListener('focus', tick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);

  // The speaker (its waves the volume, struck through when muted), the device's name, and the volume unless muted.
  const sound = showing('sound') && audio.state === 'on' && (
    <span
      className="titlebar-clock__audio"
      role="img"
      aria-label={`${audio.device ?? 'Sound'}: ${audio.muted ? 'muted' : `volume ${audio.volume}%`}`}
    >
      <SpeakerIcon waves={speakerWaves(audio.volume)} muted={audio.muted} size={18} />
      {audio.device && (
        <span className="titlebar-clock__audio-device" aria-hidden="true">
          {displayDeviceName(audio.device)}
        </span>
      )}
      {!audio.muted && <span aria-hidden="true">{audio.volume}%</span>}
    </span>
  );

  const showBluetooth = showing('bluetooth') && bluetooth.state !== 'unavailable';
  const showWifi = showing('wifi') && wifi.state !== 'unavailable';
  const connectivity = (showBluetooth || showWifi) && (
    <>
      {showBluetooth && (
        <span
          className="titlebar-clock__bluetooth"
          role="img"
          aria-label={
            bluetooth.state === 'off'
              ? 'Bluetooth off'
              : bluetooth.devices > 0
                ? `Bluetooth on, ${bluetooth.devices} ${bluetooth.devices === 1 ? 'device' : 'devices'} connected${
                    bluetooth.names.length > 0 ? `: ${bluetooth.names.join(', ')}` : ''
                  }`
                : 'Bluetooth on, no devices connected'
          }
        >
          <BluetoothIcon off={bluetooth.state === 'off'} size={18} />
          {/* A connected device's name beside the icon; with several, each takes its turn. A device with no name is
              only counted. */}
          {deviceName !== null ? (
            <span aria-hidden="true">
              <FadeSwap className="titlebar-clock__device" text={deviceName} />
            </span>
          ) : (
            bluetooth.devices > 0 && <span aria-hidden="true">({bluetooth.devices})</span>
          )}
        </span>
      )}
      {showWifi && (
        <span
          className="titlebar-clock__wifi"
          role="img"
          aria-label={
            wifi.state === 'connected'
              ? `Wi-Fi connected${wifi.ssid ? ` to ${wifi.ssid}` : ''}, ${wifi.signal}% signal`
              : 'Wi-Fi disconnected'
          }
        >
          <WifiIcon bars={wifiBars(wifi.signal)} disconnected={wifi.state === 'disconnected'} size={18} />
          {wifi.ssid && (
            <span className="titlebar-clock__network" aria-hidden="true">
              {wifi.ssid}
            </span>
          )}
        </span>
      )}
    </>
  );

  const charge = showing('battery') && battery && (
    <span
      className="titlebar-clock__battery"
      data-level={batteryLevel(battery)}
      role="img"
      aria-label={`Battery ${battery.percent}%${battery.charging ? ', charging' : ''}${
        batteryTimeLeft ? `, about ${batteryTimeLeft} ${battery.charging ? 'to full' : 'left'}` : ''
      }`}
    >
      <BatteryIcon percent={battery.percent} charging={battery.charging} />
      <span aria-hidden="true">{battery.percent}%</span>
      {batteryTimeLeft && (
        <span className="titlebar-clock__battery-time" aria-hidden="true">
          {batteryTimeLeft}
        </span>
      )}
    </span>
  );

  // The date over the time, with the outside temperature before the time, the same size, in its unit of the turn.
  const showClock = showing('clock');
  const showWeather = showing('weather') && shown.reading !== null;
  const timeAndWeather = (showClock || showWeather) && (
    <div className="titlebar-clock__clock">
      {showClock && <span className="titlebar-clock__date">{formatClockDate(now)}</span>}
      <span className="titlebar-clock__time-row">
        {showWeather && shown.reading !== null && (
          <span
            className="titlebar-clock__temperature"
            aria-label={`${shown.reading.temperatureF} degrees Fahrenheit ${shown.reading.place ? `in ${shown.reading.place}` : 'outside'}`}
          >
            {/* A city's name before its temperature, once there's more than one to tell apart. */}
            <FadeSwap
              text={`${shown.reading.place && weather.readings.length > 1 ? `${shown.reading.place.split(',')[0]} ` : ''}${formatTemperature(shown.reading.temperatureF, shown.unit)}`}
            />
          </span>
        )}
        {showClock && (
          <time className="titlebar-clock__time" dateTime={now.toISOString()}>
            {formatClockTime(now, { hour24: layout.clock24h, seconds: layout.clockSeconds })}
            <span className="titlebar-clock__zone">{formatClockTimeZone(now)}</span>
          </time>
        )}
      </span>
    </div>
  );

  // A rule only between sections that are showing, so a desktop without a battery doesn't get two in a row.
  const sections = [sound, connectivity, charge, timeAndWeather].filter(Boolean);

  return (
    <div className="titlebar-clock">
      {sections.map((section, index) => (
        <Fragment key={index}>
          {index > 0 && <span className="titlebar-clock__divider" aria-hidden="true" />}
          {section}
        </Fragment>
      ))}
    </div>
  );
}
