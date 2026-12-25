import type { AuraThemeId } from '../config/defaults.ts'
import type { EffectRenderer } from './base.ts'
import { createCrystalEffect } from './crystal.ts'
import { createGravityEffect } from './gravity.ts'
import { createInkEffect } from './ink.ts'
import { createTideEffect } from './tide.ts'

export function createEffectRenderer(theme: AuraThemeId): EffectRenderer {
  switch (theme) {
    case 'ink':
      return createInkEffect()
    case 'crystal':
      return createCrystalEffect()
    case 'gravity':
      return createGravityEffect()
    case 'tide':
      return createTideEffect()
  }
}
