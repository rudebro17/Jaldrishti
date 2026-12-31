/**
 * Moving average filter per CONTRACT Section 2:
 * 5-sample moving average over valid samples; buffer clears on fault.
 */

export class MovingAverage {
  private readonly windowSize: number;
  private readonly validator: (value: unknown) => value is number;
  private buffer: number[] = [];

  constructor(
    windowSize = 5,
    validator: (value: unknown) => value is number = (v): v is number =>
      typeof v === 'number' && Number.isFinite(v),
  ) {
    if (!Number.isInteger(windowSize) || windowSize < 1) {
      throw new RangeError('windowSize must be a positive integer');
    }
    this.windowSize = windowSize;
    this.validator = validator;
  }

  /**
   * Push a raw sample.
   * - If valid: appends to buffer (evicting oldest beyond windowSize) and returns the mean.
   * - If invalid (null, NaN, out-of-range, etc.): clears the buffer (fault) and returns null.
   */
  push(sample: unknown): number | null {
    if (!this.validator(sample)) {
      this.clear();
      return null;
    }

    this.buffer.push(sample);
    if (this.buffer.length > this.windowSize) {
      this.buffer.shift();
    }

    return this.current();
  }

  /** Return the current mean of buffered valid samples, or null if empty. */
  current(): number | null {
    if (this.buffer.length === 0) {
      return null;
    }
    const sum = this.buffer.reduce((acc, v) => acc + v, 0);
    return sum / this.buffer.length;
  }

  /** Number of valid samples currently in the buffer. */
  get length(): number {
    return this.buffer.length;
  }

  /** Clear the buffer (e.g. on sensor fault). */
  clear(): void {
    this.buffer = [];
  }
}

/**
 * Convenience stateless helper: compute moving average over an array of raw readings,
 * ignoring invalid values and clearing the buffer on fault.
 * Returns the final smoothed value (or null if the buffer is empty).
 */
export function computeMovingAverage(
  samples: readonly unknown[],
  windowSize = 5,
  validator?: (value: unknown) => value is number,
): number | null {
  const ma = new MovingAverage(windowSize, validator);
  let last: number | null = null;
  for (const s of samples) {
    last = ma.push(s);
  }
  return last;
}
