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
    title: '📅 考前智能冲刺排期',
    render: (body, close) => {
      if (existing && !existing.expired) {
        const card = document.createElement('div');
        card.style.cssText =
          'background:#fffdf7;border:2px solid #e5d7be;border-radius:14px;padding:12px;margin-bottom:12px;font-size:14px;line-height:1.6;';
        card.innerHTML = `
          <div style="font-size:16px;font-weight:700;color:#c26210;">当前计划：${existing.plan.title.replace(/</g, '&lt;')}</div>
          <div>距离考试：<strong>${existing.daysLeft} 天</strong> · 当前阶段：<strong>${existing.phaseLabel}</strong></div>
          <div>掌握进度：<strong>${existing.masteredWords} / ${existing.totalWords}</strong> 词 · 今日冲刺配额：<strong>${existing.todayQuota} 词</strong></div>
        `;
        body.appendChild(card);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;margin-bottom:12px;';
        const goBtn = document.createElement('button');
        goBtn.textContent = `⚔️ 开始今日冲刺（${existing.todayWords.length} 词）`;
        goBtn.style.cssText =
          'flex:1;padding:11px;border-radius:12px;border:3px solid #4a3426;background:#f08a3c;color:#fff;font-size:16px;font-weight:700;cursor:pointer;';
        goBtn.onclick = () => {
          const lvl = buildSprintTodayLevel(existing);
          close();
          onStartLevel(lvl.id);
        };
        const delBtn = document.createElement('button');
        delBtn.textContent = '清除计划';
        delBtn.style.cssText =
          'padding:11px 14px;border-radius:12px;border:3px solid #4a3426;background:#ffecec;color:#c0392b;font-size:14px;font-weight:700;cursor:pointer;';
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
      formTitle.textContent = existing ? '或重新制定新冲刺计划：' : '设定目标单元与倒计时天数，自动拆解每天 6–8 分钟任务：';
      formTitle.style.cssText = 'font-size:13px;color:#7a5a40;margin-bottom:8px;';
      body.appendChild(formTitle);

      const courseSel = document.createElement('select');
      courseSel.style.cssText = 'width:100%;padding:8px;border-radius:10px;border:2px solid #c9b99c;margin-bottom:8px;font-size:15px;';
      for (const c of COURSES) {
        const opt = document.createElement('option');
        opt.value = c.id;
        const routeName = c.route === 'shanghai' ? '沪教版' : c.route === 'pep' ? '人教PEP' : '剑桥版';
        opt.textContent = `${routeName} · ${c.title}（${c.units.length} 单元）`;
        courseSel.appendChild(opt);
      }
      body.appendChild(courseSel);

      const rangeRow = document.createElement('div');
      rangeRow.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:8px;font-size:14px;';
      const uStart = document.createElement('input');
      uStart.type = 'number';
      uStart.min = '1';
      uStart.value = '1';
      uStart.style.cssText = 'width:70px;padding:7px;border-radius:8px;border:2px solid #c9b99c;text-align:center;';
      const uEnd = document.createElement('input');
      uEnd.type = 'number';
      uEnd.min = '1';
      uEnd.value = '3';
      uEnd.style.cssText = 'width:70px;padding:7px;border-radius:8px;border:2px solid #c9b99c;text-align:center;';
      const daysInput = document.createElement('input');
      daysInput.type = 'number';
      daysInput.min = '2';
      daysInput.max = '14';
      daysInput.value = '7';
      daysInput.style.cssText = 'width:64px;padding:7px;border-radius:8px;border:2px solid #c9b99c;text-align:center;';
      rangeRow.append('第', uStart, '至', uEnd, '单元 · 冲刺', daysInput, '天');
      body.appendChild(rangeRow);

      const actRow = document.createElement('div');
      actRow.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;margin-top:6px;';
      const saveBtn = document.createElement('button');
      saveBtn.textContent = '生成冲刺排期';
      saveBtn.style.cssText =
        'padding:10px 18px;border-radius:12px;border:3px solid #4a3426;background:#2fa866;color:#fff;font-size:15px;font-weight:700;cursor:pointer;';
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
      closeBtn.textContent = '关闭';
      closeBtn.style.cssText =
        'padding:10px 16px;border-radius:12px;border:3px solid #4a3426;background:#fff;color:#4a3426;font-size:15px;font-weight:600;cursor:pointer;';
      closeBtn.onclick = close;
      actRow.append(saveBtn, closeBtn);
      body.appendChild(actRow);
    },
  });
}
