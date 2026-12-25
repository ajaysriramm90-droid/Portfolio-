/** Site palette, taken from the portrait: suit navy, shirt white, tie silver, plus one lacquer red. */
export type Color = readonly [number, number, number];

const linear = (hex: number): Color => {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [channel((hex >> 16) & 255), channel((hex >> 8) & 255), channel(hex & 255)];
};

export const INK = linear(0x18203a);
export const SUIT = linear(0x2b3857);
export const STEEL = linear(0x8391a6);
export const SILVER = linear(0xc3cad4);
export const WHITE = linear(0xf4f6f9);
export const LACQUER = linear(0xe23a1c);
