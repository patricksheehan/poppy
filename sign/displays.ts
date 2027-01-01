import type { Frame } from './render.ts';
import type { SignConfig } from './source.ts';

export type Display = (frame: Frame) => void;

/** Draws the panel in a terminal, two pixels per character. */
export function toAnsi({ width, height, pixels }: Frame): string {
  const rgb = (c: number) => `${c >> 16};${(c >> 8) & 255};${c & 255}`;
  let out = '';
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x++) {
      const top = pixels[y * width + x];
      const bottom = pixels[(y + 1) * width + x] ?? 0;
      out += `\x1b[38;2;${rgb(top)};48;2;${rgb(bottom)}m▀`;
    }
    out += '\x1b[0m\n';
  }
  return out;
}

export async function openMatrix(panel: SignConfig['panel'] = {}): Promise<Display> {
  // Loaded on demand: it only builds on a Raspberry Pi.
  const name = 'rpi-led-matrix';
  let lib: any;
  try {
    lib = await import(name);
  } catch (e) {
    throw new Error(
      `Could not load the LED driver. On the Pi, run "npm install --prefix sign". ` +
        `To try it without a panel, add --preview. (${(e as Error).message})`,
    );
  }
  const { LedMatrix } = lib;
  const day = panel.brightness ?? 50;
  const matrix = new LedMatrix(
    {
      ...LedMatrix.defaultMatrixOptions(),
      rows: panel.rows ?? 32,
      cols: panel.cols ?? 64,
      chainLength: panel.chain ?? 1,
      brightness: day,
      ...(panel.stacked && { pixelMapperConfig: 'U-mapper' }),
      hardwareMapping: panel.wiring ?? 'adafruit-hat',
    },
    { ...LedMatrix.defaultRuntimeOptions(), gpioSlowdown: panel.gpioSlowdown ?? 2 },
  );
  return ({ width, pixels }) => {
    const hour = new Date().getHours();
    matrix.brightness(hour >= 21 || hour < 7 ? (panel.nightBrightness ?? day) : day);
    matrix.clear();
    pixels.forEach((color, i) => {
      if (color) matrix.fgColor(color).setPixel(i % width, Math.floor(i / width));
    });
    matrix.sync();
  };
}
