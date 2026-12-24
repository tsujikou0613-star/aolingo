// 設定画面（学習設定・バックアップ・リセット）
import { h } from '../util/dom.js';
import { localDateStr } from '../engine/dates.js';
import { pageHeader, segmented, APP_VERSION } from './common.js';
import { playSound, confetti } from '../util/fx.js';

const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

export function settingsView(ctx) {
  const { state } = ctx.store;
  const set = async (patch) => { await ctx.store.updateSettings(patch); ctx.refresh(); };

  const exportSave = () => {
    const blob = new Blob([JSON.stringify(ctx.store.exportData(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `aolingo-backup-${localDateStr()}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ctx.toast('セーブデータを書き出しました');
  };

  const importSave = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('ファイルが大きすぎます。');
      let obj;
      try { obj = JSON.parse(await file.text()); } catch { throw new Error('JSONファイルとして読み込めませんでした。'); }
      if (!confirm('今の学習データを、このファイルの内容で置き換えます。よろしいですか？')) return;
      await ctx.store.importData(obj);
      ctx.toast('セーブデータを読み込みました');
      ctx.refresh();
    } catch (err) {
      alert(`読み込みに失敗しました。\n${err.message}`);
    }
  };

  const reset = async () => {
    if (!confirm('すべての学習データ（XP・履歴・バッジ）を消去します。元に戻せません。よろしいですか？')) return;
    if (!confirm('本当に消去しますか？')) return;
    await ctx.store.resetAll();
    ctx.toast('学習データを消去しました');
    ctx.go('home');
  };

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: importSave });

  return h('div', { class: 'page' },
    pageHeader('設定'),
    h('section', { class: 'card' },
      h('h2', null, '学習設定'),
      h('div', { class: 'card__row' }, h('span', null, '学年と学期'),
        h('a', { class: 'btn btn--small', href: '#/welcome' }, (() => {
          const g = ctx.content.index.grades.find((x) => x.id === state.settings.gradeId);
          const t = ctx.content.index.terms.find((x) => x.id === state.settings.termId);
          return g ? [g.short || g.title, t?.title].filter(Boolean).join('・') + ' ✎' : 'えらぶ';
        })())),
      h('div', { class: 'card__row' }, h('span', null, '1回の問題数'),
        segmented([[5, '5問'], [10, '10問']], state.settings.lessonSize, (v) => set({ lessonSize: v }))),
      h('div', { class: 'card__row' }, h('span', null, '1日の目標'),
        segmented([[30, '30 XP'], [50, '50 XP'], [100, '100 XP']], state.settings.dailyGoalXp, (v) => set({ dailyGoalXp: v }))),
      h('div', { class: 'card__row' }, h('span', null, '効果音'),
        segmented([[true, 'あり'], [false, 'なし']], state.settings.sound, async (v) => { await set({ sound: v }); if (v) playSound('correct'); })),
      h('div', { class: 'card__row' }, h('span', null, '紙ふぶき・振動'),
        segmented([[true, 'あり'], [false, 'なし']], state.settings.effects, async (v) => { await set({ effects: v }); if (v) confetti(24); }))),

    h('section', { class: 'card' },
      h('h2', null, 'バックアップ'),
      h('p', { class: 'muted' }, '学習データはこの端末の中だけに保存されます。機種変更やブラウザのデータ消去に備えて、ときどきファイルに書き出しておくと安心です。'),
      h('button', { type: 'button', class: 'btn btn--block', onclick: exportSave }, '📤 セーブデータを書き出す'),
      h('button', { type: 'button', class: 'btn btn--block', onclick: () => fileInput.click() }, '📥 セーブデータを読み込む'),
      fileInput),

    h('section', { class: 'card' },
      h('h2', null, 'データの消去'),
      h('button', { type: 'button', class: 'btn btn--danger btn--block', onclick: reset }, '学習データをすべて消去')),

    h('section', { class: 'card about' },
      h('h2', null, 'Aolingo について'),
      h('p', null, `バージョン ${APP_VERSION}`),
      h('p', { class: 'muted' }, 'このアプリは学習データを外部に送信しません。'),
      !state.persistent && h('p', { class: 'warn' }, '⚠️ このブラウザでは学習データを保存できません。')));
}
