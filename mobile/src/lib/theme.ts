/** Design tokens Chiron Track. */
export const colors = {
  background: '#F5F5F3',
  dark: '#0B0F14',
  card: '#FFFFFF',
  accent: '#B7E93B',
  text: '#111111',
  textMuted: '#8A8D90',
  border: '#E2E3E0',
  danger: '#D64545',
} as const;

export const spacing = (n: number) => n * 4;
export const radius = { sm: 8, md: 14, lg: 28 } as const;
