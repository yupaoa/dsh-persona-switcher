/**
 * The one transport fact both client halves share. Stylesheets are now owned
 * by the React components that use them, so there is no shared DOM installer.
 * @module dsh-persona-switcher/client-shared
 */

/** URL prefix of the role library API. One spelling, both surfaces. */
export const API_BASE = '/persona-switcher'
