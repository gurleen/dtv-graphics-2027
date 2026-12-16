/**
 * How wide a line of text sets in Zuume, for a bind that must share a slider's room among its lines before Rive lays
 * them out. The numbers are the fonts' own advance widths, in thousandths of the size; zuume.test.ts reads them back
 * out of the TTFs.
 */

export const CHARACTERS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ·’‘“”–—';

export const ADVANCES = {
  bold: [
    141, 179, 294, 417, 356, 494, 394, 151, 205, 205, 232, 392, 166, 210, 166, 205, 373, 236, 369, 369, 355, 371, 375, 316, 371, 375, 166, 166,
    312, 392, 312, 347, 470, 370, 377, 377, 381, 284, 281, 379, 385, 183, 243, 387, 268, 593, 417, 378, 368, 378, 377, 363, 288, 381, 367, 611,
    371, 357, 301, 163, 161, 161, 302, 302, 310, 622,
  ],
  regular: [
    159, 177, 246, 397, 356, 503, 392, 135, 211, 211, 233, 424, 144, 248, 144, 194, 383, 227, 371, 379, 332, 375, 384, 307, 381, 384, 144, 144,
    344, 424, 344, 337, 486, 354, 386, 387, 394, 306, 300, 391, 398, 179, 242, 373, 277, 547, 431, 390, 370, 390, 380, 363, 288, 394, 359, 603,
    351, 339, 309, 145, 141, 141, 250, 250, 348, 646,
  ],
} as const;
export type Weight = keyof typeof ADVANCES;

/** For a character outside the table: wider than most, so a line is not taken for shorter than it is. */
const OTHER = 480;
/** The letter spacing every slider sets its text with, in pixels. */
const SPACING = 0.5;

/** The width of `text` as it airs, in capitals. An accented letter is as wide as the plain one. */
export const textWidth = (text: string, size: number, weight: Weight = 'bold'): number =>
  [...text.toUpperCase().normalize('NFD').replace(/\p{M}/gu, '')].reduce((width, character) => {
    const index = CHARACTERS.indexOf(character);
    return width + ((index < 0 ? OTHER : ADVANCES[weight][index]!) / 1000) * size + SPACING;
  }, 0);
