// A field of ASCII poppies behind the website, on wide screens, which sways in the wind.
// The app's page and the other pages in this folder load it. The blooms are like those in targets/widget/PoppyArt.swift.
(() => {
  const ORANGE = '#FA8205', GREEN = '#4DB012'; // as in src/theme.ts
  const COLUMN = 640; // px, as in src/theme.ts
  const BEHIND_TEXT = 0.24, AT_THE_SIDES = 0.75; // opacity
  const FONT = 14, LINE = 17; // px
  const FRAME_MS = 80;
  const TOP_ROWS = 9; // for the bar and the tallest bloom, because the bar's blur would cut it off
  const BLOOMS = [
    [" .@@@.  .@. ", "@@@@@@.@@@", "'@@@@@@@@'", "  '%@@%'"],
    [" .@@@.  .@@.", "@@@@@@@.@@@@@", "'@@@%:::%@@@'", "  '@@@@@@@'"],
    [".@.@.", "@@@@@", "'@@@'"],
    [".@.@.", "@@@@@", "'@@@'"],
    [" .@@.", "@@@@@.", "'@@@@'", "  '@'"],
    [".@@.", "@@@@", "'@@'"],
    ["0", "0"], // buds
    ["0"],
  ];

  const wide = matchMedia('(min-width: 1100px)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  canvas.ariaHidden = 'true';
  // In front of the page's gradient, which has the same z-index.
  canvas.style.cssText = 'position: fixed; top: 0; left: 0; z-index: -1; margin: 0; pointer-events: none';
  // A panel behind the text, which blurs and slightly shades the field. It starts below the bar, which has its own blur.
  const panel = document.createElement('div');
  panel.style.cssText = `position: fixed; top: 64px; bottom: 0; left: 50%; width: ${COLUMN + 40}px; z-index: -1;
    margin: 0 0 0 ${-(COLUMN + 40) / 2}px; pointer-events: none; border-radius: 14px 14px 0 0;
    background: #002B362E; box-shadow: 0 2px 10px #00141AB3;
    -webkit-backdrop-filter: blur(2.5px); backdrop-filter: blur(2.5px)`;
  document.body.prepend(canvas, panel);
  const ctx = canvas.getContext('2d');
  let width, height, cell, cols, rows, plants;

  function plant() {
    width = innerWidth;
    height = innerHeight;
    const density = devicePixelRatio || 1;
    canvas.width = width * density;
    canvas.height = height * density;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.scale(density, density);
    ctx.font = `${FONT}px RobotoMono, monospace`;
    ctx.textBaseline = 'top';
    cell = ctx.measureText('0').width;
    cols = Math.ceil(width / cell);
    rows = Math.ceil(height / LINE);
    // Always the same numbers, so that the field stays the same when the window changes.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    plants = [];
    for (let x = -4; x < cols + 4; x += 2 + random() * 2) {
      plants.push({
        x,
        tall: Math.round(4 + Math.max(0, rows - 4 - TOP_ROWS) * random()),
        bloom: BLOOMS[Math.floor(random() * BLOOMS.length)],
        lean: (random() - 0.5) * 12,
        bend: 1 + random() * 2.5,
        phase: random() * 2 * Math.PI,
      });
    }
    plants.sort((a, b) => b.tall - a.tall); // the short ones in front
  }

  function draw(seconds) {
    const chars = new Array(cols * rows);
    const petals = new Uint8Array(cols * rows);
    const put = (x, y, char, petal) => {
      if (x < 0 || x >= cols || y < 0 || y >= rows) return;
      const i = y * cols + x;
      const crosses = !petal && !petals[i] && chars[i] && chars[i] !== char;
      chars[i] = crosses ? 'X' : char;
      petals[i] = petal ? 1 : 0;
    };
    for (const { x, tall, bloom, lean, bend, phase } of plants) {
      const wind = Math.sin(seconds * 0.45 - x * 0.05) + 0.45 * Math.sin(seconds * 0.85 - x * 0.09 + phase);
      const stem = (row) => {
        const up = row / rows;
        return Math.round(x + lean * up + bend * Math.sin(up * 7 + phase) + wind * 5 * up ** 1.5);
      };
      for (let row = 0; row < tall; row++) {
        const step = stem(row + 1) - stem(row);
        put(stem(row), rows - 1 - row, step > 0 ? '/' : step < 0 ? '\\' : '|', false);
      }
      const left = stem(tall) - (Math.max(...bloom.map((line) => line.length)) >> 1);
      bloom.forEach((line, j) =>
        [...line].forEach((char, i) => {
          if (char !== ' ') put(left + i, rows - tall - bloom.length + j, char, char !== '0');
        }),
      );
    }
    ctx.clearRect(0, 0, width, height);
    for (let x = 0; x < cols; x++) {
      const outside = (Math.abs(x * cell - width / 2) - COLUMN / 2) / 130;
      ctx.globalAlpha = BEHIND_TEXT + (AT_THE_SIDES - BEHIND_TEXT) * Math.min(1, Math.max(0, outside));
      for (let y = 0; y < rows; y++) {
        const i = y * cols + x;
        if (!chars[i]) continue;
        ctx.fillStyle = petals[i] ? ORANGE : GREEN;
        ctx.fillText(chars[i], x * cell, y * LINE);
      }
    }
  }

  let request;
  let last = 0;
  function frame(time) {
    request = requestAnimationFrame(frame);
    if (time - last < FRAME_MS) return;
    last = time;
    draw(time / 1000);
  }

  function start() {
    cancelAnimationFrame(request);
    canvas.hidden = panel.hidden = !wide.matches;
    if (!wide.matches) return;
    plant();
    draw(last / 1000);
    if (!still.matches) request = requestAnimationFrame(frame);
  }

  addEventListener('resize', start);
  still.addEventListener('change', start);
  document.fonts.addEventListener('loadingdone', start); // the characters' width changes
  start();
})();
