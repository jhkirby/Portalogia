// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ReactNode } from 'react';
import { RevertIcon } from '../icons/RevertIcon';

interface SettingRowProps {
  readonly label: string;
  /** One or two lines under the label. */
  readonly description?: ReactNode;
  /** The control, on the right. */
  readonly children?: ReactNode;
  /** Whether the value differs from its default: a reset icon then sits beside the control. */
  readonly changed?: boolean;
  readonly onReset?: () => void;
  /** Where search results jump to (`data-setting`). */
  readonly id?: string;
}

/** One setting: its name and description on the left, its control on the right, and a reset once it's changed. */
export function SettingRow({ label, description, children, changed = false, onReset, id }: SettingRowProps) {
  return (
    <div className="setting-row" data-setting={id}>
      <div className="setting-row__text">
        <span className="setting-row__label">{label}</span>
        {description && <span className="setting-row__description">{description}</span>}
      </div>
      <div className="setting-row__control">
        {changed && onReset && (
          <button
            type="button"
            className="setting-row__reset hover-glow chrome-tooltip"
            aria-label={`Reset ${label} to its default`}
            data-tooltip="Reset to default"
            onClick={onReset}
          >
            <RevertIcon />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
