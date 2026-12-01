export const isPositive = (value: number): boolean => value > 0 && Number.isFinite(value);

export const isAtLeast = (value: number, minimum: number): boolean =>
  value >= minimum && Number.isFinite(value);

export const isNonNegative = (value: number): boolean => isAtLeast(value, 0);

export const isShare = (value: number): boolean => isNonNegative(value) && value <= 1;

export const isWholeCount = (value: number): boolean => Number.isInteger(value) && value >= 0;
