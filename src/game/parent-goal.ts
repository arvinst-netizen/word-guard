import type { ParentGoalRecord } from '../core/learning/engine';
import { setParentGoal } from '../core/parent';
import { track } from './analytics';
import { ctx } from './context';
import { isDialogOpen } from './ui/dialog';
import { el } from './ui/dom';
import { createModal } from './ui/modal';
import { uiArtUrl } from './ui-art';

type ParentGoalType = ParentGoalRecord['type'];

const PRESETS: { type: ParentGoalType; label: string; unit: string; targets: number[] }[] = [
  { type: 'cards', label: '新点亮图鉴卡', unit: '张', targets: [10, 20, 30, 50] },
  { type: 'sessions', label: '通关局数', unit: '关', targets: [3, 5, 10, 15] },
  { type: 'minutes', label: '累计学习时长', unit: '分钟', targets: [15, 30, 60, 100] },
];

export function openParentGoalDialog(onSaved: () => void): void {
  if (isDialogOpen()) return;

  const modal = createModal({
    title: '设置亲子约定目标',
    subtitle: '和孩子约好一个小目标和现实小奖励。达成后首页进度条会变金并提示兑现，让努力看得见！',
    iconUrl: uiArtUrl('icon-gift') ?? undefined,
  });

  const cur = ctx().engine.data.goal;
  let chosenType: ParentGoalType = cur?.type ?? 'cards';
  let chosenTarget: number = cur?.target ?? 20;

  modal.body.appendChild(el('div', { css: 'font-size:15px;font-weight:700;', text: '1. 选择目标类型' }));
  const typeRow = el('div', { className: 'wg-row' });
  modal.body.appendChild(typeRow);

  modal.body.appendChild(el('div', { css: 'font-size:15px;font-weight:700;', text: '2. 选择目标数量' }));
  const targetRow = el('div', { className: 'wg-row' });
  modal.body.appendChild(targetRow);

  const renderChoices = () => {
    typeRow.innerHTML = '';
    for (const p of PRESETS) {
      const b = el('button', {
        className: `wg-btn wg-btn-sm${p.type === chosenType ? ' wg-btn-primary' : ''}`,
        text: p.label,
        attrs: { type: 'button' },
      });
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
      const b = el('button', {
        className: `wg-btn wg-btn-sm${t === chosenTarget ? ' wg-btn-primary' : ''}`,
        text: `${t} ${preset.unit}`,
        attrs: { type: 'button' },
      });
      b.addEventListener('click', () => {
        chosenTarget = t;
        renderChoices();
      });
      targetRow.appendChild(b);
    }
  };
  renderChoices();

  modal.body.appendChild(el('div', { css: 'font-size:15px;font-weight:700;', text: '3. 约定奖励（写给孩子看）' }));
  const input = el('input', { className: 'wg-input', attrs: { type: 'text', maxlength: '24' } });
  input.value = cur?.reward ?? '';
  input.placeholder = '例如：周末看一场电影 / 吃一个冰淇淋 / 选一本漫画书';
  modal.body.appendChild(input);

  const status = el('div', { className: 'wg-status', css: 'color:var(--wg-bad);' });
  modal.body.appendChild(status);

  const cancelBtn = el('button', { className: 'wg-btn', text: '取消', attrs: { type: 'button' } });
  const saveBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '保存约定', attrs: { type: 'button' } });
  cancelBtn.addEventListener('click', () => modal.close());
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
    modal.close();
    onSaved();
  });

  modal.foot.append(cancelBtn, saveBtn);
  setTimeout(() => input.focus(), 40);
}
