export interface ImagePreviewProps {
  imageUrl: string;
  fileName: string;
  onClose?: (() => void) | undefined;
  hasPrevious?: boolean;
  hasNext?: boolean;
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
}

export interface ImageToolbarProps {
  error: boolean;
  scale: number;
  isSmallScreen: boolean;
  zoomIn: () => void;
  zoomOut: () => void;
  resetTransform: () => void;
  handleRotateLeft: () => void;
  handleRotateRight: () => void;
}
