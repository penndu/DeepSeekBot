export type PlatformOS = 'ios' | 'android';

export const computerCanvas = { background: '#000000' } as const;

export const space = {
  x1: 2,
  x2: 4,
  x3: 8,
  x4: 12,
  x5: 16,
  x6: 24,
} as const;

export const statusChip = { height: 36, dot: 8 } as const;
export const presetChip = { height: 32 } as const;
export const groupUnavailable = { icon: 48 } as const;

export const materialSearch = { height: 56, lineHeight: 24 } as const;

export const splitButton = { initial: { width: 160, height: 40 } } as const;
export const searchAppBar = { recent: 8, anchor: 56 } as const;

export const materialMenu = {
  containerRadius: 16,
  outerItemRadius: 12,
  innerItemRadius: 4,
  groupPadding: 2,
  groupGap: 2,
  itemHeight: 44,
  horizontalPadding: 16,
  verticalPadding: 8,
  iconLabelGap: 12,
  iconSize: 20,
  width: 280,
  elevation: 3,
} as const;

export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 28,
  round: 9999,
} as const;

export const largeTextFallback = {
  minScale: 1.4,
  radius: radius.lg,
} as const;

export const alertOverlay = {
  maxHeightFraction: 0.5,
  headerClearance: { ios: 44, android: 64 },
  swipeStart: 12,
  swipeCommit: 48,
  swipeFlick: 800,
  spring: { duration: 400, dampingRatio: 0.8 },
} as const;

export const edge = {
  hairline: 1,
  focus: 2,
} as const;

export const sidebar = { inset: 8, radius: 44 } as const;
export const stateRing = {
  width: 2,
  inset: 3,
  segment: 0.26,
  period: 1300,
} as const;
export const callBubble = {
  avatarScale: 1.25,
  badge: 20,
  capsuleOverlap: 8,
  pulsePeriod: 1400,
  pulseGrowth: 0.35,
  maxTextScale: 1.4,
} as const;
export const rowGlyph = { size: 16, period: 900 } as const;
export const accountActionIcon = {
  slot: 28,
  signOutOpticalOffset: 1.5,
} as const;

export const sheetHandle = { width: 32, height: 4 } as const;
export const headerBarItem = { top: 0, margin: 16, size: 44, glyph: 20 } as const;
export const navigationBar = {
  height: 64,
  attachedHeight: 49,
  attachedIconCentre: 19,
  itemWidth: 80,
  radius: 20,
  indicatorWidth: 40,
  indicatorHeight: 32,
  indicatorRadius: radius.md,
  itemPadding: 6,
  symbolBox: 32,
  hitFill: '#00000001',
  shadow: {
    light: '0 2px 8px rgba(15, 17, 21, 0.06)',
    dark: '0 2px 8px rgba(0, 0, 0, 0.12)',
  },
} as const;
export const materialNavigationBar = {
  iconSize: 24,
  height: 80,
  margin: 0,
  indicatorWidth: 56,
  indicatorHeight: 32,
} as const;
export const floatingToolbar = {
  item: 56,
  gap: 8,
  height: 48,
  icon: 24,
  avatar: 32,
  margin: 8,
  padding: 4,
} as const;
export const pinnedTabIcon = { captureDelays: [300, 1500], attachedLift: 6 } as const;
export const materialIconButton = {
  target: 48,
  container: 40,
  iconSize: 24,
} as const;
export const fab = {
  size: 56,
  glyphMaxScale: 1.353,
  radius: 16,
  margin: 16,
  elevation: 6,
  menuItemHeight: 56,
  menuItemGap: 4,
  menuItemPadding: 24,
  menuIconGap: 8,
  menuCloseGap: 8,
  menuWidth: 320,
  menuSettle: 350,
} as const;
export const creationCard = {
  fadeDuration: 150,
  levelDuration: 180,
  contentReveal: 0.95,
} as const;
export const materialDrawer = {
  width: 360,
  scrimGutter: 56,
  addressMinScale: 0.6,
} as const;
export const overlaySidebar = {
  dim: { light: 'rgba(0, 0, 0, 0.2)', dark: 'rgba(0, 0, 0, 0.4)' },
  shadow: { radius: 16, opacity: { light: 0.12, dark: 0.4 } },
} as const;
export const loadingIndicator = {
  page: 48,
  control: 24,
  label: 20,
} as const;
export const materialButton = { icon: 18, iconGap: space.x3 } as const;
export const stepBar = { height: { ios: 52, android: 56 }, gap: space.x3 } as const;

