function makeCoffeeRain() {
  const element = document.createElement("div");
  element.className = "coffee-rain";
  element.setAttribute("aria-hidden", "true");

  const paper = document.createElement("canvas");
  paper.className = "coffee-rain-paper";
  const impacts = document.createElement("canvas");
  impacts.className = "coffee-rain-impacts";
  const stains = paper.getContext("2d");
  const spreading = impacts.getContext("2d");
  if (!stains || !spreading) return null;

  const ink = getComputedStyle(document.documentElement).getPropertyValue("--paper-coffee-ink").trim();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const splashSprites = Array.from({ length: 8 }, (_, index) => paintCoffeeSplash(ink, index));
  // The central pool fills about two-fifths of the sprite. The rest holds the scattered drops.
  const splashScale = 4.6;
  const coverageSize = 36;
  const wetCells = new Uint8Array(coverageSize ** 2);
  const soakedCoverage = 0.94;
  let wetCount = 0;
  let darkening = false;
  const drops = [];
  let frame = 0;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;

  function resize() {
    const bounds = paper.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(bounds.width));
    const nextHeight = Math.max(1, Math.round(bounds.height));
    const nextRatio = Math.min(devicePixelRatio || 1, 1.5);
    if (nextWidth === width && nextHeight === height && nextRatio === pixelRatio) return;

    const previous = document.createElement("canvas");
    previous.width = paper.width;
    previous.height = paper.height;
    if (width) previous.getContext("2d").drawImage(paper, 0, 0);

    width = nextWidth;
    height = nextHeight;
    pixelRatio = nextRatio;
    for (const [canvas, context] of [[paper, stains], [impacts, spreading]]) {
      canvas.width = Math.ceil(width * pixelRatio);
      canvas.height = Math.ceil(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }
    stains.drawImage(previous, 0, 0, width, height);
  }

  function stain(drop, radius) {
    const x = drop.x * width;
    const y = drop.y * height;
    const size = radius * splashScale;
    const sprite = splashSprites[drop.pattern];
    stains.globalAlpha = 0.88;
    stains.drawImage(sprite, x - size / 2, y - size / 2, size, size);

    // Sample the paper independently of resolution and count each covered area once.
    const horizontal = radius * 0.84 / width;
    const vertical = radius * 0.84 / height;
    const left = Math.max(0, Math.floor((drop.x - horizontal) * coverageSize));
    const right = Math.min(coverageSize - 1, Math.floor((drop.x + horizontal) * coverageSize));
    const top = Math.max(0, Math.floor((drop.y - vertical) * coverageSize));
    const bottom = Math.min(coverageSize - 1, Math.floor((drop.y + vertical) * coverageSize));
    for (let row = top; row <= bottom; row++) {
      const dy = ((row + 0.5) / coverageSize - drop.y) / vertical;
      for (let column = left; column <= right; column++) {
        const index = row * coverageSize + column;
        const dx = ((column + 0.5) / coverageSize - drop.x) / horizontal;
        if (wetCells[index] || dx ** 2 + dy ** 2 > 1) continue;
        wetCells[index] = 1;
        wetCount++;
      }
    }
  }

  function drawImpact(drop, x, y, radius, progress) {
    const spread = 1 - 0.7 * (1 - progress) ** 3;
    const size = radius * splashScale * spread;
    spreading.globalAlpha = 0.88 * Math.min(1, progress * 9);
    spreading.drawImage(splashSprites[drop.pattern], x - size / 2, y - size / 2, size, size);
  }

  function shadeWetPaper() {
    const startCoverage = 0.48;
    const wetness = Math.max(0, Math.min(1, (wetCount / wetCells.length - startCoverage) / (soakedCoverage - startCoverage)));
    document.body.style.setProperty("--coffee-paper-shade", (0.96 * wetness ** 0.8).toFixed(3));
  }

  function beginDarkening() {
    darkening = true;
    shadeWetPaper();
  }

  function animate(now) {
    frame = 0;
    spreading.clearRect(0, 0, width, height);
    const soakTime = 155;
    const spreadOnPaper = !reducedMotion.matches;
    const paperScale = Math.sqrt(width * height);
    const completed = [];
    const previousWetCount = wetCount;
    let pending = 0;
    for (const drop of drops) {
      const elapsed = now - drop.start;
      if (elapsed < 0) {
        drops[pending++] = drop;
        continue;
      }

      const radius = drop.radius * paperScale;
      if (!spreadOnPaper || !drop.spread || elapsed >= soakTime) {
        stain(drop, radius);
        if (--drop.burst.remaining === 0 && drop.burst.onFinished) completed.push(drop.burst.onFinished);
        continue;
      }

      drops[pending++] = drop;
      drawImpact(drop, drop.x * width, drop.y * height, radius, elapsed / soakTime);
    }
    drops.length = pending;
    if (darkening && wetCount !== previousWetCount) shadeWetPaper();
    if (pending) frame = requestAnimationFrame(animate);
    completed.forEach((callback) => callback());
  }

  function addBurst(count, heavy = false, onFinished) {
    const burst = { remaining: count, onFinished };
    const now = performance.now();
    const early = count < 18;
    const stagger = heavy ? 580 : Math.min(310, 80 + count * 2);
    for (let index = 0; index < count; index++) {
      const y = early ? 0.2 + Math.random() * 0.38 : Math.random();
      drops.push({
        x: (index + Math.random()) / count,
        y,
        radius: (0.007 + Math.random() ** 1.75 * 0.015) * (heavy ? 1.32 : 1),
        start: now + (index ? Math.random() * stagger : 0),
        pattern: Math.floor(Math.random() * splashSprites.length),
        spread: !heavy || index % 12 === 0,
        burst
      });
    }
    if (!frame) frame = requestAnimationFrame(animate);
  }

  function destroy() {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", resize);
    document.body.style.removeProperty("--coffee-paper-shade");
    element.remove();
  }

  element.append(paper, impacts);
  document.body.append(element);
  resize();
  window.addEventListener("resize", resize);
  return { element, addBurst, beginDarkening, isSoaked: () => wetCount / wetCells.length >= soakedCoverage, destroy };
}

