import type { ReactNode } from 'react';

const icon = (paths: ReactNode, normal = 22) => ({ size = normal }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths}
  </svg>
);

export const Plus = icon(<path d="M12 5v14M5 12h14" />);
export const Minus = icon(<path d="M5 12h14" />);
export const Back = icon(<path d="M15 5l-7 7 7 7" />, 24);
export const Undo = icon(<path d="M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3" />);
export const Check = icon(<path d="M5 12l5 5L19 7" />);
export const Arrow = icon(<path d="M4 12h15m-6-6 6 6-6 6" />, 16);
export const Pencil = icon(<path d="M4 20h4L19 9l-4-4L4 16v4z" />, 20);
export const Trash = icon(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />, 20);
export const Restore = icon(<><path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.6" /><path d="M4 4v4.6h4.6" /></>, 20);
export const Screen = icon(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>);
export const Expand = icon(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />);
export const Close = icon(<path d="M6 6l12 12M18 6L6 18" />);
export const Cards = icon(<><rect x="4" y="3" width="11" height="15" rx="2" /><path d="M18.500 7v12a2 2 0 0 1-2 2H9" /></>, 24);
export const Bars = icon(<path d="M5 20v-6m7 6V4m7 16v-9" />, 24);
export const Pulse = icon(<path d="M3 17l5-6 4 3 8-9M3 21h18" />, 24);
export const Spade = icon(<path d="M12 3C8 8 4 10.500 4 14a4 4 0 0 0 7 2.500L9.500 21h5L13 16.500A4 4 0 0 0 20 14c0-3.500-4-6-8-11z" />, 24);
export const Gear = icon(<><path d="M4 7h10m4 0h2M4 17h2m4 0h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>, 24);
