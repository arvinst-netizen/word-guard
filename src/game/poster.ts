import { collectionCounts, defenseTowers, petState, rankForXp, streakInfo } from '../core/rewards';
import { computeHeatmap, computeStats } from '../core/stats';
import { APP_VERSION } from './analytics';
import { ctx } from './context';
import { isDialogOpen } from './ui/dialog';

let open = false;

/**
 * Generate a high-resolution shareable Weekly Guard Report PNG poster on Canvas
 * and open a clean preview dialog with one-click Save / Share.
 */
export function openWeeklyPosterDialog(): void {
  if (open || isDialogOpen()) return;
  open = true;

  const engine = ctx().engine;
  const now = ctx().platform.now();
  const stats = computeStats(engine, now);
  const heat = computeHeatmap(engine, now, 12);
  const streak = streakInfo(engine, now);
  const rank = rankForXp(engine.xp);
  const cards = collectionCounts(engine);
  const pet = petState(engine);
  const towers = defenseTowers(engine);
  const name = ctx().activeProfile.name;

  const W = 750;
  const H = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;

  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  };

  // Warm sky-to-cream background gradient
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c8f0ee');
  bg.addColorStop(0.35, '#fff6e4');
  bg.addColorStop(1, '#fde8c2');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  // Header card
  roundRect(36, 36, W - 72, 178, 28);
  c.fillStyle = '#fff9ec';
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = '#4a3426';
  c.stroke();

  c.fillStyle = '#f08a3c';
  roundRect(W - 166, 56, 104, 38, 14);
  c.fill();
  c.fillStyle = '#ffffff';
  c.font = 'bold 20px -apple-system, "PingFang SC", sans-serif';
  c.textAlign = 'center';
  c.fillText(`v${APP_VERSION}`, W - 114, 82);

  c.textAlign = 'left';
  c.fillStyle = '#4a3426';
  c.font = 'bold 42px -apple-system, "PingFang SC", sans-serif';
  c.fillText('单词守卫 · 每周战报', 64, 102);

  c.fillStyle = '#7a5a40';
  c.font = '24px -apple-system, "PingFang SC", sans-serif';
  c.fillText(
    `${name} · ${rank.title}${pet ? ` · 伙伴「${pet.name}」` : ''}`,
    64,
    146,
  );
  c.font = '20px -apple-system, "PingFang SC", sans-serif';
  c.fillStyle = '#2fa866';
  c.fillText(`城堡防御工事：${towers.summary}`, 64, 184);

  // 4 Key metric tiles (2x2)
  const weekMins = stats.days.reduce((a, d) => a + d.minutes, 0);
  const weekAns = stats.days.reduce((a, d) => a + d.answers, 0);
  const metrics = [
    { label: '近 7 天学习', value: `${weekMins} 分钟`, sub: `共答题 ${weekAns} 次`, fill: '#ffe8cc' },
    { label: '当前连胜', value: `${streak.days} 天`, sub: `🛡️ 护签盾 ${streak.freezes}/2`, fill: '#e4f3ff' },
    { label: '图鉴收集', value: `${cards.lit} 张`, sub: `★ 金卡（会拼）${cards.gold} 张`, fill: '#fef3c7' },
    { label: '累计总经验', value: `${engine.xp}`, sub: `共守卫 ${stats.totalSessions} 局`, fill: '#dcfce7' },
  ];

  metrics.forEach((m, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const mx = 36 + col * 348;
    const my = 240 + row * 156;
    roundRect(mx, my, 330, 138, 22);
    c.fillStyle = m.fill;
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = '#4a3426';
    c.stroke();

    c.fillStyle = '#7a5a40';
    c.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
    c.fillText(m.label, mx + 24, my + 38);

    c.fillStyle = '#4a3426';
    c.font = 'bold 42px -apple-system, "PingFang SC", sans-serif';
    c.fillText(m.value, mx + 24, my + 90);

    c.fillStyle = '#6d5846';
    c.font = '18px -apple-system, "PingFang SC", sans-serif';
    c.fillText(m.sub, mx + 24, my + 122);
  });

  // 12-week Heatmap card
  roundRect(36, 566, W - 72, 270, 24);
  c.fillStyle = '#fff9ec';
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = '#4a3426';
  c.stroke();

  const activeDays = heat.filter((h) => h.answers > 0).length;
  c.fillStyle = '#4a3426';
  c.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
  c.fillText(`近 12 周打卡热力图（累计活跃 ${activeDays} 天）`, 64, 608);

  const pal = ['#e6dccb', '#bbe8c2', '#74d189', '#35b05f', '#1e7e42'];
  const cell = 22;
  const gap = 6;
  const gx0 = 64 + Math.floor(((W - 128) - (12 * cell + 11 * gap)) / 2);
  const gy0 = 628;
  heat.forEach((h, i) => {
    const col = Math.floor(i / 7);
    const row = i % 7;
    c.fillStyle = h.frozen ? '#60a5fa' : pal[h.level];
    roundRect(gx0 + col * (cell + gap), gy0 + row * (cell + gap), cell, cell, 5);
    c.fill();
  });

  // Footer CTA
  roundRect(36, 860, W - 72, 140, 24);
  c.fillStyle = '#4a3426';
  c.fill();
  c.fillStyle = '#fff4dc';
  c.font = 'bold 28px -apple-system, "PingFang SC", sans-serif';
  c.fillText(`🛡️ 单词守卫 v${APP_VERSION} · 免费中小学英语听写与词汇巩固`, 64, 914);
  c.fillStyle = '#ffd166';
  c.font = '21px -apple-system, "PingFang SC", sans-serif';
  c.fillText('沪教 1–9 年级 · 上海中考 1771 词 · 剑桥 KET/PET · A4 错词卷', 64, 952);
  c.fillStyle = '#cbd5e1';
  c.font = '18px -apple-system, "PingFang SC", sans-serif';
  c.fillText('https://playwordguard.com', 64, 984);

  const dataUrl = canvas.toDataURL('image/png');

  // Show preview modal with Download button
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string) => {
    const node = document.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  };
  const shade = el(
    'div',
    'position:fixed;inset:0;z-index:1100;background:rgba(58,40,24,.6);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;',
  );
  const box = el(
    'div',
    'background:#fff4dc;border:4px solid #4a3426;border-radius:18px;max-width:440px;width:100%;max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:14px;box-sizing:border-box;color:#4a3426;align-items:center;',
  );
  box.appendChild(el('div', 'font-size:19px;font-weight:700;', '长按图片保存，或点击下方按钮下载海报'));
  const img = el('img', 'width:100%;border-radius:12px;border:2px solid #c9b99c;display:block;');
  img.src = dataUrl;
  box.appendChild(img);

  const btnRow = el('div', 'display:flex;gap:10px;justify-content:center;width:100%;');
  const dlBtn = el(
    'button',
    'font-size:16px;padding:9px 18px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#f08a3c;color:#fff;font-weight:700;',
    '保存战报海报 (PNG)',
  );
  const closeBtn = el(
    'button',
    'font-size:16px;padding:9px 18px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#fff;color:#4a3426;font-weight:600;',
    '关闭',
  );
  dlBtn.type = 'button';
  closeBtn.type = 'button';
  dlBtn.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `word-guard-report-${new Date(now).toISOString().slice(0, 10)}.png`;
    a.click();
  });
  const close = () => {
    open = false;
    shade.remove();
  };
  closeBtn.addEventListener('click', close);
  btnRow.append(dlBtn, closeBtn);
  box.appendChild(btnRow);
  shade.appendChild(box);
  document.body.appendChild(shade);
}
