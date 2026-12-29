# Composer persona picker validation

Validated on 2026-10-28 against the installed DSH **0.2.1-rc.3** source and
installed **dsh-meme 0.1.64**, plus the locked SDK **0.2.0-rc.2** SlotCore.
Re-checked on 2026-11-06 against **0.2.2-rc.1**: the slot names, the
`session.command(line)` seam and the `commandUi.decorate()` contract recorded
here still hold on that release.

Re-checked on 2026-11-14 against the running **0.2.2-rc.3**, both from its
shipped source and live: every contract above still holds, so this file needs no
migration. The slot declarations are unchanged in
`dsh-client-ui-conversation/lib/client.js` (`conversation.input.left`) and
`dsh-client-ui-settings-general/lib/client.js` (`settings.section` as a
root-scoped list, `settings.section.icon` as its inline list);
`dsh-api-session-controller/lib/client.js` still exposes `command(line)`, which
dispatches through `remote.commands.execute`. `commandUi.decorate()`,
`configForms` and `sidebarRight` are unchanged too.

Re-checked on 2026-12-27 against DSH **0.4.0-rc.1**: the same slot names,
`session.command(line)`, `commandUi.decorate()`, `configForms` and
`sidebarRight.mounted` remain available. The client half no longer loads
`@deepseek-ai/dsh-client-ui-primitives` at runtime: controls and the form model
are plugin-owned. In 0.7.0 the composer popup portals to `document.body` again:
the active conversation's `.composerSeat` uses `will-change: transform` and
becomes the containing block for fixed descendants, so a fixed popup rendered
inside the composer slot would be displaced. The mascot registers in
`shell.overlay` instead of mounting its own root.

Version 0.6.0 narrows the supported host range to
`>=0.4.0-rc.1 <0.5.0-0`; the older validation dates above are kept as
history, not as supported-version claims.

## Native integration

- `dsh-client-ui-conversation/lib/client.js` declares `conversation.input.left`
  as a session-scoped **list**, after `conversation.input.permission` and before
  the trailing model controls. Persona contributes its own `persona-switcher-picker`
  cell at order 10. `dsh-meme/client.js` contributes `meme-picker` at order 5.
  Neither plugin's registration, DOM nor styles are replaced.
- `dsh-api-session-controller/lib/client.js` exposes `session.command(line)` and
  returns admission success plus `value.matched`. Both picker entry points reuse
  the existing `/role` dispatch. Host binding, persisted session state, prompt
  registration, default roles and command capabilities are unchanged.
- `dsh-client-ui-settings-general/lib/client.js` registers `sidebar.settings`
  with a shared store whose `create()` returns the existing `shellInstance`.
  `shellInstance.actions.openSection(id)` both selects the section and opens the
  dialog. The plugin checks this shape at click time; an unsupported shell yields
  a localized manual navigation instruction. No DOM click emulation is used.
- New-role IDs are suggested from the library; a fresh read before saving rejects
  an ID already present. This is a UI conflict check, not a server-side atomic
  create-only guarantee against simultaneous writes by multiple clients.
- The composer cell is optional per browser. The settings page writes
  `dsh-persona-switcher:composer-shown` to `localStorage`; the plugin disposes the
  `conversation.input.left` cell when it is off and re-registers it when it is on.
  A same-page broadcast and the native `storage` event keep every window in sync.
  This only hides the entry point: `/role` and the bound persona are untouched.
- The button reads the live binding on mount and after a selection; unbound means
  "Persona", otherwise it shows the role name or ID. A 1.5-second `/revision` poll
  detects command-driven changes without fetching persona prose every tick. Full
  reads every 15 seconds and on window focus also pick up renamed role files;
  an unavailable counter and transient failures retry after 5 seconds. Hidden
  documents skip requests, and unmount cancels pending results and timers.

## Checks

- `npm run build`, `npm run verify`, `npm test` (all existing host, persistence,
  startup binding, role notice and mascot suites, plus composer wiring / ID checks).
- `npm run test:browser` using headless Edge: runs **the built client bundle**
  with React and actual SDK SlotCore. Local fixtures stand in for DSH services,
  permission/meme/model controls and the settings form services.
- Browser assertions: additive slot ordering and disposal without disturbing the
  meme entry; settings toggle unmounts / remounts the cell, survives reload and
  follows another tab's `storage` event; name / ID search; live `null` precedence; separate conversation
  dispatch; unchanged unsent draft; late-response cancellation on session changes;
  failure / retry; empty library; focus, arrows, Tab and Escape support; settings
  section navigation; original editor save and immediate list refresh; editable
  unused IDs (including gaps and IDs above 999); menu bounds at 1100px and 480px.
- Label assertions: restored binding before opening the menu; name and ID fallback;
  per-session labels; rejected selection and read failure do not overwrite the
  confirmed label; command-driven changes while closed; clearing to "Persona";
  long-name truncation with the full tooltip.

The fixture is an isolated regression environment, not a full desktop end-to-end
test. The installed DSH profile was not modified or restarted, and no real
conversation, model request, platform message or device interaction was used.
Compatibility is limited to the slot / session contracts of the supported host
range above; the settings shortcut shows a localized manual instruction when
the runtime seam is unavailable.
