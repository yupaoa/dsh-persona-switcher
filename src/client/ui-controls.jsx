/**
 * The two controls this plugin renders, owned by the plugin itself.
 *
 * DSH 0.4's Client guidance is to write or copy controls under the plugin's own
 * prefix instead of importing `@deepseek-ai/dsh-client-ui-primitives` at
 * runtime. Markup, state semantics and token usage mirror the host's Button and
 * Switch so the settings page keeps its look in light and dark themes.
 */
import { forwardRef } from 'react'

const classes = (...names) => names.filter(Boolean).join(' ')

export const Button = forwardRef(function Button(
  { variant = 'ghost', size = 'md', icon, className, children, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      className={classes('ps-btn', `ps-btn--${variant}`, `ps-btn--${size}`, className)}
      {...rest}
    >
      {icon != null && <span className="ps-btn__icon">{icon}</span>}
      {children}
    </button>
  )
})

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  title,
  className,
  autoFocus,
  describedBy
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      title={title}
      disabled={disabled}
      autoFocus={autoFocus}
      className={classes('ps-switch', className)}
      onClick={() => {
        onChange(!checked)
      }}
    >
      <span className="ps-switch__thumb" />
    </button>
  )
}
