/* ============================================================
 * 入口：初始化 UI、注册 Service Worker
 * ============================================================ */
'use strict';

(function () {
  const els = {
    board: document.getElementById('board'),
    status: document.getElementById('status'),
    toast: document.getElementById('toast'),
    overlay: document.getElementById('overlay'),
    resultTitle: document.getElementById('result-title'),
    resultSub: document.getElementById('result-sub'),
    undoBtn: document.getElementById('btn-undo'),
    newBtn: document.getElementById('btn-new'),
    againBtn: document.getElementById('btn-again'),
    diffBtns: document.querySelectorAll('.seg-btn'),
  };

  UI.init(els);

  /* Service Worker：全量预缓存，离线可玩 */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* file:// 等场景忽略 */ });
    });
  }
})();
