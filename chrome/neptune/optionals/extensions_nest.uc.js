/* Lucid Fox / Firefox 159.0.1. Window-scoped prototype, not a loader installer.
 * Native extension widgets, permissions, actions, and context handlers.
 * LucidExtensionsNest.destroy() restores the ordinary Firefox controls. */
(() => {
  'use strict';
  if (location.href !== 'chrome://browser/content/browser.xhtml' || window.LucidExtensionsNest) return;
  const root = document.documentElement;
  const nav = document.getElementById('nav-bar');
  const button = document.getElementById('unified-extensions-button');
  const unified = gUnifiedExtensions;
  const originalToggle = unified.togglePanel;
  const originalOpen = unified.openPanel;
  const originalShowSubView = PanelUI.showSubView;
  const events = new AbortController();
  const host = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
  host.id = 'lucid-extensions-nest';
  host.hidden = true;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', 'Extensions');
  nav.append(host);
  const nest = {
    requested: false, generation: 0, view: null, marker: null,
    shift: 0, prepared: false, fallback: false, savedButton: null, contextClosing: false,
    observer: new MutationObserver(() => {
      if (!nest.view) return;
      if (nest.hasWarning()) nest.useNativePanel();
      else nest.layout();
    }),
    hasWarning() {
      return !!this.view?.querySelector('.unified-extensions-item-messagebar:not([hidden]), #unified-extensions-messages-container > :not([hidden])');
    },
    layout() {
      if (!this.view) return;
      const r = button.getBoundingClientRect(), n = nav.getBoundingClientRect();
      const transform = new DOMMatrixReadOnly(getComputedStyle(button).transform);
      const originalX = r.x - transform.m41;
      const body = this.view.querySelector('.panel-subview-body');
      const width = Math.min(body.scrollWidth, Math.max(32, originalX - n.x - 8));
      this.shift = width;
      root.style.setProperty('--lucid-nest-shift', `${width}px`);
      host.style.left = `${originalX - n.x - width}px`;
      host.style.top = `${r.y - n.y}px`;
      host.style.width = `${width + r.width}px`;
      host.style.height = `${r.height}px`;
    },
    async show(event, reason) {
      if (this.view) return;
      const ticket = ++this.generation;
      this.requested = true;
      if (CustomizationHandler.isCustomizing() || matchMedia('(forced-colors: active)').matches) {
        this.requested = false;
        // Native openPanel calls this.togglePanel; using it here would re-enter
        // our controller. The saved toggle is safe only after this closed check.
        if (unified.panel.state !== 'open') return originalToggle.call(unified, event, reason);
        return;
      }
      const { AddonManager } = ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs');
      unified.blocklistAttentionInfo = await AddonManager.getBlocklistAttentionInfo();
      if (ticket !== this.generation || !this.requested) return;
      const panel = unified.panel;
      const view = panel.querySelector('#unified-extensions-view');
      this.view = view;
      unified.onPanelViewShowing(view);
      this.prepared = true;
      if (this.hasWarning() || !view.querySelector('.unified-extensions-item')) return this.useNativePanel(event, reason);
      this.marker = document.createComment('Lucid Extensions native view location');
      view.before(this.marker);
      host.append(view);
      host.hidden = false;
      for (const item of view.querySelectorAll('unified-extensions-item')) {
        const name = item.extension?.name || item.querySelector('.unified-extensions-item-name')?.textContent;
        if (name) item.setAttribute('title',name);
        for (const target of item.querySelectorAll('toolbarbutton')) if (name) target.setAttribute('tooltiptext', name);
      }
      this.savedButton = new Map(['aria-label','aria-expanded','tooltiptext'].map(name => [name, button.getAttribute(name)]));
      button.setAttribute('aria-label', 'Collapse extensions');
      button.setAttribute('tooltiptext', 'Collapse extensions');
      button.setAttribute('aria-expanded', 'true');
      this.layout();
      host.getBoundingClientRect();
      root.setAttribute('lucid-extensions-open', '');
      this.observer.observe(view, {childList:true, subtree:true, attributes:true, attributeFilter:['hidden']});
    },
    close({focus = false} = {}) {
      ++this.generation;
      this.requested = false;
      this.observer.disconnect();
      root.removeAttribute('lucid-extensions-open');
      host.hidden = true;
      if (this.marker && this.view) this.marker.replaceWith(this.view);
      this.marker = null;
      if (this.prepared && this.view) unified.onPanelViewHiding(this.view);
      this.prepared = false;
      this.view = null;
      this.shift = 0;
      root.style.removeProperty('--lucid-nest-shift');
      if (this.savedButton) {
        for (const [name,value] of this.savedButton) {
          if (value === null) button.removeAttribute(name);
          else button.setAttribute(name,value);
        }
        this.savedButton = null;
      }
      if (focus) ToolbarKeyboardNavigator._focusButton(button);
    },
    async useNativePanel(event, reason) {
      if (this.fallback) return;
      this.fallback = true;
      this.close();
      try { if (unified.panel.state !== 'open') await originalToggle.call(unified,event,reason); }
      finally { this.fallback = false; }
    },
    toggle(event, reason) {
      if (event?.type === 'mousedown' && event.button !== 0) return;
      if (this.contextClosing) { this.close(); return; }
      if (unified.panel.state === 'open') return originalToggle.call(unified,event,reason);
      if (this.requested) this.close();
      else return this.show(event,reason);
    },
    targets() {
      return [...host.querySelectorAll('.unified-extensions-item')].map(item => {
        const action = item.querySelector('.unified-extensions-item-action-button');
        return action.disabled ? item.querySelector('.unified-extensions-item-menu-button') : action;
      }).filter(Boolean);
    },
    key(event) {
      if (!this.view) return;
      if (event.key === 'Escape' && ![...document.querySelectorAll('panel,menupopup')].some(p => p.state === 'open')) {
        event.preventDefault(); event.stopPropagation(); this.close({focus:true}); return;
      }
      if (!(host.contains(event.target) || button.contains(event.target)) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const targets = this.targets();
      if (!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End'].includes(event.key) || !targets.length) return;
      event.preventDefault(); event.stopPropagation();
      let index = targets.indexOf(document.activeElement);
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = targets.length-1;
      else if (index < 0) index = 0;
      else index = (index + (['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1) + targets.length) % targets.length;
      ToolbarKeyboardNavigator._focusButton(targets[index]);
      targets[index].scrollIntoView({block:'nearest',inline:'nearest'});
    },
    destroy() {
      this.close(); events.abort();
      unified.togglePanel = originalToggle;
      unified.openPanel = originalOpen;
      PanelUI.showSubView = originalShowSubView;
      host.remove();
      root.removeAttribute('lucid-extensions-ready');
      delete window.LucidExtensionsNest;
    },
  };
  unified.togglePanel = (event,reason) => nest.toggle(event,reason);
  unified.openPanel = (event,reason) => nest.view || unified.panel.state === 'open' ? Promise.resolve() : nest.show(event,reason);
  PanelUI.showSubView = function(viewId,anchor,event) {
    const action = event?.target?.closest?.('.unified-extensions-item-action-button');
    const item = action?.closest('.unified-extensions-item');
    // CUI still owns these widgets in AREA_ADDONS, whose shared anchor is the
    // puzzle button. Inside the embedded strip, anchor the native popup to
    // the actual action instead of the translated collapse handle.
    if (nest.view && action && host.contains(action) && item?.id && CustomizableUI.getWidget(item.id)?.viewId === viewId) {
      anchor = action;
    }
    return originalShowSubView.call(this,viewId,anchor,event);
  };
  document.addEventListener('command',event => {
    if (nest.view && event.target.closest('#unified-extensions-context-menu')) {
      nest.contextClosing = true;
      queueMicrotask(() => { nest.contextClosing = false; });
    }
  },{capture:true,signal:events.signal});
  document.addEventListener('keydown',event => nest.key(event),{capture:true,signal:events.signal});
  document.addEventListener('pointerdown',event => {
    if (nest.view && !host.contains(event.target) && !button.contains(event.target) && !event.target.closest('panel,menupopup')) nest.close();
  },{capture:true,signal:events.signal});
  host.addEventListener('wheel',event => {
    const body = nest.view?.querySelector('.panel-subview-body');
    if (body && body.scrollWidth > body.clientWidth && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      body.scrollLeft += event.deltaY;
      event.preventDefault();
    }
  },{passive:false,signal:events.signal});
  gBrowser.tabContainer.addEventListener('TabSelect',() => nest.close(),{signal:events.signal});
  window.addEventListener('resize',() => requestAnimationFrame(() => nest.layout()),{signal:events.signal});
  window.addEventListener('customizationstarting',() => nest.close(),{signal:events.signal});
  window.addEventListener('unload',() => nest.destroy(),{once:true,signal:events.signal});
  window.LucidExtensionsNest = nest;
  root.setAttribute('lucid-extensions-ready','');
})();
