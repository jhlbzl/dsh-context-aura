/**
 * All UI colors come from DSH's public --dsw-alias-* theme tokens. Literal colors
 * appear only inside the Canvas artwork (driven by the user's chosen HEX color)
 * and in the preset swatches, never in plugin chrome.
 */
export const AURA_STYLES = `
/* Layer the aura behind native composer content without touching any control. */
[data-composer-card]:has([data-composer-overlay] [data-dsh-context-aura]) {
  isolation: isolate;
}
[data-aura-card]:has([data-dsh-context-aura]) {
  isolation: isolate;
}
.dsh-aura-canvas {
  position: absolute;
  z-index: -1;
  display: block;
  margin: 0;
  padding: 0;
  border: 0;
  max-width: none;
  background: transparent;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
}

.dsh-aura-settings,
.dsh-aura-settings *,
.dsh-aura-summary {
  box-sizing: border-box;
}
.dsh-aura-settings {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
  padding: 2px 0 22px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
.dsh-aura-settings button,
.dsh-aura-settings input {
  font: inherit;
}
.dsh-aura-sr-only {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  white-space: nowrap !important;
  border: 0 !important;
}
.dsh-aura-summary {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}

.dsh-aura-intro {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
}
.dsh-aura-intro-copy {
  min-width: 0;
}
.dsh-aura-title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}
.dsh-aura-title {
  margin: 0;
  font-size: 21px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--dsw-alias-label-primary);
}
.dsh-aura-version {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 550;
  letter-spacing: 0.02em;
}
.dsh-aura-subtitle {
  margin: 7px 0 0;
  max-width: 650px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 1.65;
}
.dsh-aura-save-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding-top: 6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  white-space: nowrap;
}
.dsh-aura-status-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary);
}
.dsh-aura-status-dirty .dsh-aura-status-dot {
  background: var(--dsw-alias-state-warn-primary);
}
.dsh-aura-status-error {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-aura-status-error .dsh-aura-status-dot {
  background: var(--dsw-alias-state-error-primary);
}

.dsh-aura-banner {
  padding: 9px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.55;
}
.dsh-aura-banner-error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
}

.dsh-aura-fieldset {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.dsh-aura-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.dsh-aura-section-heading {
  padding: 0 2px;
}
.dsh-aura-section-heading h3 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 620;
  letter-spacing: 0.015em;
  color: var(--dsw-alias-label-primary);
}
.dsh-aura-panel {
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-aura-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 22px;
  padding: 14px 16px;
}
.dsh-aura-row-top {
  align-items: flex-start;
}
.dsh-aura-row-separated {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-aura-row-copy,
.dsh-aura-block-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.dsh-aura-row-copy {
  flex: 1 1 auto;
}
.dsh-aura-row-label {
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 590;
  line-height: 1.45;
}
.dsh-aura-row-hint {
  max-width: 520px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.8px;
  line-height: 1.6;
  font-weight: 400;
}
.dsh-aura-divider {
  height: 1px;
  background: var(--dsw-alias-border-l1);
}
.dsh-aura-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px 16px;
}

.dsh-aura-switch {
  position: relative;
  flex: none;
  width: 38px;
  height: 22px;
  margin-top: 1px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.dsh-aura-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
  transition: transform 140ms ease, background-color 140ms ease;
}
.dsh-aura-switch[aria-checked="true"] {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-brand-primary);
}
.dsh-aura-switch[aria-checked="true"]::after {
  transform: translateX(16px);
  background: var(--dsw-alias-bg-base);
}
.dsh-aura-switch:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dsh-aura-switch:focus-visible,
.dsh-aura-theme-card:focus-visible,
.dsh-aura-color-chip:focus-visible,
.dsh-aura-button:focus-visible,
.dsh-aura-color-picker:focus-visible,
.dsh-aura-hex-input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}

.dsh-aura-theme-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
}
.dsh-aura-theme-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  padding: 11px 11px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
}
.dsh-aura-theme-card:hover:not(:disabled) {
  border-color: var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-layer-2));
}
.dsh-aura-theme-card-selected,
.dsh-aura-theme-card-selected:hover:not(:disabled) {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-2));
  box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary);
}
.dsh-aura-theme-card:disabled,
.dsh-aura-fieldset:disabled .dsh-aura-theme-card,
.dsh-aura-fieldset:disabled .dsh-aura-color-chip {
  opacity: 0.55;
  cursor: not-allowed;
}
.dsh-aura-glyph {
  display: block;
  width: 100%;
  height: 34px;
  margin-bottom: 1px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-aura-theme-card-selected .dsh-aura-glyph {
  color: var(--dsw-alias-label-primary);
}
.dsh-aura-theme-name {
  font-size: 12.5px;
  font-weight: 620;
  line-height: 1.4;
}
.dsh-aura-theme-desc {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
  font-weight: 400;
}

.dsh-aura-colors {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.dsh-aura-color-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px 5px 7px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}
.dsh-aura-color-chip:hover:not(:disabled) {
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.dsh-aura-color-chip-selected,
.dsh-aura-color-chip-selected:hover:not(:disabled) {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
}
.dsh-aura-color-swatch {
  display: block;
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent),
    0 0 0 1px color-mix(in srgb, var(--dsw-alias-bg-base) 55%, transparent);
}
.dsh-aura-color-divider {
  width: 1px;
  height: 20px;
  margin: 0 2px;
  background: var(--dsw-alias-border-l1);
}
.dsh-aura-custom-color {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-aura-color-picker {
  width: 28px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 7px;
  background: transparent;
  cursor: pointer;
  overflow: hidden;
}
.dsh-aura-color-picker::-webkit-color-swatch-wrapper {
  padding: 0;
}
.dsh-aura-color-picker::-webkit-color-swatch {
  border: none;
  border-radius: 5px;
}
.dsh-aura-hex-input {
  width: 92px;
  padding: 5px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
  font-size: 12px;
  line-height: 1.4;
}
.dsh-aura-hex-input:focus {
  border-color: var(--dsw-alias-brand-primary);
}
.dsh-aura-hex-invalid {
  border-color: var(--dsw-alias-state-error-primary);
}
.dsh-aura-inline-error {
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 11.5px;
  line-height: 1.5;
}

.dsh-aura-control {
  display: flex;
  flex: 0 1 46%;
  align-items: center;
  gap: 12px;
  min-width: 220px;
  max-width: 380px;
}
.dsh-aura-control-value {
  flex: none;
  width: 42px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.dsh-aura-range {
  -webkit-appearance: none;
  appearance: none;
  flex: 1 1 auto;
  min-width: 80px;
  height: 20px;
  margin: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
}
.dsh-aura-range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--dsw-alias-brand-primary) 0 var(--dsh-aura-fill, 50%),
    color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent) var(--dsh-aura-fill, 50%) 100%
  );
}
.dsh-aura-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  margin-top: -6px;
  box-sizing: border-box;
  border: 2px solid var(--dsw-alias-brand-primary);
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--dsw-alias-bg-base) 38%, transparent);
}
.dsh-aura-range::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent);
}
.dsh-aura-range::-moz-range-progress {
  height: 4px;
  border-radius: 999px;
  background: var(--dsw-alias-brand-primary);
}
.dsh-aura-range::-moz-range-thumb {
  width: 16px;
  height: 16px;
  box-sizing: border-box;
  border: 2px solid var(--dsw-alias-brand-primary);
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-aura-range:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 4px;
  border-radius: 999px;
}
.dsh-aura-range:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.dsh-aura-button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  font-weight: 550;
  line-height: 1.35;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, opacity 140ms ease;
}
.dsh-aura-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, var(--dsw-alias-bg-layer-2));
}
.dsh-aura-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dsh-aura-button-primary {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
}
.dsh-aura-button-primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 86%, var(--dsw-alias-label-primary));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 86%, var(--dsw-alias-label-primary));
}
.dsh-aura-button-ghost {
  border-color: var(--dsw-alias-border-l1);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}
.dsh-aura-button-quiet {
  background: transparent;
}

.dsh-aura-preview-shell {
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-aura-preview-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  padding: 15px 18px 0;
}
.dsh-aura-preview-heading {
  min-width: 0;
}
.dsh-aura-eyebrow {
  display: block;
  margin-bottom: 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 620;
  letter-spacing: 0.035em;
}
.dsh-aura-preview-heading h3 {
  margin: 0 0 4px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 620;
  line-height: 1.4;
}
.dsh-aura-preview-heading p {
  max-width: 590px;
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.8px;
  line-height: 1.6;
}
.dsh-aura-preview-reading {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex: none;
  padding: 7px 11px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  white-space: nowrap;
}
.dsh-aura-preview-reading strong {
  color: var(--dsw-alias-label-primary);
  font-size: 20px;
  font-weight: 630;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.dsh-aura-preview-stage {
  padding: 24px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 78%, var(--dsw-alias-bg-layer-1));
}
.dsh-aura-preview-composer {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 20px;
  min-height: 138px;
  padding: 18px 18px 12px;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 22px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 12px 30px color-mix(in srgb, var(--dsw-alias-bg-base) 30%, transparent);
}
.dsh-aura-preview-draft {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 26px;
  color: var(--dsw-alias-label-secondary);
  font-size: 15px;
  line-height: 1.65;
}
.dsh-aura-preview-caret {
  display: inline-block;
  width: 1.5px;
  height: 18px;
  margin-left: 1px;
  border-radius: 1px;
  background: var(--dsw-alias-label-primary);
  opacity: 0.75;
}
.dsh-aura-preview-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.4;
}
.dsh-aura-preview-tools {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.dsh-aura-preview-plus {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 50%;
  color: var(--dsw-alias-label-secondary);
  font-size: 16px;
  font-weight: 400;
  line-height: 1;
}
.dsh-aura-preview-model {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 7px;
  border-radius: 8px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-aura-preview-send {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
  font-size: 16px;
  font-weight: 700;
  line-height: 1;
}
.dsh-aura-preview-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 18px 16px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-aura-preview-slider-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
}
.dsh-aura-preview-slider-row label {
  flex: 0 1 auto;
}
.dsh-aura-preview-slider-row .dsh-aura-range {
  flex: 1 1 160px;
}
.dsh-aura-preview-slider-value {
  flex: none;
  width: 40px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.dsh-aura-preview-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.dsh-aura-preview-note {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 1.55;
}

.dsh-aura-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding-top: 2px;
}
.dsh-aura-footer-note {
  flex: 1 1 auto;
  max-width: 540px;
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 1.55;
}
.dsh-aura-footer-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 740px) {
  .dsh-aura-theme-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .dsh-aura-control {
    flex-basis: 44%;
    min-width: 190px;
  }
}
@media (max-width: 600px) {
  .dsh-aura-settings {
    gap: 16px;
  }
  .dsh-aura-intro {
    flex-direction: column;
    gap: 8px;
  }
  .dsh-aura-save-status {
    padding-top: 0;
  }
  .dsh-aura-row,
  .dsh-aura-control-row {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .dsh-aura-row-top .dsh-aura-switch {
    align-self: flex-end;
  }
  .dsh-aura-control {
    flex-basis: auto;
    min-width: 0;
    max-width: none;
  }
  .dsh-aura-theme-grid {
    gap: 8px;
  }
  .dsh-aura-preview-stage {
    padding: 18px 14px;
  }
  .dsh-aura-preview-composer {
    padding: 16px 14px 11px;
    border-radius: 20px;
  }
  .dsh-aura-preview-head,
  .dsh-aura-preview-controls {
    padding-left: 14px;
    padding-right: 14px;
  }
  .dsh-aura-footer {
    flex-direction: column;
    align-items: stretch;
  }
  .dsh-aura-footer-actions {
    justify-content: flex-end;
  }
}
.dsh-aura-debug-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.dsh-aura-mode-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 550;
  border: 1px solid var(--dsw-alias-border-l1);
}
.dsh-aura-mode-pill-real {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
}
.dsh-aura-mode-pill-sim {
  background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-state-business-primary);
}
.dsh-aura-debug-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dsh-aura-debug-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  padding: 14px 16px 4px;
}
.dsh-aura-debug-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-aura-debug-cell-wide {
  grid-column: 1 / -1;
}
.dsh-aura-debug-label {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-aura-debug-value {
  font-size: 12.5px;
  color: var(--dsw-alias-label-primary);
  word-break: break-all;
}
.dsh-aura-debug-sim-controls {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 16px 14px;
}
.dsh-aura-debug-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dsh-aura-debug-presets,
.dsh-aura-debug-preset-ops {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-aura-button-active {
  border-color: var(--dsw-alias-state-business-primary) !important;
  color: var(--dsw-alias-state-business-primary) !important;
}

.dsh-aura-context-badge {
  position: absolute;
  top: 8px;
  right: 12px;
  z-index: 2;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 78%, transparent);
  border: 1px solid var(--dsw-alias-border-l1);
  pointer-events: none;
  user-select: none;
}

.dsh-aura-header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
}
.dsh-aura-preview-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.dsh-aura-stage-dark {
  background: #13161d !important;
}
.dsh-aura-stage-light {
  background: #f4f5f8 !important;
}
.dsh-aura-composer-dark {
  background: #1c1f27 !important;
  color: #eceff5 !important;
  border-color: rgba(255, 255, 255, 0.12) !important;
}
.dsh-aura-composer-light {
  background: #ffffff !important;
  color: #16181d !important;
  border-color: rgba(15, 23, 42, 0.11) !important;
}

.dsh-aura-thumb {
  position: relative;
  width: 100%;
  height: 56px;
  border-radius: 13px;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  padding: 0 14px;
  margin-bottom: 4px;
}
.dsh-aura-thumb-light {
  background: #ffffff;
}
.dsh-aura-thumb-dark {
  background: #1c1f27;
}
.dsh-aura-thumb-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}
.dsh-aura-thumb-line {
  position: relative;
  z-index: 1;
  display: block;
  height: 4px;
  width: 68%;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.14;
}
.dsh-aura-thumb-line-short {
  width: 42%;
  opacity: 0.10;
}
.dsh-aura-theme-title-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.dsh-aura-theme-en {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

.dsh-aura-preset-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dsh-aura-custom-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 550;
  color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  border: 1px solid var(--dsw-alias-state-business-primary);
}
.dsh-aura-preset-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.dsh-aura-preset-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  text-align: left;
  cursor: pointer;
}
.dsh-aura-preset-card-selected {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.dsh-aura-preset-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-aura-preset-desc {
  font-size: 11px;
  line-height: 1.45;
  color: var(--dsw-alias-label-secondary);
}

.dsh-aura-accordion-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  text-align: left;
  cursor: pointer;
}
.dsh-aura-accordion-trigger h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-aura-accordion-sub {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-aura-accordion-chevron {
  font-size: 14px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-aura-row-flush {
  padding: 0 !important;
}
.dsh-aura-threshold-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
}
.dsh-aura-textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.5;
  resize: vertical;
}
.dsh-aura-io-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
@media (max-width: 640px) {
  .dsh-aura-preset-grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dsh-aura-settings * {
    transition: none !important;
  }
}

.dsh-aura-support-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 2px 2px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #6b7280);
}
.dsh-aura-support-links {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.dsh-aura-support-link {
  border: none;
  background: transparent;
  padding: 2px 4px;
  border-radius: 6px;
  color: var(--dsw-alias-label-secondary, #6b7280);
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}
.dsh-aura-support-link:hover {
  color: var(--dsw-alias-label-primary, inherit);
  background: var(--dsw-alias-bg-hover, rgba(128, 128, 128, 0.1));
}
.dsh-aura-sponsor-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-1, transparent);
  text-align: center;
}
.dsh-aura-sponsor-img {
  width: 196px;
  height: 196px;
  border-radius: 10px;
  display: block;
}
.dsh-aura-sponsor-cap {
  margin: 0;
  max-width: 360px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #6b7280);
}
`
