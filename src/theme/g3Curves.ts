export interface G3CurveConfig {
  radius: number;
  smoothness?: number;
}

export function g3BorderRadius({ radius, smoothness = 0.6 }: G3CurveConfig): string {
  return `${Math.round(radius * (1 + smoothness * 0.6))}px`;
}

export const G3_PRESETS = {
  fileListItem: { radius: 14, smoothness: 0.8 },
  fileListContainer: { radius: 20, smoothness: 0.8 },
  card: { radius: 20, smoothness: 0.5 },
  button: { radius: 24, smoothness: 0.8 },
  dialog: { radius: 28, smoothness: 0.4 },
  image: { radius: 16, smoothness: 0.6 },
  breadcrumb: { radius: 28, smoothness: 1.0 },
  breadcrumbItem: { radius: 28, smoothness: 1.0 },
  tooltip: { radius: 16, smoothness: 0.5 },
  skeletonLine: { radius: 8, smoothness: 0.8 },
} as const satisfies Record<string, G3CurveConfig>;

const responsiveContainerRadius = (isSmallScreen: boolean): string =>
  g3BorderRadius({ radius: isSmallScreen ? 16 : 20, smoothness: 0.8 });

export const responsiveG3Styles = {
  fileListContainer: responsiveContainerRadius,
  readmeContainer: responsiveContainerRadius,
};
