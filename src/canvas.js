export const W = 1600,
  H = 900;
export function paint(ctx, s, hit) {
  const [[x, y], [u, v] = [x, y]] = s.points;
  ctx.lineWidth = hit ? s.width + 18 : s.width;
  ctx.strokeStyle = ctx.fillStyle = s.color;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (s.tool === 'text') {
    const size = 22 + s.width * 2;
    ctx.font = '600 ' + size + 'px Arial';
    ctx.textBaseline = 'top';
    if (hit) return hit[0] >= x - 5 && hit[0] <= x + ctx.measureText(s.text).width + 5 && hit[1] >= y - 5 && hit[1] <= y + size + 5;
    ctx.fillText(s.text, x, y);
    return;
  }
  if (s.tool === 'rectangle') ctx.rect(x, y, u - x, v - y);
  if (s.tool === 'circle') ctx.arc(x, y, Math.hypot(u - x, v - y), 0, 2 * Math.PI);
  if (s.tool === 'pen') {
    ctx.moveTo(x, y);
    for (const p of s.points.slice(1)) ctx.lineTo(...p);
    if (s.points.length === 1) ctx.lineTo(x + .01, y);
  }
  if (hit) return ctx.isPointInStroke(...hit);
  ctx.stroke();
}
export function render(canvas, objects) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  for (const s of objects) if (s) paint(ctx, s);
}
export async function downloadBoard(kind, objects, title) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  render(c, objects);
  const name = title.replace(/[^\w -]/g, '').trim() || 'whiteboard';
  if (kind === 'PDF') {
    const {
      jsPDF
    } = await import('jspdf');
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'pt',
      format: [960, 540]
    });
    pdf.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, 960, 540);
    pdf.save(name + '.pdf');
  } else {
    const link = document.createElement('a');
    link.download = name + '.png';
    link.href = c.toDataURL();
    link.click();
  }
}
