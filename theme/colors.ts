/**
 * FamLink Global Color Palette (Warm Cozy Family Theme)
 * 피그마 기반의 따뜻하고 편안한 감성 패밀리 디자인 시스템 토큰 (Single Source of Truth)
 */
export const colors = {
  // Brand Primary (Warm Coral & Peach)
  primary: '#FF6B47',             // 장식, 아이콘, 프로그레스 바, 소프트 브랜드 포인트
  primaryText: '#C2410C',         // WCAG AA 고대비 강조 텍스트 (5.18:1 on #FFFFFF)
  primaryCta: '#C2410C',          // WCAG AA 고대비 핵심 CTA 버튼 배경 (5.18:1 with #FFFFFF)
  primaryLight: '#FFF5F2',
  primaryDark: '#C2410C',
  primaryBorder: '#FFE8E0',
  primaryAccentBorder: '#FED7AA',
  brandCoral: '#FF6B47',
  brandPeach: '#FFF5F2',

  // Secondary & Accents (Petmong Periwinkle & Sky)
  secondary: '#7C3AED',
  secondaryLight: '#EDE9FE',
  secondaryDark: '#6D28D9',
  secondaryBorder: '#DDD6FE',
  petmongPurple: '#7C3AED',
  petmongPurpleLight: '#EDE9FE',

  // Functional Status Colors
  success: '#10B981',
  successBright: '#2ECC71',
  successLight: '#ECFDF5',
  successBorder: '#A7F3D0',

  warning: '#F59E0B',
  warningLight: '#FFFBEB',
  warningBorder: '#FDE68A',

  danger: '#EF4444',
  dangerLight: '#FEF2F2',
  dangerBorder: '#FECACA',

  point: '#F59E0B',
  pointLight: '#FFF9E6',
  pointDark: '#D97706',
  pointBorder: '#FDE68A',

  // Neutrals & Surfaces (Warm Linen & Stone)
  background: '#FAF8F3', // Figma Warm Ivory Canvas
  card: '#FFFFFF',
  cardWarm: '#FFFDF9',
  surface: '#FFFFFF',
  inputBg: '#FAF8F3',
  divider: '#F5F0E8',
  border: '#F5F0E8',
  borderLight: '#FAF5ED',
  borderDark: '#E8E0D0',

  // Warm Stone Text Hierarchy (WCAG AA 4.5:1+ 준수)
  text: {
    primary: '#1C1917',   // Stone 900 (17.7:1 on #FFFFFF)
    secondary: '#57534E', // Stone 600 (7.63:1 on #FFFFFF)
    muted: '#57534E',     // Stone 600 (WCAG AA 보강, 기존 #A8A29E 대체)
    subtle: '#78716C',    // Stone 500 (4.74:1 on #FFFFFF)
    light: '#D6D3D1',     // Stone 300 (비활성 보더/구분선 전용)
    inverse: '#FFFFFF',
  },

  // Overlays
  overlay: 'rgba(28, 25, 23, 0.45)',
  overlayDark: 'rgba(28, 25, 23, 0.65)',
  overlayLight: 'rgba(250, 248, 243, 0.92)',
} as const;

export type ThemeColors = typeof colors;

export default colors;
