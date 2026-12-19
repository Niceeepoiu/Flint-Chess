import React from 'react';

interface FlintLogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Geometric Flint + Chess crest mark:
 * Combines a knapped flint stone bevel with an abstract faceted knight/crown silhouette.
 */
export const FlintLogoMark: React.FC<FlintLogoMarkProps> = ({
  size = 28,
  className = '',
}) => (
  <span
    className={`flint-brand-badge ${className}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg
      width={Math.round(size * 0.68)}
      height={Math.round(size * 0.68)}
      viewBox="0 0 24 24"
      fill="none"
      shapeRendering="geometricPrecision"
    >
      {/* Left sunlit flint facet / abstract chess piece spire */}
      <path d="M12 2L5 9.2L7.4 17H12V2Z" fill="currentColor" />
      {/* Right shadowed flint bevel / knight-crown notch */}
      <path
        d="M12 2L17.4 7.4L14.3 10.6L19 12.2L16.6 17H12V2Z"
        fill="currentColor"
        fillOpacity="0.72"
      />
      {/* Grounded rook-style plinth base */}
      <path d="M5.5 19H18.5L17.2 21.6H6.8L5.5 19Z" fill="currentColor" />
    </svg>
  </span>
);