export const creationAvatar = { size: 112, columns: 4, largeColumns: 3 } as const;
export const avatarEditor = {
  preview: 112,
  tile: 64,
  color: 40,
  columns: 3,
  largeColumns: 2,
} as const;
export const creationHeader = {
  avatar: 40,
  progressSpring: {
    mass: 1,
    stiffness: 50,
    damping: 2 * Math.sqrt(50),
    overshootClamping: true,
  },
} as const;
export const tabHeader = { gutter: space.x4 } as const;
export const chatList = {
  gutter: tabHeader.gutter,
} as const;
export const environmentTab = { widthRatio: 0.6 } as const;
export const tabLabel = { minimumFontScale: 0.6 } as const;
export const modalRail = { maxWidth: 360 } as const;
export const messageSheet = { textHeightRatio: 0.4 } as const;
export const pairingScan = { maxSize: 200, widthRatio: 0.5 } as const;

export const androidSettings = {
  radius: radius.xl,
  listRadius: radius.lg,
  innerRadius: radius.xs,
  segmentGap: 2,
  rowHeight: 56,
  supportingRowHeight: 72,
  inset: space.x5,
  vertical: space.x5,
  sectionGap: space.x4,
  switchWidth: 52,
  switchHeight: 48,
} as const;

export type TypeRole = { size: number; line: number };

export const conversationType = {
  name: { fontSize: 18, lineHeight: 24 },
  preview: { fontSize: 15, lineHeight: 20 },
} as const;

export const mailSubject = { fontSize: 20, lineHeight: 26 } as const;

export const rowFill = { flexGrow: 1, flexShrink: 1, flexBasis: 0 } as const;

export const TYPE_ROLES = [
  'meta',
  'label',
  'support',
  'body',
  'title',
  'pageTitle',
  'display',
] as const;
export type TypeRoleName = (typeof TYPE_ROLES)[number];

export const typeScale: Record<PlatformOS, Record<TypeRoleName, TypeRole>> = {
  ios: {
    meta: { size: 13, line: 18 },
    label: { size: 17, line: 22 },
    support: { size: 17, line: 22 },
    body: { size: 17, line: 22 },
    title: { size: 17, line: 22 },
    pageTitle: { size: 22, line: 28 },
    display: { size: 28, line: 34 },
  },
  android: {
    meta: { size: 12, line: 16 },
    label: { size: 14, line: 20 },
    support: { size: 14, line: 20 },
    body: { size: 16, line: 24 },
    title: { size: 16, line: 24 },
    pageTitle: { size: 22, line: 28 },
    display: { size: 24, line: 32 },
  },
};

export const weight: Record<PlatformOS, { regular: '400'; strong: '500' | '600' }> = {
  ios: { regular: '400', strong: '600' },
  android: { regular: '400', strong: '500' },
};

export const mono: Record<PlatformOS, string> = {
  ios: 'Menlo',
  android: 'monospace',
};

export const touch: Record<PlatformOS, number> = {
  ios: 44,
  android: 48,
};

export const glass = {
  tint: 72,
  blur: 24,
  saturate: 180,
} as const;

export const draftEditor = { aboveMax: '40%' } as const;

export const edgeFadeShape = { curve: 0.85, peak: 0.91 } as const;

