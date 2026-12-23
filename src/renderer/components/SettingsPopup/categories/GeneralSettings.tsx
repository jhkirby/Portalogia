// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useState } from 'react';
import type { AboutInfo } from '@shared/ipc-contract';
import { SUGGESTION_COUNTS } from '@shared/settings';
import { useSettings } from '../../../hooks/useSettings';
import {
  ActionButton,
  ConfirmWordField,
  Dropdown,
  Segmented,
  SettingRow,
  SettingSection,
  Switch,
  TextField,
} from '../../SettingsControls';
import { useSettingsPopupWindow } from '../SettingsPopupContext';
import { useSettingField } from '../useSettingField';

/** A typed home page: an http(s) address, with `https://` added when no scheme was typed. */
function homeAddress(text: string): string | null {
  const trimmed = text.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    return (url.protocol === 'http:' || url.protocol === 'https:') &&
      (url.hostname.includes('.') || url.hostname === 'localhost')
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** A language tag as people read it ("English (United States)"), falling back to the tag itself. */
function languageName(tag: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/**
 * Settings → General (settings.md, "General"): the home page, new tabs, search, downloads, spelling, About, moving
 * the settings between computers, and resetting them all.
 */
export function GeneralSettings() {
  const { reset } = useSettings();
  const popup = useSettingsPopupWindow();
  const homePage = useSettingField('general', 'homePage');
  const newTab = useSettingField('general', 'newTabOpens');
  const suggestionsOn = useSettingField('general', 'suggestionsEnabled');
  const suggestionsCount = useSettingField('general', 'suggestionsCount');
  const folder = useSettingField('general', 'downloadFolder');
  const askEach = useSettingField('general', 'downloadAskEach');
  const openFolder = useSettingField('general', 'downloadOpenFolder');
  const spellcheck = useSettingField('general', 'spellcheck');
  const languages = useSettingField('general', 'spellcheckLanguages');
  const [about, setAbout] = useState<AboutInfo | null>(null);
  const [available, setAvailable] = useState<readonly string[]>([]);
  const [transfer, setTransfer] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void window.portalogia.getAboutInfo().then((info) => alive && setAbout(info));
    void window.portalogia.getSpellcheckLanguages().then((list) => alive && setAvailable(list));
    return () => {
      alive = false;
    };
  }, []);

  // "An address" picked, before one is typed: the box shows, while the built-in home stays in use until then.
  const [choosingAddress, setChoosingAddress] = useState(false);
  const custom = homePage.value !== 'builtin' || choosingAddress;
  const quota = popup.searchQuota;

  return (
    <>
      <SettingSection title="Start">
        <SettingRow
          id="general.homePage"
          label="Home page"
          changed={homePage.changed}
          onReset={homePage.reset}
        >
          <div className="settings-stack">
            <Segmented<'builtin' | 'custom'>
              label="Home page"
              value={custom ? 'custom' : 'builtin'}
              options={[
                { value: 'builtin', label: 'Portalogia' },
                { value: 'custom', label: 'An Address' },
              ]}
              onChange={(next) => {
                setChoosingAddress(next === 'custom');
                if (next === 'builtin') {
                  homePage.set('builtin');
                }
              }}
            />
            {custom && (
              <TextField
                label="Home page address"
                placeholder="example.com"
                value={homePage.value === 'builtin' ? '' : homePage.value}
                onCommit={(text) => {
                  if (text.trim() === '') {
                    setChoosingAddress(false);
                    homePage.set('builtin');
                    return null;
                  }
                  const address = homeAddress(text);
                  if (!address) {
                    return 'Type a web address, such as example.com';
                  }
                  homePage.set(address);
                  return null;
                }}
              />
            )}
          </div>
        </SettingRow>
        <SettingRow
          id="general.newTabOpens"
          label="New tab opens"
          changed={newTab.changed}
          onReset={newTab.reset}
        >
          <Segmented<'home' | 'blank'>
            label="New tab opens"
            value={newTab.value === 'blank' ? 'blank' : 'home'}
            options={[
              { value: 'home', label: 'Home Page' },
              { value: 'blank', label: 'Blank Page' },
            ]}
            onChange={newTab.set}
          />
        </SettingRow>
      </SettingSection>

      <SettingSection title="Search">
        <SettingRow
          id="general.search"
          label="Search engine"
          // Only what's live: the month's Brave searches left, once a search has said.
          description={
            quota.limit !== null && quota.remaining !== null
              ? `${quota.remaining} of ${quota.limit} searches left this month`
              : undefined
          }
        >
          <Segmented
            label="Search engine"
            value={popup.searchEngine}
            options={[
              { value: 'portalogia', label: 'Portalogia' },
              { value: 'google', label: 'Google' },
            ]}
            onChange={popup.setSearchEngine}
          />
        </SettingRow>
        <SettingRow
          id="general.suggestions"
          label="Search suggestions"
          changed={suggestionsOn.changed || suggestionsCount.changed}
          onReset={() => {
            suggestionsOn.reset();
            suggestionsCount.reset();
          }}
        >
          {suggestionsOn.value && (
            <Dropdown<number>
              label="How many suggestions"
              value={suggestionsCount.value}
              options={SUGGESTION_COUNTS.map((count) => ({
                value: count,
                label: count === SUGGESTION_COUNTS[SUGGESTION_COUNTS.length - 1] ? 'All' : `${count}`,
              }))}
              onChange={suggestionsCount.set}
            />
          )}
          <Switch label="Search suggestions" checked={suggestionsOn.value} onChange={suggestionsOn.set} />
        </SettingRow>
      </SettingSection>

      <SettingSection title="Downloads">
        <SettingRow
          id="general.downloads"
          label="Download folder"
          description={folder.value ?? undefined}
          changed={folder.changed}
          onReset={folder.reset}
        >
          <ActionButton
            onClick={() => {
              void window.portalogia.pickFolder().then((picked) => picked && folder.set(picked));
            }}
          >
            Choose
          </ActionButton>
        </SettingRow>
        <SettingRow
          label="Ask where to save each file"
          changed={askEach.changed}
          onReset={askEach.reset}
        >
          <Switch
            label="Ask where to save each file"
            checked={askEach.value || !folder.value}
            disabled={!folder.value}
            onChange={askEach.set}
          />
        </SettingRow>
        <SettingRow
          label="Open the folder when a download finishes"
          changed={openFolder.changed}
          onReset={openFolder.reset}
        >
          <Switch
            label="Open the folder when a download finishes"
            checked={openFolder.value}
            onChange={openFolder.set}
          />
        </SettingRow>
      </SettingSection>

      <SettingSection title="Spelling">
        <SettingRow
          id="general.spellcheck"
          label="Spellcheck"
          changed={spellcheck.changed || languages.changed}
          onReset={() => {
            spellcheck.reset();
            languages.reset();
          }}
        >
          {spellcheck.value && available.length > 0 && (
            <Dropdown<string>
              label="Spellcheck language"
              value={languages.value[0] ?? ''}
              options={[
                { value: '', label: "Windows' Language" },
                ...available.map((tag) => ({ value: tag, label: languageName(tag) })),
              ]}
              onChange={(tag) => languages.set(tag === '' ? [] : [tag])}
            />
          )}
          <Switch label="Spellcheck" checked={spellcheck.value} onChange={spellcheck.set} />
        </SettingRow>
      </SettingSection>

      <SettingSection title="About">
        <SettingRow
          id="general.about"
          label={`Portalogia ${about?.version ?? ''}`.trim()}
        >
          <ActionButton onClick={() => window.portalogia.openLicences()}>Licences</ActionButton>
        </SettingRow>
      </SettingSection>

      <SettingSection title="Advanced">
        <SettingRow
          id="general.importExport"
          label="Import and export settings"
          description={transfer ?? undefined}
        >
          <ActionButton
            onClick={() => {
              void window.portalogia.importSettings().then((result) => {
                if (!result.ok) {
                  setTransfer(result.message);
                } else if (result.data) {
                  setTransfer('Settings imported.');
                }
              });
            }}
          >
            Import
          </ActionButton>
          <ActionButton
            onClick={() => {
              void window.portalogia.exportSettings().then((result) => {
                if (!result.ok) {
                  setTransfer(result.message);
                } else if (result.data) {
                  setTransfer(`Saved to ${result.data}`);
                }
              });
            }}
          >
            Export
          </ActionButton>
        </SettingRow>
        <SettingRow
          id="general.resetAll"
          label="Reset all settings"
        >
          <ConfirmWordField action="Reset all settings" word="RESET" onConfirm={() => void reset('all')} />
        </SettingRow>
      </SettingSection>
    </>
  );
}
