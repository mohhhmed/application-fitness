/** Design tokens Chiron Track. */
export const colors = {
  background: '#F5F5F3',
  dark: '#0B0F14',
  card: '#FFFFFF',
  accent: '#B7E93B',
  text: '#111111',
  textMuted: '#6B6E72', // contraste 4,5:1 minimum sur le fond clair
  textMutedOnDark: '#A3A9B0', // idem sur le fond sombre
  border: '#E2E3E0',
  danger: '#D64545',
} as const;

export const spacing = (n: number) => n * 4;
export const radius = { sm: 8, md: 14, lg: 28 } as const;