export const edgeFade = {
  bottom: 24,
  stops: [
    { offset: 0, opacity: 0.8 },
    { offset: 0.5, opacity: 0.4 },
    { offset: 1, opacity: 0 },
  ],
  blur: ['cc', '59', '14', '00'],
  bar: ['ff', 'ff', 'ff', '00'],
  reach: 48,
  curve: 1.6,
  samples: 8,
} as const;

export const pointer = {
  fill: '#ffffff',
  rim: '#0f1115',
};

export const computerClickRipple = {
  left: '#60a5fa',
  right: '#fb923c',
  diameter: 40,
  duration: 300,
  startScale: 0.95,
  expansion: 0.65,
} as const;

export const motion = {
  drawer: 250,
  lift: 500,
} as const;

export type SpringSpeed = 'fast' | 'default' | 'slow';

export interface SpringPhysics {
  mass: number;
  stiffness: number;
  damping: number;
}

function swiftUI(duration: number, bounce: number): SpringPhysics {
  return {
    mass: 1,
    stiffness: ((2 * Math.PI) / duration) ** 2,
    damping: (4 * Math.PI * (1 - bounce)) / duration,
  };
}

function material(dampingRatio: number, stiffness: number): SpringPhysics {
  return { mass: 1, stiffness, damping: 2 * dampingRatio * Math.sqrt(stiffness) };
}

export const springs: Record<
  PlatformOS,
  Record<'spatial' | 'effects', Record<SpringSpeed, SpringPhysics>>
> = {
  ios: {
    spatial: { fast: swiftUI(0.35, 0.15), default: swiftUI(0.5, 0), slow: swiftUI(0.7, 0) },
    effects: { fast: swiftUI(0.2, 0), default: swiftUI(0.3, 0), slow: swiftUI(0.5, 0) },
  },
  android: {
    spatial: { fast: material(0.6, 800), default: material(0.8, 380), slow: material(0.8, 200) },
    effects: { fast: material(1, 3800), default: material(1, 1600), slow: material(1, 800) },
  },
};

export const morphSprings: Record<PlatformOS, SpringPhysics> = {
  ios: swiftUI(0.28, 0),
  android: material(1, 380),
};

export const decelerate: Record<PlatformOS, readonly [number, number, number, number]> = {
  ios: [0, 0, 0.58, 1],
  android: [0.05, 0.7, 0.1, 1],
};

export const popScale = { bubble: 0.92, badge: 0.9 } as const;

export const sendFly = {
  duration: 250,
  vertical: [0.199, 0.011, 0.279, 0.91],
  horizontal: [0.23, 1, 0.32, 1],
  settle: [0, 0, 0.58, 1],
} as const;

export const pullToCompose = { threshold: 40, stretch: 64 } as const;

export const doubleTap = { window: 300, emoji: '👍' } as const;

export const recentChats = { limit: 3 } as const;
export const tabMenu = { recent: 4 } as const;

export const workspaceStack = { max: 3, tile: 28, tileMaxScale: 2, overlap: 10, ring: 2 } as const;
export const cornerBadge = { maxTextScale: 1.2, materialLabel: 11, materialSize: 16 } as const;
export const environmentBadge = { size: 20, glyphRatio: 0.62 } as const;

export const swipeOpen = {
  start: 24,
  verticalFail: 8,
  commit: 64,
  flick: 500,
  dim: 0.4,
  settle: 400,
  edgeShadow: {
    light: '-4px 0 12px rgba(15, 17, 21, 0.12)',
    dark: '-4px 0 12px rgba(0, 0, 0, 0.45)',
  },
} as const;

export const swipeReply = {
  start: 12,
  verticalFail: 10,
  backFail: 8,
  commit: 56,
  reach: 72,
  icon: 28,
  bar: 3,
} as const;

export const replyQuote = { tint: 0.13 } as const;

export const replyThumb = { size: 32 } as const;

