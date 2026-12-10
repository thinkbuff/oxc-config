const CHECKERBOARD = 'repeating-conic-gradient(#d4d4d4 0% 25%, #ffffff 0% 50%) 0 0 / 8px 8px';

interface SwatchProps {
  /**
   * The fill preview — any CSS background value: solid color, gradient, or image.
   */
  fill?: string;
  /**
   * `default` is 14px, `small` is 12px.
   */
  size?: 'default' | 'small';
  /**
   * `opacity` renders solid on the left half and ~24% alpha on the right.
   */
  type?: 'fill' | 'opacity';
}

/**
 * A fill preview chit — solid color, gradient, or image — over a checkerboard.
 */
function Swatch({ fill, size = 'default', type = 'fill' }: SwatchProps) {
  const isSmall = size === 'small';

  return (
    <span aria-hidden="true" data-size={isSmall ? 'sm' : 'md'} style={{ background: CHECKERBOARD }}>
      {type === 'opacity' ? <span style={fill ? { background: fill } : undefined} /> : null}
    </span>
  );
}

Swatch.displayName = 'Swatch';

export { Swatch };
export type { SwatchProps };
