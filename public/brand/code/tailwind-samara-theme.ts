// Merge into your Tailwind theme.extend object.
export const samaraTheme = {
  colors: {
    samara: {
      bg: '#F6F2E9',
      surface: '#FFFFFF',
      surface2: '#FAF7F1',
      primary: '#2D5A3D',
      primaryHover: '#20442E',
      ink: '#1F1D1A',
      muted: '#69635B',
      border: '#DED6C9',
      confirmed: '#2D6A46',
      pending: '#C2762C',
      danger: '#B43A3A',
      checkedIn: '#315F8C',
      checkedOut: '#6B6B68',
    },
  },
  fontFamily: {
    display: ['Fraunces', 'Georgia', 'serif'],
    sans: ['Inter', 'system-ui', 'sans-serif'],
  },
} as const;
