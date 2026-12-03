/**
 * Generate a crisp, atmospheric 3:4 portrait backdrop (1200x1600) as initial canvas
 * before the user uploads their own photograph, so the transparent map & HUD look
 * editorial right on first load.
 */
export function createDemoBackdropDataUrl(variant: 'city' | 'terrain' = 'city'): string {
  const w = 1200;
  const h = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (variant === 'city') {
    // Melbourne twilight sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1B2D45');
    sky.addColorStop(0.42, '#3D5A78');
    sky.addColorStop(0.66, '#A47D72');
    sky.addColorStop(0.80, '#2B3542');
    sky.addColorStop(1, '#12171E');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft clouds in upper sky
    const drawCloud = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, rx);
      g.addColorStop(0, `rgba(225, 232, 242, ${alpha})`);
      g.addColorStop(1, 'rgba(225, 232, 242, 0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawCloud(280, 560, 420, 120, 0.14);
    drawCloud(890, 480, 480, 130, 0.12);
    drawCloud(600, 720, 560, 140, 0.16);

    // Subtle skyline silhouette in lower third
    const buildings = [
      [0, 1180, 95, 420],
      [90, 1110, 82, 490],
      [168, 1210, 75, 390],
      [238, 1040, 90, 560],
      [322, 1140, 78, 460],
      [396, 980, 96, 620],
      [488, 1090, 88, 510],
      [570, 940, 102, 660],
      [668, 1060, 84, 540],
      [748, 1130, 92, 470],
      [836, 1020, 88, 580],
      [920, 1150, 96, 450],
      [1010, 1080, 95, 520],
      [1100, 1190, 100, 410],
    ];
    ctx.fillStyle = '#18202B';
    for (const [bx, by, bw, bh] of buildings) {
      ctx.fillRect(bx, by, bw, bh);
    }

    // Subtle warm window glints
    ctx.fillStyle = 'rgba(255, 214, 158, 0.25)';
    for (let i = 0; i < 120; i++) {
      const wx = 20 + ((i * 97) % (w - 40));
      const wy = 1040 + ((i * 53) % 440);
      ctx.fillRect(wx, wy, 4, 7);
    }

    // River reflection strip at bottom
    const river = ctx.createLinearGradient(0, 1360, 0, h);
    river.addColorStop(0, 'rgba(18, 25, 36, 0.72)');
    river.addColorStop(1, 'rgba(12, 16, 22, 0.96)');
    ctx.fillStyle = river;
    ctx.fillRect(0, 1360, w, 240);
  } else {
    // Lake Toya alpine morning atmosphere
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#243C54');
    sky.addColorStop(0.45, '#597D9B');
    sky.addColorStop(0.68, '#A9BCC8');
    sky.addColorStop(0.82, '#2B4255');
    sky.addColorStop(1, '#14222E');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Distant volcanic ridge
    ctx.fillStyle = '#2B3E4F';
    ctx.beginPath();
    ctx.moveTo(0, 1220);
    ctx.quadraticCurveTo(220, 1090, 440, 1160);
    ctx.quadraticCurveTo(640, 990, 820, 1140);
    ctx.quadraticCurveTo(1020, 1060, 1200, 1180);
    ctx.lineTo(1200, 1600);
    ctx.lineTo(0, 1600);
    ctx.closePath();
    ctx.fill();

    // Lake surface
    const lake = ctx.createLinearGradient(0, 1220, 0, 1600);
    lake.addColorStop(0, '#294358');
    lake.addColorStop(1, '#13212D');
    ctx.fillStyle = lake;
    ctx.fillRect(0, 1220, w, 380);
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}
