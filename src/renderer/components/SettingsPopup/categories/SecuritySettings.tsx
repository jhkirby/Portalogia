// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useRef, useState } from 'react';
import { checkPassword } from '@shared/passwordRules';
import { PasswordBox, SHAKE_MS, type PasswordStep } from '../../PasswordBox';
import {
  ActionButton,
  Dropdown,
  Segmented,
  SettingRow,
  SettingSection,
  SliderNumber,
  Switch,
} from '../../SettingsControls';
import { useSettingField } from '../useSettingField';

/** The lock delays settings.md offers: 5, 15, 30 or 60 minutes, or never. */
const LOCK_MINUTES = [
  { value: 5, label: '5 Minutes' },
  { value: 15, label: '15 Minutes' },
  { value: 30, label: '30 Minutes' },
  { value: 60, label: '1 Hour' },
  { value: 0, label: 'Never' },
] as const;

type LockMinutes = (typeof LOCK_MINUTES)[number]['value'];

/** Settings → Security (settings.md, "Security"): the password, locking, app login, autofill and other protections. */
export function SecuritySettings() {
  const secretsLock = useSettingField('security', 'secretsLockMinutes');
  const osLock = useSettingField('security', 'lockOnOsLock');
  const lastTab = useSettingField('security', 'lockWhenLastSecretsTabCloses');
  const appLogin = useSettingField('security', 'appLogin');
  const appIdle = useSettingField('security', 'appIdleLockMinutes');
  const autofillDefault = useSettingField('security', 'autofillDefault');
  const autofillMode = useSettingField('security', 'autofillMode');
  const clipboard = useSettingField('security', 'clipboardClearSeconds');
  const codeBlocks = useSettingField('security', 'codeBlocksEnabled');
  const httpMarking = useSettingField('security', 'httpMarking');
  const [approvalsReset, setApprovalsReset] = useState(false);

  return (
    <>
      <SettingSection title="Password">
        <ChangePasswordRow />
        <SettingRow
          id="security.lockNow"
          label="Lock now"
        >
          <ActionButton onClick={() => window.portalogia.lockApp()}>Lock Now</ActionButton>
        </SettingRow>
      </SettingSection>

      <SettingSection title="Locking">
        <SettingRow
          id="security.secretsLock"
          label="Lock secrets when idle"
          changed={secretsLock.changed}
          onReset={secretsLock.reset}
        >
          <Dropdown<LockMinutes>
            label="Lock secrets after"
            value={secretsLock.value}
            options={LOCK_MINUTES}
            onChange={secretsLock.set}
          />
        </SettingRow>
        <SettingRow
          id="security.lockOnOsLock"
          label="Lock when Windows locks"
          changed={osLock.changed}
          onReset={osLock.reset}
        >
          <Switch label="Lock when Windows locks" checked={osLock.value} onChange={osLock.set} />
        </SettingRow>
        <SettingRow
          id="security.lockLastTab"
          label="Lock when the last Secrets tab closes"
          changed={lastTab.changed}
          onReset={lastTab.reset}
        >
          <Switch label="Lock when the last Secrets tab closes" checked={lastTab.value} onChange={lastTab.set} />
        </SettingRow>
        <SettingRow label="Lock when the app closes">
          <Switch label="Lock when the app closes" checked onChange={() => undefined} disabled />
        </SettingRow>
      </SettingSection>

      <SettingSection title="App login">
        <SettingRow
          id="security.appLogin"
          label="Ask for the password at start"
          changed={appLogin.changed}
          onReset={appLogin.reset}
        >
          <Switch label="Ask for the password at start" checked={appLogin.value} onChange={appLogin.set} />
        </SettingRow>
        {appLogin.value && (
          <SettingRow
            id="security.appIdleLock"
            label="Lock the app when idle"
            changed={appIdle.changed}
            onReset={appIdle.reset}
          >
            <Dropdown<LockMinutes>
              label="Lock the app after"
              value={appIdle.value}
              options={LOCK_MINUTES}
              onChange={appIdle.set}
            />
          </SettingRow>
        )}
      </SettingSection>

      <SettingSection title="Autofill">
        <SettingRow
          id="security.autofillDefault"
          label="Autofill in new tabs"
          changed={autofillDefault.changed}
          onReset={autofillDefault.reset}
        >
          <Switch label="Autofill in new tabs" checked={autofillDefault.value} onChange={autofillDefault.set} />
        </SettingRow>
        <SettingRow
          id="security.autofillMode"
          label="When to fill"
          changed={autofillMode.changed}
          onReset={autofillMode.reset}
        >
          <Segmented
            label="When to fill"
            value={autofillMode.value}
            options={[
              { value: 'focus', label: 'On Click' },
              { value: 'load', label: 'On Load' },
            ]}
            onChange={autofillMode.set}
          />
        </SettingRow>
      </SettingSection>

      <SettingSection title="Other protections">
        <SettingRow
          id="security.clipboardClear"
          label="Clear copied secrets after"
          changed={clipboard.changed}
          onReset={clipboard.reset}
        >
          <SliderNumber
            label="Clear copied secrets after"
            value={clipboard.value}
            min={5}
            max={300}
            step={5}
            unit="s"
            onChange={clipboard.set}
          />
        </SettingRow>
        <SettingRow
          id="security.codeBlocks"
          label="Run code blocks"
          changed={codeBlocks.changed}
          onReset={codeBlocks.reset}
        >
          <Switch label="Run code blocks" checked={codeBlocks.value} onChange={codeBlocks.set} />
        </SettingRow>
        <SettingRow
          id="security.codeApprovals"
          label="Reset code block approvals"
          description={approvalsReset ? 'Done: every block asks again.' : undefined}
        >
          <ActionButton
            onClick={() => {
              window.portalogia.resetCodeApprovals();
              setApprovalsReset(true);
            }}
          >
            Reset Approvals
          </ActionButton>
        </SettingRow>
        <SettingRow
          id="security.httpMarking"
          label="Mark plain http pages"
          changed={httpMarking.changed}
          onReset={httpMarking.reset}
        >
          <Segmented
            label="Mark plain http pages"
            value={httpMarking.value}
            options={[
              { value: 'icon', label: 'Icon' },
              { value: 'text', label: 'Not Secure' },
              { value: 'full', label: 'Full Address' },
            ]}
            onChange={httpMarking.set}
          />
        </SettingRow>
      </SettingSection>
    </>
  );
}