export const mediaBubble = {
  maxWidth: 280,
  widthRatio: 0.72,
  gap: 0,
  more: '#0000008c',
  ink: '#ffffff',
} as const;

export const fileTile = {
  size: 40,
  radius: 10,
  ink: '#ffffff',
  fill: {
    pdf: '#d93d42',
    sheet: '#24804a',
    doc: '#3358d4',
    slides: '#c4510d',
    archive: '#7d45b8',
    media: '#c2368f',
    code: '#0b68b5',
    other: '#62616b',
  },
} as const;

export const voiceRow = { play: 36, wave: 24, bar: 3, unplayed: 0.3 } as const;

export const tabChrome = {
  hideDuration: 200,
  pillHold: 700,
  pillFade: 160,
} as const;

export const markdownTable = {
  minColumnWidth: 96,
  maxColumnWidth: 280,
} as const;

export const streamReveal = {
  surfaceDuration: 120,
  duration: 180,
  stagger: 72,
  maxGlyphs: 48,
  maxFreshSpans: 8,
} as const;

export const lift = 0.96;

export const tabMotion = {
  inactiveIconScale: 0.72,
} as const;

export const scrollChrome = { threshold: 12, top: 2 } as const;

export const swipeRow = {
  actionWidth: 80,
  start: 12,
  verticalFail: 12,
  fullRatio: 0.55,
  resistance: 0.2,
  flick: 1200,
} as const;

export const undoBar = { duration: 5000 } as const;

export const progressFeedback = { minimum: 600 } as const;

export const snackbar = { minHeight: 64, attempts: 20, retry: 50 } as const;

export const PRESS_TINT = 0.12;

export const glassPress = { dim: 0.6, gap: space.x2 } as const;

export const scrim = {
  light: 0.32,
  dark: 0.6,
} as const;

export const marketplaceDiscovery = { featuredTopics: 6 } as const;

export const marketplaceArt = {
  aspectRatio: 3,
  cardAvatar: 56,
  profileAvatar: 88,
  avatarEdge: 3,
  cardOverlap: 20,
  profileOverlap: 32,
  menuWidth: 360,
} as const;

export const marketplaceHome = {
  compactRows: 3,
  heroCover: 168,
  posterWidth: 168,
  posterAspect: 2 / 3,
  posterAvatar: 40,
  compactAvatar: 48,
  coverAvatar: 28,
  heroAvatar: 32,
  articleAvatar: 36,
  articleCover: 200,
  gridColumns: 2,
  gridCoverAspect: 1,
  dateMark: 48,
} as const;

export const profileShell = {
  avatar: 72,
  avatarEdge: 3,
  bannerAspect: 3,
  overlap: 28,
  chipOverlap: 12,
} as const;

export const channelMedia = {
  columns: 3,
  gap: space.x1,
  typeTile: 44,
} as const;

export const memoryDiff = {
  bar: 4,
  gutter: 40,
  addFill: '1f',
  removeFill: '1a',
  markFill: '4d',
} as const;

export const memoryGrid = {
  columns: 3,
  wideColumns: 5,
  largeColumns: 2,
  wide: 600,
  icon: 28,
  gap: space.x3,
} as const;

export const signInBrand = {
  height: 50,
  mark: 20,
  apple: {
    light: { fill: '#000000', label: '#ffffff', edge: '#000000' },
    dark: { fill: '#ffffff', label: '#000000', edge: '#ffffff' },
  },
  google: {
    light: { fill: '#ffffff', label: '#1f1f1f', edge: '#747775' },
    dark: { fill: '#131314', label: '#e3e3e3', edge: '#8e918f' },
  },
  googleMark: { red: '#ea4335', blue: '#4285f4', yellow: '#fbbc05', green: '#34a853' },
  appIcon: 64,
} as const;

export const logoTile = '#ffffff';

export const qrCode = { ink: '#000000', paper: '#ffffff' } as const;