function paintCoffeeSplash(ink, pattern) {
  const sprite = document.createElement("canvas");
  const size = 176;
  sprite.width = sprite.height = size;
  const context = sprite.getContext("2d");
  const pixels = context.createImageData(size, size);
  const center = size / 2;
  const phase = pattern * 2.4;
  const arms = Array.from({ length: 4 + pattern % 3 }, (_, index) => ({
    angle: phase + index * 1.23 + (Math.random() - 0.5) * 0.6,
    length: 5 + Math.random() * 10,
    start: 0.92 + Math.random() * 0.065
  }));
  const pools = Array.from({ length: 6 }, () => ({
    x: (Math.random() - 0.5) * 68,
    y: (Math.random() - 0.5) * 68,
    spread: 45 + Math.random() * 150,
    strength: -0.12 + Math.random() * 0.31
  }));

  // Uneven pooling, fine paper grain, and a thin deposit at the drying edge.
  for (let y = center - 62; y < center + 62; y++) {
    for (let x = center - 62; x < center + 62; x++) {
      const dx = x - center;
      const dy = (y - center) * (1.04 + 0.14 * Math.sin(phase));
      const distance = Math.hypot(dx, dy);
      if (distance > 60) continue;
      const angle = Math.atan2(dy, dx);
      let reach = 0;
      for (const arm of arms) {
        const width = Math.max(0, (Math.cos(angle - arm.angle) - arm.start) / (1 - arm.start));
        reach = Math.max(reach, arm.length * width ** 2);
      }
      const edge = 34 + 3 * Math.sin(3 * angle - phase) + 2.8 * Math.sin(9 * angle + phase)
        + reach + 1.5 * Math.sin(17 * angle - phase) + 0.8 * Math.sin(37 * angle + phase);
      const inside = edge - distance;
      if (inside <= -1) continue;

      const feather = Math.min(1, (inside + 1) / 2.6);
      const rim = 0.19 * Math.exp(-((inside - 1.4) ** 2) / 5);
      let pigment = 0.29 + 0.15 * Math.exp(-(distance ** 2) / 500);
      for (const pool of pools) {
        const offset = (dx - pool.x) ** 2 + (dy - pool.y) ** 2;
        pigment += pool.strength * Math.exp(-offset / pool.spread);
      }
      const grain = 0.7 + Math.random() * 0.49;
      pixels.data[(y * size + x) * 4 + 3] = 255 * feather * grain * (pigment + rim);
    }
  }

  context.putImageData(pixels, 0, 0);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = ink;
  context.fillRect(0, 0, size, size);
  context.globalCompositeOperation = "source-over";

  // Some flecks stay close to the pool while lighter streaks travel farther outward.
  const fleckCount = 9 + pattern % 5;
  for (let index = 0; index < fleckCount; index++) {
    const angle = phase + index * 2.4 + (Math.random() - 0.5) * 0.8;
    const distance = 45 + Math.random() * 31;
    const large = index % 3 === 0;
    const length = (large ? 4 : 1.5) + Math.random() ** 1.6 * 5;
    const width = (large ? 1.6 : 0.7) + Math.random() * 2.2;
    context.save();
    context.translate(center + Math.cos(angle) * distance, center + Math.sin(angle) * distance);
    context.rotate(angle);

    const pigment = context.createLinearGradient(-length, 0, length, 0);
    pigment.addColorStop(0, "transparent");
    pigment.addColorStop(0.38, ink);
    pigment.addColorStop(0.88, ink);
    pigment.addColorStop(1, "transparent");
    context.fillStyle = pigment;
    context.globalAlpha = 0.45 + Math.random() * 0.3;
    context.beginPath();
    context.moveTo(-length, 0);
    context.bezierCurveTo(-length * 0.4, -width, length * 0.56, -width * 1.5, length, -width * 0.2);
    context.bezierCurveTo(length * 0.8, width * 1.3, -length * 0.44, width * 0.65, -length, 0);
    context.fill();
    context.restore();
  }

  return sprite;
}
