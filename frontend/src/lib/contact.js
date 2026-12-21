// Who to write to. Shown on the landing page, in every footer and on the legal pages.
export const CONTACT_NAME = 'Ashwarya Pradhan';
export const CONTACT_EMAIL = import.meta.env?.VITE_CONTACT_EMAIL || 'pradhanashwarya2122@gmail.com';
export const CONTACT_LINK = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('CallAutopsy')}`;
