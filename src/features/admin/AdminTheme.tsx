import type { PropsWithChildren } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import '@astryxdesign/core/astryx.css';
import { defaultThemeSlug, themes } from '../../astryx-themes';

export default function AdminTheme({ children }: PropsWithChildren) {
  return (
    <Theme mode="light" theme={themes[defaultThemeSlug]}>
      {children}
    </Theme>
  );
}
