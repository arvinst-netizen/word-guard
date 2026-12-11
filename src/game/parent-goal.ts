import type { ParentGoalRecord } from '../core/learning/engine';
import { setParentGoal } from '../core/parent';

type ParentGoalType = ParentGoalRecord['type'];
import { track } from './analytics';
import { ctx } from './context';
import { isDialogOpen } from './ui/dialog';

let open = false;

const PRESETS: { type: ParentGoalType; label: string; unit: string; targets: number[] }[] = [
  { type: 'cards', label: '新点亮图鉴卡', unit: '张', targets: [10, 20, 30, 50] },
  { type: 'sessions', label: '通关局数', unit: '关', targets: [3, 5, 10, 15] },
  { type: 'minutes', label: '累计学习时长', unit: '分钟', targets: [15, 30, 60, 100] },
];

export function openParentGoalDialog(onSaved: () => void): void {
  if (open || isDialogOpen()) return;
  open = true;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string) => {
    const node = document.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  };

  const shade = el(
    'div',
    'position:fixed;inset:0;z-index:1100;background:rgba(58,40,24,.55);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;',
  );
  const box = el(
    'div',
    'background:#fff4dc;border:4px solid #4a3426;border-radius:18px;max-width:520px;width:100%;max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:18px;box-sizing:border-box;color:#4a3426;',
  );

  box.appendChild(el('div', 'font-size:22px;font-weight:700;', '设置亲子约定目标'));
  box.appendChild(
    el(
      'div',
      'font-size:14px;color:#7a5a40;line-height:1.5;',
      '和孩子约好一个小目标和现实小奖励。达成后首页进度条会变金并提示兑现，让努力看得见！',
    ),
  );

  const cur = ctx().engine.data.goal;
  let chosenType: ParentGoalType = cur?.type ?? 'cards';
  let chosenTarget: number = cur?.target ?? 20;

  const btnCss = (active: boolean) =>
    `font-size:15px;padding:7px 13px;border-radius:10px;border:3px solid #4a3426;cursor:pointer;font-weight:600;background:${active ? '#f08a3c' : '#fff'};color:${active ? '#fff' : '#4a3426'};`;

  box.appendChild(el('div', 'font-size:15px;font-weight:700;', '1. 选择目标类型'));
  const typeRow = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
  box.appendChild(typeRow);

  box.appendChild(el('div', 'font-size:15px;font-weight:700;', '2. 选择目标数量'));
  const targetRow = el('div', 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;');
  box.appendChild(targetRow);

  const renderChoices = () => {
    typeRow.innerHTML = '';
    for (const p of PRESETS) {
      const b = el('button', btnCss(p.type === chosenType), p.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        chosenType = p.type;
        chosenTarget = p.targets[1];
        renderChoices();
      });
      typeRow.appendChild(b);
    }

    targetRow.innerHTML = '';
    const preset = PRESETS.find((p) => p.type === chosenType) ?? PRESETS[0];
    for (const t of preset.targets) {
      const b = el('button', btnCss(t === chosenTarget), `${t} ${preset.unit}`);
      b.type = 'button';
      b.addEventListener('click', () => {
        chosenTarget = t;
        renderChoices();
      });
      targetRow.appendChild(b);
    }
  };
  renderChoices();

  box.appendChild(el('div', 'font-size:15px;font-weight:700;', '3. 约定奖励（写给孩子看）'));
  const input = el(
    'input',
    'width:100%;font-size:16px;border:2px solid #c9b99c;border-radius:10px;padding:10px;box-sizing:border-box;background:#fff;color:#4a3426;font-family:inherit;',
  );
  input.type = 'text';
  input.maxLength = 24;
  input.value = cur?.reward ?? '';
  input.placeholder = '例如：周末看一场电影 / 吃一个冰淇淋 / 选一本漫画书';
  box.appendChild(input);

  const status = el('div', 'font-size:13px;min-height:18px;color:#c0392b;', '');
  box.appendChild(status);

  const btnRow = el('div', 'display:flex;gap:10px;justify-content:flex-end;margin-top:4px;');
  const close = () => {
    open = false;
    shade.remove();
  };
  const cancelBtn = el(
    'button',
    'font-size:16px;padding:9px 18px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#fff;color:#4a3426;font-weight:600;',
    '取消',
  );
  const saveBtn = el(
    'button',
    'font-size:16px;padding:9px 20px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#f08a3c;color:#fff;font-weight:700;',
    '保存约定',
  );
  cancelBtn.type = 'button';
  saveBtn.type = 'button';

  cancelBtn.addEventListener('click', close);
  saveBtn.addEventListener('click', async () => {
    const reward = input.value.trim();
    if (!reward) {
      status.textContent = '请写下给孩子的约定小奖励哦';
      input.focus();
      return;
    }
    setParentGoal(ctx().engine, chosenType, chosenTarget, reward, ctx().platform.now());
    await ctx().save();
    track('parent_goal_set', { type: chosenType, target: chosenTarget });
    close();
    onSaved();
  });

  btnRow.append(cancelBtn, saveBtn);
  box.appendChild(btnRow);
  shade.appendChild(box);
  document.body.appendChild(shade);
  setTimeout(() => input.focus(), 40);
}
