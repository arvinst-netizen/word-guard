import { openCloudSyncDialog } from '../cloud-sync';
import { ctx } from '../context';
import { openCustomModal, openTextDialog } from './dialog';
import { el } from './dom';

/** 共享原生 DOM 多孩档案切换弹窗（首页顶栏 & 图鉴成长页复用，单一真源） */
export function openProfilesModal(onChanged: () => void): void {
  const c = ctx();
  openCustomModal({
    title: '切换小守卫档案',
    size: 'compact',
    render: (body, close, foot) => {
      body.appendChild(
        el('div', {
          className: 'wg-sub',
          text: '一台设备最多支持 3 个独立儿童档案（二胎/兄妹进度与宠物互不干扰）。',
        }),
      );
      for (const p of c.profiles) {
        const active = p.id === c.activeProfile.id;
        const row = el('div', { className: 'wg-row', css: 'justify-content:space-between;' });
        const sw = el('button', {
          className: `wg-btn wg-btn-sm${active ? ' wg-btn-primary' : ''}`,
          css: 'flex:1;',
          text: `${active ? '✓ ' : ''}${p.name}`,
          attrs: { type: 'button' },
        });
        sw.addEventListener('click', async () => {
          if (!active) {
            await c.switchProfile(p.id);
            close();
            onChanged();
          }
        });
        const ren = el('button', { className: 'wg-btn wg-btn-sm wg-btn-sun', text: '改名', attrs: { type: 'button' } });
        ren.addEventListener('click', () => {
          close();
          openTextDialog({
            title: '修改小守卫昵称',
            message: '最多 12 字：',
            text: p.name,
            readOnly: false,
            short: true,
            buttons: [
              {
                label: '保存',
                primary: true,
                onClick: async (val) => {
                  await c.renameProfile(p.id, val);
                  onChanged();
                  return true;
                },
              },
            ],
          });
        });
        row.append(sw, ren);
        if (p.id !== 'default') {
          const del = el('button', { className: 'wg-btn wg-btn-sm wg-btn-danger', text: '删', attrs: { type: 'button' } });
          del.addEventListener('click', async () => {
            await c.deleteProfile(p.id);
            close();
            onChanged();
          });
          row.appendChild(del);
        }
        body.appendChild(row);
      }
      if (c.profiles.length < 3) {
        const addBtn = el('button', {
          className: 'wg-btn wg-btn-green',
          text: '+ 新增小守卫',
          attrs: { type: 'button' },
        });
        addBtn.addEventListener('click', async () => {
          await c.addProfile(`小守卫 ${c.profiles.length + 1}`);
          close();
          onChanged();
        });
        foot.appendChild(addBtn);
      }
      const syncBtn = el('button', {
        className: 'wg-btn wg-btn-blue',
        text: '☁️ 云同步',
        attrs: { type: 'button' },
      });
      syncBtn.addEventListener('click', () => {
        close();
        openCloudSyncDialog(onChanged);
      });
      const closeBtn = el('button', { className: 'wg-btn', text: '关闭', attrs: { type: 'button' } });
      closeBtn.addEventListener('click', close);
      foot.append(syncBtn, closeBtn);
    },
  });
}

/** 共享原生 DOM 声音与美英真人发音设置弹窗（首页顶栏 & 图鉴成长页复用） */
export function openAudioSettingsModal(): void {
  const c = ctx();
  const speech = c.platform.speech;
  openCustomModal({
    title: '声音与美英音设置',
    size: 'compact',
    render: (body, close, foot) => {
      const swBox = el('div', { css: 'display:flex;flex-direction:column;gap:10px;' });
      const tip = el('div', {
        className: 'wg-status',
        css: 'text-align:center;',
        text: '支持美音 / 英音双真人发音一键切换，点击下方试听确认发音正常',
      });

      const renderSwitches = () => {
        swBox.innerHTML = '';
        const row1 = el('div', { className: 'wg-row' });
        const musicBtn = el('button', {
          className: `wg-btn wg-btn-sm${c.platform.music.muted ? '' : ' wg-btn-green'}`,
          css: 'flex:1;',
          text: c.platform.music.muted ? '背景音乐：关' : '背景音乐：开',
          attrs: { type: 'button' },
        });
        musicBtn.addEventListener('click', () => {
          c.setMusicMuted(!c.platform.music.muted);
          renderSwitches();
        });
        const sfxBtn = el('button', {
          className: `wg-btn wg-btn-sm${c.platform.sfx.muted ? '' : ' wg-btn-green'}`,
          css: 'flex:1;',
          text: c.platform.sfx.muted ? '按键音效：关' : '按键音效：开',
          attrs: { type: 'button' },
        });
        sfxBtn.addEventListener('click', () => {
          c.setSfxMuted(!c.platform.sfx.muted);
          renderSwitches();
        });
        row1.append(musicBtn, sfxBtn);

        const row2 = el('div', { className: 'wg-row' });
        const usBtn = el('button', {
          className: `wg-btn wg-btn-sm${c.accent === 'us' ? ' wg-btn-primary' : ''}`,
          css: 'flex:1;',
          text: c.accent === 'us' ? '✓ 🇺🇸 美音 (真人)' : '🇺🇸 美音 (真人)',
          attrs: { type: 'button' },
        });
        usBtn.addEventListener('click', () => {
          c.setAccent('us');
          c.platform.speech.say('water', { interrupt: true });
          renderSwitches();
        });
        const ukBtn = el('button', {
          className: `wg-btn wg-btn-sm${c.accent === 'uk' ? ' wg-btn-blue' : ''}`,
          css: 'flex:1;',
          text: c.accent === 'uk' ? '✓ 🇬🇧 英音 (真人)' : '🇬🇧 英音 (真人)',
          attrs: { type: 'button' },
        });
        ukBtn.addEventListener('click', () => {
          c.setAccent('uk');
          c.platform.speech.say('water', { interrupt: true });
          renderSwitches();
        });
        row2.append(usBtn, ukBtn);
        swBox.append(row1, row2);
      };
      renderSwitches();

      const testBtn = el('button', {
        className: 'wg-btn wg-btn-sun',
        css: 'width:100%;',
        text: '🔊 试听发音（apple）',
        attrs: { type: 'button' },
      });
      testBtn.addEventListener('click', () => {
        tip.style.color = 'var(--wg-ink-soft)';
        tip.textContent = '正在朗读 apple ……';
        if (speech.test) {
          speech.test('apple', (ok, detail) => {
            if (!tip.isConnected) return;
            tip.style.color = ok ? 'var(--wg-green)' : 'var(--wg-bad)';
            tip.textContent = ok
              ? `朗读正常（${detail}）`
              : `未能朗读（${detail}），请再点一次；游戏内会自动显示文字。`;
          });
        } else {
          speech.say('apple');
          tip.style.color = 'var(--wg-green)';
          tip.textContent = '已发送朗读 apple';
        }
      });

      body.append(swBox, testBtn, tip);
      const closeBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '关闭', attrs: { type: 'button' } });
      closeBtn.addEventListener('click', close);
      foot.appendChild(closeBtn);
    },
  });
}
