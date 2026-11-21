type Rectangle = { bottom?: number; width?: number; height?: number };
type WindowInfo = {
  safeArea?: { top?: number };
  statusBarHeight?: number;
  menuButtons?: { capsule?: Rectangle; back?: Rectangle; me?: Rectangle; share?: Rectangle };
};

export function installHostLayout() {
  const host = (window as Window & {
    xhs?: { miniTool?: { getWindowInfo?: () => Promise<WindowInfo> } };
  }).xhs?.miniTool;
  if (!host) return;

  const root = document.documentElement;
  root.classList.add('xhs-host');
  if (typeof host.getWindowInfo !== 'function') return;
  let revision = 0;

  function refresh() {
    const current = ++revision;
    const timeout = window.setTimeout(() => {
      if (revision === current) revision++;
    }, 1000);
    void Promise.resolve().then(() => host!.getWindowInfo!()).then(info => {
      if (current !== revision || !info) return;
      const buttons = info.menuButtons;
      const visible = (rect?: Rectangle) => !!rect && (rect.width ?? 0) > 0 && (rect.height ?? 0) > 0;
      const rectangles = visible(buttons?.capsule) ? [buttons?.capsule] : [buttons?.back, buttons?.me, buttons?.share];
      const bottom = Math.max(
        Number(info.safeArea?.top) || 0,
        Number(info.statusBarHeight) || 0,
        ...rectangles.filter(visible).map(rect => Number(rect?.bottom) || 0),
      );
      root.style.setProperty('--host-top', Math.max(114, Math.ceil(bottom) + 14) + 'px');
    }).catch(() => {}).then(() => clearTimeout(timeout));
  }

  refresh();
  window.addEventListener('resize', refresh);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
}
