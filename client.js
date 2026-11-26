window.__ModuleLoader__.load({
  id: 'camshot-harness',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const SHOOT_ROUTE = '/plugins/camshot/shoot';
    const LIVE_START = '/plugins/camshot/live/start';
    const LIVE_FRAME = '/plugins/camshot/live/frame';
    const LIVE_STOP_FORCE = '/plugins/camshot/live/stop-force';
    const STYLE_ID = 'camshot-harness-style';
    const MAX_SHOTS = 8;
    const POLL_MS = 25;
    const POP_WIDTH = 268;
    const PREVIEW = POP_WIDTH - 16; // 面板左右各 8px 内边距
    const TITLE_OPEN = '打开拍照面板（CamShot）';
    const TITLE_CLOSE = '收起拍照面板';

    const CSS = [
      '.csh-trigger{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;opacity:.85;transition:background .15s ease,color .15s ease,opacity .15s ease}',
      '.csh-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);opacity:1}',
      '.csh-trigger.is-open{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);opacity:1}',
      '.csh-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.csh-pop{position:fixed;z-index:2147482000;box-sizing:border-box;width:' + POP_WIDTH + 'px;padding:8px;display:flex;flex-direction:column;gap:8px;border-radius:16px;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));box-shadow:0 14px 38px rgba(0,0,0,.18),0 2px 8px rgba(0,0,0,.08);font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary)}',
      '.csh-stage{position:relative;width:' + PREVIEW + 'px;height:' + PREVIEW + 'px;border-radius:12px;overflow:hidden;background:#17171b;display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none}',
      '.csh-pop.is-dragging{user-select:none}',
      '.csh-pop.is-dragging .csh-stage{cursor:grabbing}',
      '.csh-grip{position:absolute;top:8px;left:8px;display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:rgba(0,0,0,.35);pointer-events:none;backdrop-filter:blur(6px)}',
      '.csh-grip::before{content:"";width:10px;height:14px;background-image:radial-gradient(circle,rgba(255,255,255,.82) 1.1px,transparent 1.3px);background-size:5px 5px}',
      '.csh-live{display:block;width:100%;height:100%;object-fit:cover}',
      '.csh-stage-hint{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:0 22px;text-align:center;color:rgba(255,255,255,.82);background:#17171b}',
      '.csh-stage-hint svg{opacity:.75}',
      '.csh-stage-hint span{font-size:11.5px;line-height:1.5;word-break:break-word}',
      '.csh-retry{margin-top:2px;padding:4px 12px;border:1px solid rgba(255,255,255,.35);border-radius:8px;background:transparent;color:rgba(255,255,255,.9);font-size:11px;cursor:pointer}',
      '.csh-retry:hover{background:rgba(255,255,255,.12)}',
      '.csh-close{position:absolute;top:8px;right:8px;display:flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.45);color:#fff;font-size:15px;line-height:1;cursor:pointer;backdrop-filter:blur(6px)}',
      '.csh-close:hover{background:rgba(0,0,0,.68)}',
      '.csh-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .22s ease}',
      '.csh-flash.is-on{opacity:.82;transition:opacity .04s ease}',
      '.csh-bar{display:flex;align-items:center;gap:10px;padding:0 2px 1px}',
      '.csh-shutter{position:relative;flex:0 0 auto;width:46px;height:46px;padding:0;border:2px solid var(--dsw-alias-border-l3,rgba(0,0,0,.25));border-radius:50%;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:border-color .15s ease,transform .1s ease}',
      '.csh-shutter::after{content:"";width:30px;height:30px;border-radius:50%;background:var(--dsw-alias-brand-primary,#0a6cff);transition:transform .12s ease,opacity .12s ease}',
      '.csh-shutter:hover{border-color:var(--dsw-alias-brand-primary,#0a6cff)}',
      '.csh-shutter:hover::after{transform:scale(.92)}',
      '.csh-shutter:active{transform:scale(.96)}',
      '.csh-shutter:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#0a6cff);outline-offset:2px}',
      '.csh-shutter:disabled{cursor:default;opacity:.6}',
      '.csh-shutter.is-busy::after{animation:csh-pulse 1s ease-in-out infinite}',
      '@keyframes csh-pulse{50%{opacity:.3}}',
      '@keyframes csh-spin{to{transform:rotate(360deg)}}',
      '.csh-note{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}',
      '.csh-note strong{color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600}',
      '.csh-note span{color:var(--dsw-alias-label-tertiary);font-size:11px}',
      '.csh-note span.is-error{color:var(--dsw-alias-label-secondary);font-weight:500}',
      '.csh-thumbs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:0 2px 2px}',
      '.csh-thumb{position:relative;flex:0 0 auto;width:46px;height:46px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));border-radius:9px;overflow:hidden;cursor:grab;background:var(--dsw-alias-bg-base,#fff)}',
      '.csh-thumb:active{cursor:grabbing}',
      '.csh-thumb img{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}',
      '.csh-del{position:absolute;top:1px;right:1px;display:flex;align-items:center;justify-content:center;width:15px;height:15px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;font-size:10px;line-height:1;cursor:pointer;opacity:0;transition:opacity .15s ease}',
      '.csh-thumb:hover .csh-del,.csh-del:focus-visible{opacity:1}',
    ].join('\n');

    function injectStyle() {
      if (document.getElementById(STYLE_ID) !== null) return;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    function isEditable(node) {
      if (!node || node.nodeType !== 1) return false;
      if (node.isContentEditable) return true;
      const tag = node.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    }

    function stamp() {
      const now = new Date();
      const pad = value => String(value).padStart(2, '0');
      return now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
    }

    function el(tag, props, children) {
      const node = document.createElement(tag);
      if (props) {
        for (const [key, value] of Object.entries(props)) {
          if (value === undefined || value === null) continue;
          if (key === 'class') node.className = value;
          else if (key === 'text') node.textContent = value;
          else node.setAttribute(key, value);
        }
      }
      if (children) {
        for (const child of [].concat(children)) {
          if (child) node.appendChild(child);
        }
      }
      return node;
    }

    function cameraIcon() {
      const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      wrapper.setAttribute('width', '22');
      wrapper.setAttribute('height', '22');
      wrapper.setAttribute('viewBox', '0 0 24 24');
      wrapper.setAttribute('fill', 'none');
      wrapper.setAttribute('stroke', 'currentColor');
      wrapper.setAttribute('stroke-width', '1.7');
      wrapper.setAttribute('stroke-linecap', 'round');
      wrapper.setAttribute('stroke-linejoin', 'round');
      const body = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      body.setAttribute('d', 'M4 8.5h2.6l1.4-2h8l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z');
      const lens = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      lens.setAttribute('cx', '12');
      lens.setAttribute('cy', '13.2');
      lens.setAttribute('r', '3.4');
      wrapper.appendChild(body);
      wrapper.appendChild(lens);
      return wrapper;
    }

    /** 把照片塞进输入框：DSH 在 document 上监听 paste，文件粘贴会路由到主 composer。 */
    function insertIntoComposer(file) {
      try {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        const event = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true });
        document.dispatchEvent(event);
        return event.defaultPrevented ? 'pasted' : 'manual';
      } catch (error) {
        console.warn('[camshot] auto insert failed', error);
        return 'manual';
      }
    }

    async function errorFrom(response, fallback) {
      let message = fallback + '（HTTP ' + response.status + '）';
      try {
        const payload = await response.json();
        if (payload && typeof payload.error === 'string' && payload.error.length > 0) message = payload.error;
      } catch (error) { /* 非 JSON 响应 */ }
      return message;
    }

    // ---- 面板状态 ----
    let panel = null;          // { root, stage, img, hint, hintText, retry, flash, shutter, title, sub, thumbs }
    let anchor = null;         // 触发的按钮元素
    let shots = [];            // { id, file, url }
    let busy = false;
    let session = 0;           // 每次 open 递增，旧轮询据此自动退出
    let pollTimer = null;
    let liveStarted = false;
    let closing = null;
    let frameUrl = null;
    let frameCount = 0;
    let missCount = 0;
    let note = { title: '拍照', sub: '按快门或空格拍照', error: false };
    let reprojectScheduled = false;
    let placed = false;

    function setNote(title, sub, isError) {
      note = { title, sub, error: Boolean(isError) };
      if (!panel) return;
      panel.title.textContent = title;
      panel.sub.textContent = sub || '';
      panel.sub.className = sub ? (isError ? 'is-error' : '') : '';
    }

    function showHint(text, withRetry) {
      if (!panel) return;
      panel.hintText.textContent = text;
      panel.retry.style.display = withRetry ? 'inline-block' : 'none';
      panel.hint.style.display = 'flex';
    }

    function hideHint() {
      if (panel) panel.hint.style.display = 'none';
    }

    function clamp(value, min, max) {
      return Math.min(Math.max(value, min), max);
    }

    /** 面板已经放好后只做视口兜底，不再跟随触发按钮。 */
    function keepInView() {
      if (!panel) return;
      const rect = panel.root.getBoundingClientRect();
      const width = rect.width || POP_WIDTH;
      const height = rect.height || 380;
      const left = clamp(rect.left, 8, Math.max(8, window.innerWidth - width - 8));
      const top = clamp(rect.top, 8, Math.max(8, window.innerHeight - height - 8));
      if (left === rect.left && top === rect.top) return;
      panel.root.style.left = left + 'px';
      panel.root.style.top = top + 'px';
      panel.root.style.bottom = 'auto';
    }

    function position() {
      if (!panel) return;
      if (placed) { keepInView(); return; }
      const rect = anchor && anchor.isConnected ? anchor.getBoundingClientRect() : null;
      const width = POP_WIDTH;
      const height = panel.root.getBoundingClientRect().height || 380;
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      let left = rect ? rect.left + rect.width / 2 - width / 2 : 8;
      left = Math.max(8, Math.min(left, viewportWidth - width - 8));
      let top = rect ? (rect.top > height + 24 ? rect.top - height - 10 : rect.bottom + 10) : viewportHeight - height - 80;
      top = Math.max(8, Math.min(top, Math.max(8, viewportHeight - height - 8)));
      panel.root.style.left = left + 'px';
      panel.root.style.top = top + 'px';
      panel.root.style.bottom = 'auto';
      placed = true;
    }

    function schedulePosition() {
      if (reprojectScheduled) return;
      reprojectScheduled = true;
      requestAnimationFrame(() => {
        reprojectScheduled = false;
        position();
      });
    }

    function setBusy(value) {
      busy = value;
      if (!panel) return;
      panel.shutter.disabled = value;
      panel.shutter.className = 'csh-shutter' + (value ? ' is-busy' : '');
    }

    function flash() {
      if (!panel) return;
      panel.flash.className = 'csh-flash is-on';
      setTimeout(() => { if (panel) panel.flash.className = 'csh-flash'; }, 90);
    }

    function renderThumbs() {
      if (!panel) return;
      const strip = panel.thumbs;
      strip.textContent = '';
      strip.style.display = shots.length === 0 ? 'none' : 'flex';
      for (const shot of shots) {
        const image = el('img', { src: shot.url, alt: shot.file.name, draggable: 'false' });
        const remove = el('button', { class: 'csh-del', type: 'button', title: '移除', 'aria-label': '移除这张照片', text: '×' });
        remove.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          dropShot(shot.id);
        });
        const item = el('div', { class: 'csh-thumb', draggable: 'true', title: '拖到输入框上传；点右上角移除' }, [image, remove]);
        item.addEventListener('dragstart', event => {
          const transfer = event.dataTransfer;
          if (!transfer) return;
          transfer.effectAllowed = 'copy';
          transfer.setData('text/plain', shot.file.name);
          transfer.items.add(shot.file);
          transfer.setDragImage(image, 23, 23);
        });
        strip.appendChild(item);
      }
      schedulePosition();
    }

    function dropShot(id) {
      const index = shots.findIndex(shot => shot.id === id);
      if (index < 0) return;
      const [removed] = shots.splice(index, 1);
      try { URL.revokeObjectURL(removed.url); } catch (error) { /* 已释放 */ }
      renderThumbs();
    }

    async function shoot() {
      if (busy) return;
      setBusy(true);
      setNote('拍摄中…', '原生 CamShot 正在对焦', false);
      flash();
      try {
        const response = await fetch(SHOOT_ROUTE, { method: 'POST', headers: { accept: 'image/jpeg' }, cache: 'no-store' });
        if (!response.ok) {
          setNote('没拍成', await errorFrom(response, '拍摄失败'), true);
          return;
        }
        const blob = await response.blob();
        const id = stamp();
        const file = new File([blob], 'camshot-' + id + '.jpg', { type: blob.type || 'image/jpeg' });
        const mode = insertIntoComposer(file);
        const url = URL.createObjectURL(blob);
        if (!panel) { URL.revokeObjectURL(url); return; }
        const next = [{ id: id + '-' + Math.random().toString(36).slice(2, 7), file, url }, ...shots];
        for (const dropped of next.slice(MAX_SHOTS)) { try { URL.revokeObjectURL(dropped.url); } catch (error) { /* 已释放 */ } }
        shots = next.slice(0, MAX_SHOTS);
        renderThumbs();
        setNote(
          mode === 'pasted' ? '已拍好 · 已进输入框' : '已拍好 · 拖缩略图进输入框',
          '按空格可继续拍',
          false
        );
      } catch (error) {
        setNote('没拍成', '连不上拍照路由：' + String(error && error.message ? error.message : error), true);
      } finally {
        setBusy(false);
      }
    }

    async function pollFrame(token) {
      if (token !== session) return;
      if (document.hidden) {
        pollTimer = setTimeout(() => { void pollFrame(token); }, 250);
        return;
      }
      try {
        const response = await fetch(LIVE_FRAME, { cache: 'no-store' });
        if (token !== session || !panel) return;
        if (response.ok) {
          const blob = await response.blob();
          if (token !== session || !panel) return;
          const next = URL.createObjectURL(blob);
          panel.img.src = next;
          panel.img.style.display = 'block';
          if (frameUrl) { try { URL.revokeObjectURL(frameUrl); } catch (error) { /* 已释放 */ } }
          frameUrl = next;
          frameCount += 1;
          missCount = 0;
          hideHint();
        } else {
          missCount += 1;
          if (missCount > 18) {
            showHint('预览断了，点重试重新开相机', true);
            return;
          }
        }
      } catch (error) {
        missCount += 1;
      }
      if (token !== session) return;
      pollTimer = setTimeout(() => { void pollFrame(token); }, POLL_MS);
    }

    async function startLive(token) {
      setNote('正在启动相机…', '第一次大约 2 秒', false);
      showHint('正在启动相机…', false);
      try {
        const response = await fetch(LIVE_START, { method: 'POST', cache: 'no-store' });
        if (token !== session) return;
        if (!response.ok) {
          const message = await errorFrom(response, '取景没启动起来');
          showHint(message, true);
          setNote('相机没打开', message, true);
          return;
        }
        liveStarted = true;
        showHint('正在出画面…', false);
        setNote('预览中', '按快门或空格拍照', false);
        void pollFrame(token);
      } catch (error) {
        if (token !== session) return;
        const message = '连不上取景路由：' + String(error && error.message ? error.message : error);
        showHint(message, true);
        setNote('相机没打开', message, true);
      }
    }

    function buildPanel() {
      const img = el('img', { class: 'csh-live', alt: 'CamShot 实时预览', draggable: 'false' });
      img.style.display = 'none';
      const hintText = el('span', { text: '正在启动相机…' });
      const retry = el('button', { class: 'csh-retry', type: 'button', text: '重试' });
      retry.style.display = 'none';
      retry.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const token = session;
        liveStarted = false;
        hideHint();
        void startLive(token);
      });
      const hint = el('div', { class: 'csh-stage-hint' }, [cameraIcon(), hintText, retry]);
      const flash = el('div', { class: 'csh-flash' });
      const close = el('button', { class: 'csh-close', type: 'button', title: '关闭（Esc）', 'aria-label': '关闭取景', text: '×' });
      close.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        void closePanel();
      });
      const grip = el('div', { class: 'csh-grip', 'aria-hidden': 'true' });
      const stage = el('div', { class: 'csh-stage', title: '拖动可移动' }, [img, flash, hint, grip, close]);

      const shutter = el('button', { class: 'csh-shutter', type: 'button', title: '拍照（空格）', 'aria-label': '拍照' });
      shutter.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        void shoot();
      });
      const title = el('strong', { text: '拍照' });
      const sub = el('span', { text: '按快门或空格拍照' });
      const noteBox = el('div', { class: 'csh-note' }, [title, sub]);
      const bar = el('div', { class: 'csh-bar' }, [shutter, noteBox]);
      const thumbs = el('div', { class: 'csh-thumbs' });
      thumbs.style.display = 'none';
      const root = el('div', { class: 'csh-pop', role: 'dialog', 'aria-label': 'CamShot 取景' }, [stage, bar, thumbs]);

      // 面板里的点击不要冒泡到 composer，也不要在拖拽时触发页面其它逻辑
      root.addEventListener('mousedown', event => event.stopPropagation());
      root.addEventListener('pointerdown', event => event.stopPropagation());

      let drag = null;
      const isControl = target => Boolean(target && target.closest && target.closest('button, a, input, textarea, select, [draggable="true"]'));
      const onDragMove = event => {
        if (!drag || event.pointerId !== drag.id) return;
        const width = root.offsetWidth || POP_WIDTH;
        const height = root.offsetHeight || 380;
        const left = clamp(drag.left + event.clientX - drag.x, 8, Math.max(8, window.innerWidth - width - 8));
        const top = clamp(drag.top + event.clientY - drag.y, 8, Math.max(8, window.innerHeight - height - 8));
        root.style.left = left + 'px';
        root.style.top = top + 'px';
        root.style.bottom = 'auto';
        event.preventDefault();
      };
      const finishDrag = event => {
        if (!drag || (event && event.pointerId !== drag.id)) return;
        try { root.releasePointerCapture(drag.id); } catch (error) { /* 指针已释放 */ }
        drag = null;
        root.classList.remove('is-dragging');
        root.removeEventListener('pointermove', onDragMove);
        root.removeEventListener('pointerup', finishDrag);
        root.removeEventListener('pointercancel', finishDrag);
      };
      root.addEventListener('pointerdown', event => {
        if (drag || event.button !== 0 || isControl(event.target)) return;
        const rect = root.getBoundingClientRect();
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
        root.classList.add('is-dragging');
        try { root.setPointerCapture(event.pointerId); } catch (error) { /* 指针不可捕获 */ }
        root.addEventListener('pointermove', onDragMove);
        root.addEventListener('pointerup', finishDrag);
        root.addEventListener('pointercancel', finishDrag);
        event.preventDefault();
      });

      return { root, stage, img, hint, hintText, retry, flash, shutter, title, sub, thumbs };
    }

    async function openPanel(element) {
      if (panel) return;
      anchor = element || anchor;
      if (closing) {
        try { await closing; } catch (error) { /* 取景已经停了 */ }
        if (panel) return;
      }
      const token = ++session;
      placed = false;
      panel = buildPanel();
      document.body.appendChild(panel.root);
      position();
      window.addEventListener('resize', schedulePosition);
      window.addEventListener('beforeunload', stopOnUnload);
      window.addEventListener('pagehide', stopOnUnload);
      document.addEventListener('keydown', onKeyDown, true);
      void startLive(token);
      refreshTrigger();
    }

    async function closePanel() {
      if (!panel) return;
      session += 1;
      if (pollTimer !== null) { clearTimeout(pollTimer); pollTimer = null; }
      window.removeEventListener('resize', schedulePosition);
      window.removeEventListener('beforeunload', stopOnUnload);
      window.removeEventListener('pagehide', stopOnUnload);
      document.removeEventListener('keydown', onKeyDown, true);
      const root = panel.root;
      panel = null;
      placed = false;
      root.remove();
      if (frameUrl) { try { URL.revokeObjectURL(frameUrl); } catch (error) { /* 已释放 */ } }
      frameUrl = null;
      liveStarted = false;
      for (const shot of shots) { try { URL.revokeObjectURL(shot.url); } catch (error) { /* 已释放 */ } }
      shots = [];
      refreshTrigger();
      // 关掉面板就立刻收掉原生取景，不在后台继续占用相机
      const stop = stopLiveNow();
      closing = stop;
      try { await stop; } finally { if (closing === stop) closing = null; }
    }

    /** 关闭面板时立即停止取景；强停避免和别的页签的「最近有帧」保护打架。 */
    async function stopLiveNow() {
      try {
        await fetch(LIVE_STOP_FORCE, { method: 'POST', cache: 'no-store' });
      } catch (error) {
        console.warn('[camshot] stop live failed', error);
      }
    }

    /** 页面刷新/关闭时来不及走 closePanel，用 sendBeacon 让宿主把原生取景进程收掉。 */
    function stopOnUnload() {
      const url = LIVE_STOP_FORCE;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          navigator.sendBeacon(url, '');
        } else {
          void fetch(url, { method: 'POST', keepalive: true });
        }
      } catch (error) { /* 页面已经在卸载 */ }
    }

    function onKeyDown(event) {
      if (!panel) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        void closePanel();
        return;
      }
      if (event.key !== ' ' && event.code !== 'Space') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target && event.target.nodeType === 1 ? event.target : document.activeElement;
      if (isEditable(target)) return;
      event.preventDefault();
      void shoot();
    }

    // ---- 触发按钮（React 侧，只负责图标和开合） ----
    const triggerRefs = new Set();

    function refreshTrigger() {
      for (const node of triggerRefs) {
        if (!node.isConnected) { triggerRefs.delete(node); continue; }
        node.classList.toggle('is-open', panel !== null);
        node.setAttribute('aria-expanded', panel !== null ? 'true' : 'false');
        node.title = panel !== null ? TITLE_CLOSE : TITLE_OPEN;
      }
    }

    function Trigger() {
      const ref = React.useRef(null);
      React.useEffect(() => {
        const node = ref.current;
        if (!node) return undefined;
        triggerRefs.add(node);
        refreshTrigger();
        return () => { triggerRefs.delete(node); };
      }, []);
      return h('button', {
        ref,
        type: 'button',
        className: 'csh-trigger' + (panel !== null ? ' is-open' : ''),
        title: panel !== null ? TITLE_CLOSE : TITLE_OPEN,
        'aria-label': '打开拍照面板',
        'aria-expanded': panel !== null ? 'true' : 'false',
        onClick: event => {
          event.preventDefault();
          event.stopPropagation();
          const node = event.currentTarget;
          if (node && node.blur) node.blur();
          if (panel !== null) {
            void closePanel();
          } else {
            void openPanel(node);
          }
        },
      }, h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M4 8.5h2.6l1.4-2h8l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z' }),
        h('circle', { cx: 12, cy: 13.2, r: 3.4 })));
    }

    return {
      name: 'camshot-harness',
      inject: ['slots'],
      apply(ctx) {
        injectStyle();
        window.__camshotHarness = {
          openPanel,
          closePanel,
          shoot,
          state: () => ({ open: panel !== null, busy, shots: shots.length, frames: frameCount, liveStarted }),
        };
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register(
          { name: 'conversation.input.left', id: 'camshot-trigger', order: 20 }, Trigger));
      },
    };
  },
});
