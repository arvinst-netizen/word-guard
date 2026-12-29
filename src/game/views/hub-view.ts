import { buildChallengeLevel, buildExpeditionLevel, buildQuick3MinLevel } from '../../core/progress';
import { defenseTowers } from '../../core/rewards';
import { buildWeeklyLevel } from '../../core/weekly';
import { buildWorldBossLevel } from '../../core/world-boss';
import { ctx } from '../context';
import { openCustomDictationDialog } from '../custom-dictation';
import { openSprintPlanDialog } from '../sprint-modal';
import { openMicroStoryDialog } from '../story-modal';
import { uiArtUrl } from '../ui-art';
import { el } from '../ui/dom';
import { openWeeklyLeaderboardDialog } from '../weekly-leaderboard';
import { openWorldBossDialog } from '../world-boss';
import { openPrintableWorksheet } from '../worksheet';

export interface HubActions {
  startBattle: (levelId: string, extra?: object) => void;
  startScene: (sceneKey: string, data?: object) => void;
  openDomView: (
    view: 'exam-drill' | 'audio-radio' | 'growth' | 'workbench' | 'first-letter' | 'sentence-builder' | 'placement',
  ) => void;
  refreshHome: () => void;
}

interface HubItem {
  id: string;
  section: 'exam' | 'dictation' | 'play' | 'more';
  title: string;
  desc: string;
  badge?: string;
  icon: string;
  fallback: string;
  run: () => void;
}

const RECENT_KEY = 'word-guard:hub-recent-v7';

function readRecent(): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(arr) ? arr.slice(0, 2) : [];
  } catch {
    return [];
  }
}