/** The steps of Change password: the current one, then the new one twice. */
const CHANGE_STEPS: readonly PasswordStep[] = ['enter', 'new', 'retype'];

/**
 * Change password, in place in its row: a button that opens one `PasswordBox` used three times, *Enter Password*
 * (the current one), *New Password*, then *Retype Password*. Main checks the current one and the rules again.
 */
function ChangePasswordRow() {
  const [step, setStep] = useState<PasswordStep | null>(null);
  const [value, setValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  // The entries so far: never in state, cleared as soon as they're sent or abandoned.
  const entries = useRef<{ current: string | null; next: string | null }>({ current: null, next: null });

  const close = (text: string | null): void => {
    entries.current = { current: null, next: null };
    setValue('');
    setStep(null);
    setMessage(text);
  };
  const fail = (text: string): void => {
    setShakeKey((key) => key + 1);
    window.setTimeout(() => {
      entries.current = { current: null, next: null };
      setValue('');
      setStep('enter');
      setMessage(text);
    }, SHAKE_MS);
  };

  const canSubmit =
    !busy &&
    (step === 'new'
      ? checkPassword(value).valid
      : step === 'retype'
        ? value !== '' && value === entries.current.next
        : value !== '');

  const submit = async (): Promise<void> => {
    if (!canSubmit || step === null) {
      return;
    }
    setMessage(null);
    if (step === 'enter') {
      entries.current.current = value;
      setValue('');
      setStep(CHANGE_STEPS[1]!);
      return;
    }
    if (step === 'new') {
      entries.current.next = value;
      setValue('');
      setStep(CHANGE_STEPS[2]!);
      return;
    }
    const { current, next } = entries.current;
    if (current === null || next === null || value !== next) {
      fail("The passwords didn't match. Start again.");
      return;
    }
    setBusy(true);
    const result = await window.portalogia.changePassword(current, next);
    setBusy(false);
    if (result.ok) {
      close('Password changed.');
    } else {
      fail(result.message);
    }
  };

  return (
    <div className="setting-row setting-row--stacked" data-setting="security.changePassword">
      <div className="setting-row__line">
        <div className="setting-row__text">
          <span className="setting-row__label">Change password</span>
          {/* Only the outcome ("Password changed.", or why not), once there is one. */}
          {message && <span className="setting-row__description">{message}</span>}
        </div>
        <div className="setting-row__control">
          {step === null ? (
            <ActionButton onClick={() => setStep('enter')}>Change</ActionButton>
          ) : (
            <ActionButton onClick={() => close(null)}>Cancel</ActionButton>
          )}
        </div>
      </div>
      {step !== null && (
        <div className="setting-row__password">
          <PasswordBox
            step={step}
            value={value}
            onChange={setValue}
            onSubmit={() => void submit()}
            canSubmit={canSubmit}
            busy={busy}
            shakeKey={shakeKey}
            // Back from retyping to choosing the new one again; the current one stays given.
            onBack={
              step === 'retype'
                ? () => {
                    entries.current.next = null;
                    setValue('');
                    setStep('new');
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
