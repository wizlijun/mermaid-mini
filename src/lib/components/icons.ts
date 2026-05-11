// Material Symbols outlined/rounded — viewBox 0 0 24 24, renders at 1em.
// Inline SVG strings used in place of ~icons/material-symbols/* virtual imports
// so the library is consumable without requiring unplugin-icons in the consumer.

const wrap = (inner: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em">${inner}</svg>`;

export const EDIT_ICON = wrap(
  '<path d="M14.06 9 15 9.94 5.92 19H5v-.92L14.06 9m3.6-6c-.25 0-.51.1-.7.29l-1.83 1.83 3.75 3.75 1.83-1.83a.996.996 0 0 0 0-1.41l-2.34-2.34c-.2-.2-.45-.29-.71-.29zm-3.6 3.19L3 17.25V21h3.75L17.81 9.94 14.06 6.19z"/>'
);

export const DELETE_ICON = wrap(
  '<path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5-1-1h-5l-1 1H5v2h14V4z"/>'
);

export const ADD_BOX_ICON = wrap(
  '<path d="M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zm-8-2h2v-4h4v-2h-4V7h-2v4H7v2h4z"/>'
);

export const SHAPES_ICON = wrap(
  '<path d="M12 2 4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/><circle cx="6" cy="6" r="3"/><rect x="15" y="3" width="6" height="6" rx="1"/>'
);

export const ARROW_RIGHT_ICON = wrap(
  '<path d="M15 5l-1.41 1.41L18.17 11H2v2h16.17l-4.58 4.59L15 19l7-7z"/>'
);

export const CLOSE_ICON = wrap(
  '<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>'
);

export const COPY_ICON = wrap(
  '<path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>'
);