function markRecent(id: string): void {
  try {
    const next = [id, ...readRecent().filter((x) => x !== id)].slice(0, 2);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function makeHubCard(item: HubItem): HTMLButtonElement {
  const iconWrap = el('div', { className: 'wg-hub-icon-wrap' });
  const url = uiArtUrl(item.icon);
  if (url) {
    iconWrap.appendChild(el('img', { attrs: { src: url, alt: '' } }));
  } else {
    iconWrap.appendChild(el('span', { css: 'font-size:26px;', text: item.fallback }));
  }

  const titleRow = el('div', { className: 'wg-hub-card-title' }, item.title);
  if (item.badge) {
    titleRow.appendChild(el('span', { className: 'wg-pill-badge', text: item.badge }));
  }

  const card = el(
    'button',
    { className: 'wg-hub-card', attrs: { type: 'button' } },
    iconWrap,
    el(
      'div',
      { className: 'wg-hub-card-body' },
      titleRow,
      el('div', { className: 'wg-hub-card-desc', text: item.desc }),
    ),
  );
  card.addEventListener('click', () => {
    ctx().platform.sfx.play('tap');
    markRecent(item.id);
    item.run();
  });
  return card;
}

export function renderHubView(host: HTMLElement, actions: HubActions): void {
  const engine = ctx().engine;
  const towers = defenseTowers(engine);
  host.innerHTML = '';

  const items: HubItem[] = [
    // 1. 听写与护眼
    {
      id: 'class-workbench',
      section: 'dictation',
      title: '老师 / 家委会班群工作台',
      desc: '免登录一页布置听写、教材一键取词、实时全班交卷与错词巩固卷',
      badge: 'v8.0 新',
      icon: 'icon-radar',
      fallback: '👩‍🏫',
      run: () => actions.openDomView('workbench'),
    },
    {
      id: 'paste-dictation',
      section: 'dictation',
      title: '拍照 / 粘贴词表听写',
      desc: '粘贴微信词单或黑板拍照识词，3 秒开考并生成全班短链与错词雷达',
      badge: '家长必用',
      icon: 'icon-camera',
      fallback: '📷',
      run: () => openCustomDictationDialog((levelId) => actions.startBattle(levelId)),
    },
    {
      id: 'worksheet',
      section: 'dictation',
      title: 'A4 专属错词默写卷',
      desc: '一键排版音节提示、词族联想、例句挖空与折页答案，直接打印',
      badge: '可打印',
      icon: 'icon-worksheet',
      fallback: '🖨️',
      run: () => openPrintableWorksheet(),
    },
    {
      id: 'audio-radio',
      section: 'dictation',
      title: '护眼磨耳朵电台',
      desc: '纯暗夜低蓝光界面，英文两遍 → 思考停顿 → 中文与例句揭晓',
      badge: '不伤眼',
      icon: 'icon-headphones',
      fallback: '🎧',
      run: () => actions.openDomView('audio-radio'),
    },
    {
      id: 'micro-story',
      section: 'more',
      title: '60 秒宠物冒险微故事',
      desc: '用刚学过的单词生成点读英文小故事，答对 2 题领 +150 经验',
      icon: 'icon-book',
      fallback: '📖',
      run: () => openMicroStoryDialog(engine.seenWordIds().slice(-8)),
    },

    // 2. 考场提分
    {
      id: 'exam-drill',
      section: 'exam',
      title: '专项特训中心（204 题）',
      desc: '形近词辨析 52 · 词性转换 60 · 高频搭配 50 · 自然拼读 42',
      badge: 'v6.1 扩容',
      icon: 'icon-tasks',
      fallback: '🎯',
      run: () => actions.openDomView('exam-drill'),
    },
    {
      id: 'first-letter',
      section: 'exam',
      title: '中考 / KET 首字母填空战',
      desc: '3,000+ 真题语境首字母锁定拼写，错拼自动写入错因体检',
      icon: 'icon-pencil',
      fallback: '📝',
      run: () => actions.openDomView('first-letter'),
    },
    {
      id: 'sentence-builder',
      section: 'more',
      title: '意群词块拼句工坊',
      desc: '按自然意群拼出真题例句并听整句发音，从背词跃迁到造句',
      icon: 'icon-pencil',
      fallback: '🧩',
      run: () => actions.openDomView('sentence-builder'),
    },
    {
      id: 'sprint-plan',
      section: 'exam',
      title: '考前 N 天智能冲刺',
      desc: '选定课程单元与考试倒计时，自动拆解每天 6–8 分钟三阶段任务',
      icon: 'icon-radar',
      fallback: '📅',
      run: () =>
        openSprintPlanDialog(
          (lvlId) => actions.startBattle(lvlId),
          () => actions.refreshHome(),
        ),
    },
    {
      id: 'placement',
      section: 'exam',
      title: '5 分钟智能水平测试',
      desc: '24 题自适应定级（含 Starters / Movers / Flyers / KET / PET）',
      icon: 'icon-shield',
      fallback: '🧭',
      run: () => actions.openDomView('placement'),
    },

    // 3. 高频趣味挑战
    {
      id: 'quick-3min',
      section: 'play',
      title: '3 分钟极速速通',
      desc: '精选 8 词快节奏守城，上学前或睡前快速打卡保连胜',
      badge: '保连胜',
      icon: 'icon-bolt',
      fallback: '⚡',
      run: () => actions.startBattle(buildQuick3MinLevel(engine, ctx().platform.now()).id),
    },
    {
      id: 'duel',
      section: 'play',
      title: '同屏亲子 / 双人 PK',
      desc: '手机上下分屏 / 电脑左右抢答，支持家长晚 1 秒公平让步',
      icon: 'icon-swords',
      fallback: '⚔️',
      run: () => actions.startScene('duel'),
    },

    // 4. 更多低频趣味挑战（默认折叠，保持页面清爽聚焦）
    {
      id: 'expedition',
      section: 'more',
      title: '无尽守卫肉鸽远征',
      desc: '12 大战术遗物 × 4 大流派羁绊 + 词族连携共振清屏技',
      icon: 'icon-fire',
      fallback: '🔥',
      run: () => actions.startBattle(buildExpeditionLevel(engine).id),
    },
    {
      id: 'world-boss',
      section: 'more',
      title: '全服周末世界 Boss',
      desc: '全网共享 50,000 血条大魔王，每局实时削血赢取限定勋章',
      icon: 'icon-boss',
      fallback: '🐉',
      run: () =>
        openWorldBossDialog(() => {
          const built = buildWorldBossLevel(ctx().platform.now());
          actions.startBattle(built.level.id, { seed: built.seed });
        }),
    },
    {
      id: 'weekly-lb',
      section: 'more',
      title: '每周同种子排行榜',
      desc: '全网同词序同遗物种子公平竞技，冲击本周 Top 25',
      icon: 'icon-crown',
      fallback: '🏆',
      run: () =>
        openWeeklyLeaderboardDialog((week) => {
          const built = buildWeeklyLevel(week);
          actions.startBattle(built.level.id, { seed: built.seed });
        }),
    },
    {
      id: 'speed-match',
      section: 'more',
      title: '60 秒极速配对',
      desc: '英中连连看狂飙连击，每清一盘奖励 +3 秒与狂热倍率',
      icon: 'icon-bolt',
      fallback: '⚡',
      run: () => actions.startScene('speed-match'),
    },
    {
      id: 'challenge-90s',
      section: 'more',
      title: '90 秒好友影子 PK',
      desc: '限时提速冲连击，结算一键生成好友同种子影子赛跑短链',
      icon: 'icon-star',
      fallback: '👻',
      run: () => actions.startBattle(buildChallengeLevel(engine).id),
    },
  ];

  const wrap = el('div', { className: 'wg-container' });

  const head = el(
    'div',
    { className: 'wg-page-head' },
    el('div', { className: 'wg-page-title', text: '特训与玩法中心' }),
    el('div', {
      className: 'wg-pill-badge',
      css: 'font-size:12px;padding:4px 10px;',
      text: `金卡防御工事：${towers.summary}`,
    }),
  );
  wrap.appendChild(head);

  const recentIds = readRecent();
  const recentItems = recentIds.map((id) => items.find((it) => it.id === id)).filter((x): x is HubItem => !!x);
  if (recentItems.length) {
    wrap.appendChild(el('div', { className: 'wg-sec-title', text: '⭐ 最近常玩' }));
    const rGrid = el('div', { className: 'wg-grid-cards' });
    recentItems.forEach((it) => rGrid.appendChild(makeHubCard(it)));
    wrap.appendChild(rGrid);
  }

  const sections: { key: 'dictation' | 'exam' | 'play'; label: string }[] = [
    { key: 'dictation', label: '📷 听写、打印与护眼' },
    { key: 'exam', label: '📝 考场提分与定级' },
    { key: 'play', label: '⚡ 常用趣味模式' },
  ];

  for (const sec of sections) {
    wrap.appendChild(el('div', { className: 'wg-sec-title', text: sec.label }));
    const grid = el('div', { className: 'wg-grid-cards' });
    items.filter((it) => it.section === sec.key).forEach((it) => grid.appendChild(makeHubCard(it)));
    wrap.appendChild(grid);
  }

  const moreItems = items.filter((it) => it.section === 'more');
  if (moreItems.length) {
    const drawer = el('details', { css: 'margin-top:14px;' });
    const summary = el('summary', {
      className: 'wg-card',
      css: 'cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;font-size:15px;font-weight:800;padding:12px 16px;user-select:none;',
      text: `🎮 展开更多趣味挑战与工坊（${moreItems.length} 项：远征 / 世界Boss / 周榜 / 拼句 / 微故事） ▾`,
    });
    const moreGrid = el('div', { className: 'wg-grid-cards', css: 'margin-top:10px;' });
    moreItems.forEach((it) => moreGrid.appendChild(makeHubCard(it)));
    drawer.append(summary, moreGrid);
    wrap.appendChild(drawer);
  }

  host.appendChild(wrap);
}
