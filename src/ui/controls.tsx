import type { ChangeEvent, CSSProperties } from 'react'

export interface SwitchProps {
  readonly checked: boolean
  readonly onChange: (next: boolean) => void
  readonly disabled?: boolean
  readonly label: string
}

/** Role=switch button, styled with host theme tokens. */
export function Switch(props: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      disabled={props.disabled}
      className="dsh-aura-switch"
      onClick={() => { props.onChange(!props.checked) }}
    />
  )
}

export interface SliderProps {
  readonly value: number
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly onChange: (value: number) => void
  readonly disabled?: boolean
  readonly label: string
  readonly id?: string
}

/** Native range input: keyboard-accessible and independent of any DSH private component. */
export function Slider(props: SliderProps) {
  const onChange = (event: ChangeEvent<HTMLInputElement>): void => {
    props.onChange(Number(event.currentTarget.value))
  }
  const min = props.min ?? 0
  const max = props.max ?? 100
  const fill = max <= min ? 0 : Math.max(0, Math.min(100, ((props.value - min) / (max - min)) * 100))
  const style = { '--dsh-aura-fill': `${fill}%` } as CSSProperties
  return (
    <input
      id={props.id}
      type="range"
      className="dsh-aura-range"
      min={min}
      max={max}
      step={props.step ?? 1}
      value={props.value}
      disabled={props.disabled}
      aria-label={props.label}
      style={style}
      onChange={onChange}
    />
  )
}
