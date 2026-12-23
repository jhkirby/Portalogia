// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ReactNode } from 'react';

interface ActionButtonProps {
  readonly children: ReactNode;
  readonly onClick: () => void;
  /** Red, for something that can't be undone (it opens a confirmation first). */
  readonly danger?: boolean;
  readonly disabled?: boolean;
}

/** A button for a one-off action: Change, Lock Now, Reset this category. */
export function ActionButton({ children, onClick, danger = false, disabled = false }: ActionButtonProps) {
  return (
    <button
      type="button"
      className={`settings-button hover-glow${danger ? ' settings-button--danger' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
