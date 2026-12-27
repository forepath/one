/**
 * Dotted world map: land cells of a hexagonal grid over an equirectangular projection. Derived from the public domain
 * Natural Earth data set (1:110m land). Rows are separated by `|`, runs by a space; a run is `<first column>-<length>`
 * in base 36.
 */
export const WORLD_MAP = {
  width: 1000,
  height: 372,
  /** Latitude of the upper edge; longitudes run from -180 to 180. */
  latTop: 78,
  step: 8.2,
  rows: 'k-1 r-3 v-3 11-h 2b-1 2n-4|i-3 o-1 q-4 w-2 15-c 27-1 2g-d 2u-1 30-1|7-2 l-5 s-2 v-6 18-8 1x-2 2c-v|0-1 5-i o-9 y-1 10-3 16-7 1t-9 23-1 25-8 2e-z|2-1 5-q w-1 y-5 17-4 1h-3 1t-3 1x-5 23-1b|4-p x-3 18-2 1q-4 1w-1g|7-2 e-f y-4 13-1 1r-1 1t-2 1x-14 37-1|6-1 g-f y-6 1n-1 1r-2 1w-13 35-2|h-g y-8 1m-3 1r-1a 36-1|h-l 15-1 1p-1b|j-k 1o-1c 31-1|i-j 12-1 1o-3 1s-1 1u-4 22-2 26-s 30-1|j-i 1m-3 1u-1 1w-3 20-2 23-3 27-q 30-1|j-f 1l-3 1t-1 1w-9 27-l 2v-1|k-f 1n-6 1x-1 21-s 2w-1 2y-3|l-c 1l-9 1v-1 20-u|n-6 u-1 x-1 1m-j 26-o|m-6 1k-g 21-4 28-l|p-3 1k-h 22-7 2c-h|p-3 u-1 y-1 1j-i 22-6 2d-5 2k-5|r-4 1j-j 23-5 2e-3 2l-4|t-3 1j-j 23-2 2e-2 2m-3 2t-1|w-1 10-1 1k-k 2f-1 2m-1 2o-2 2u-2|w-1 y-6 1k-m|z-8 1m-3 1r-f 2n-1 2s-1|y-9 1s-c 2n-1 2q-2|y-a 1s-b 2n-1 2q-3|x-e 1s-a 2n-1 2q-2 2t-1 2v-6|x-g 1t-9 2y-1 30-3 35-1|y-f 1t-9 30-1 32-1|z-d 1u-9|z-c 1t-9 24-2 2v-3 30-2|11-b 1t-9 24-2 2u-8|11-a 1t-7 23-2 2s-b 38-1|11-9 1u-7 24-1 2r-d|10-8 1u-6 2r-d|11-7 1v-4 2s-d|10-7 1v-3 2s-3 2y-6|10-6 30-4|10-5 3c-1|10-3 32-1 3b-1|z-3 39-2|10-3|z-2|10-2',
} as const;
