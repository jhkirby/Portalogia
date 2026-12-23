// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ReactNode } from 'react';

/** A small heading over a group of rows ("Password", "Locking"), so a long category stays easy to scan. */
export function SettingSection({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="setting-section">
      <h3 className="setting-section__title">{title}</h3>
      <div className="setting-section__rows">{children}</div>
    </section>
  );
}
