import { COURSES } from '../core/content/levels';
import { buildSprintTodayLevel, createSprintPlan, sprintStatus } from '../core/sprint-plan';
import { track } from './analytics';
import { ctx } from './context';
import { openCustomModal } from './ui/dialog';

export function openSprintPlanDialog(onStartLevel: (levelId: string) => void, onUpdated: () => void): void {
  const engine = ctx().engine;
  const now = ctx().platform.now();
  const existing = sprintStatus(engine, now);

  openCustomModal({
    title: '考前智能冲刺排期',
    render: (body, close, foot) => {
      if (existing && !existing.expired) {
        const card = document.createElement('div');
        card.style.cssText =
          'background:var(--wg-surface-alt);border:2px solid var(--wg-border-soft);border-radius:14px;padding:12px;font-size:14px;line-height:1.6;';
        card.innerHTML = `
          <div style="font-size:16px;font-weight:700;color:var(--wg-accent);">当前计划：${existing.plan.title.replace(/</g, '&lt;')}</div>
          <div>距离考试：<strong>${existing.daysLeft} 天</strong> · 当前阶段：<strong>${existing.phaseLabel}</strong></div>
          <div>掌握进度：<strong>${existing.masteredWords} / ${existing.totalWords}</strong> 词 · 今日冲刺配额：<strong>${existing.todayQuota} 词</strong></div>
        `;
        body.appendChild(card);

        const row = document.createElement('div');
        row.className = 'wg-row';
        const goBtn = document.createElement('button');
        goBtn.className = 'wg-btn wg-btn-primary';
        goBtn.style.flex = '1';
        goBtn.textContent = `开始今日冲刺（${existing.todayWords.length} 词）`;
        goBtn.onclick = () => {
          const lvl = buildSprintTodayLevel(existing);
          close();
          onStartLevel(lvl.id);
        };
        const delBtn = document.createElement('button');
        delBtn.className = 'wg-btn wg-btn-danger wg-btn-sm';
        delBtn.textContent = '清除计划';
        delBtn.onclick = async () => {
          delete engine.data.sprint;
          await ctx().save();
          close();
          onUpdated();
        };
        row.append(goBtn, delBtn);
        body.appendChild(row);
      }

      const formTitle = document.createElement('div');
      formTitle.className = 'wg-sub';
      formTitle.textContent = existing ? '或重新制定新冲刺计划：' : '设定目标单元与倒计时天数，自动拆解每天 6–8 分钟任务：';
      body.appendChild(formTitle);

      const courseSel = document.createElement('select');
      courseSel.className = 'wg-select';
      for (const c of COURSES) {
        const opt = document.createElement('option');
        opt.value = c.id;
        const routeName = c.route === 'shanghai' ? '沪教版' : c.route === 'pep' ? '人教PEP' : '剑桥版';
        opt.textContent = `${routeName} · ${c.title}（${c.units.length} 单元）`;
        courseSel.appendChild(opt);
      }
      body.appendChild(courseSel);

      const rangeRow = document.createElement('div');
      rangeRow.className = 'wg-row';
      rangeRow.style.fontSize = '14px';
      const numCss = 'width:68px;padding:7px;text-align:center;';
      const uStart = document.createElement('input');
      uStart.className = 'wg-input';
      uStart.type = 'number';
      uStart.min = '1';
      uStart.value = '1';
      uStart.style.cssText = numCss;
      const uEnd = document.createElement('input');
      uEnd.className = 'wg-input';
      uEnd.type = 'number';
      uEnd.min = '1';
      uEnd.value = '3';
      uEnd.style.cssText = numCss;
      const daysInput = document.createElement('input');
      daysInput.className = 'wg-input';
      daysInput.type = 'number';
      daysInput.min = '2';
      daysInput.max = '14';
      daysInput.value = '7';
      daysInput.style.cssText = numCss;
      rangeRow.append('第', uStart, '至', uEnd, '单元 · 冲刺', daysInput, '天');
      body.appendChild(rangeRow);

      const saveBtn = document.createElement('button');
      saveBtn.className = 'wg-btn wg-btn-green';
      saveBtn.textContent = '生成冲刺排期';
      saveBtn.onclick = async () => {
        const plan = createSprintPlan(
          courseSel.value,
          Math.max(0, Number(uStart.value) - 1),
          Math.max(0, Number(uEnd.value) - 1),
          Number(daysInput.value) || 7,
          '',
          ctx().platform.now(),
        );
        engine.data.sprint = plan;
        await ctx().save();
        track('sprint_plan_create', { course: plan.courseId, words: plan.wordIds.length });
        close();
        onUpdated();
      };
      const closeBtn = document.createElement('button');
      closeBtn.className = 'wg-btn';
      closeBtn.textContent = '关闭';
      closeBtn.onclick = close;
      foot.append(saveBtn, closeBtn);
    },
  });
}
