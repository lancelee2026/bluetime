type FollowResult = { follow_status: number };
type FollowHost = {
  followAuthor?: () => Promise<FollowResult>;
  getFollowStatus?: () => Promise<FollowResult>;
};

export function installDiveEntry(onEnter: () => void) {
  const host = (window as Window & { xhs?: { miniTool?: FollowHost } }).xhs?.miniTool;
  if (!host) return;

  const stage = document.querySelector<HTMLElement>('#dive-stage')!;
  const entry = document.querySelector<HTMLElement>('#dive-entry')!;
  const enter = entry.querySelector<HTMLButtonElement>('#enter-water')!;
  const follow = entry.querySelector<HTMLButtonElement>('#follow-author')!;
  const notice = entry.querySelector<HTMLElement>('#follow-notice')!;
  let pending = false;
  let touchedFollow = false;

  stage.classList.add('at-entry');
  entry.hidden = false;
  enter.addEventListener('click', () => {
    stage.classList.remove('at-entry');
    entry.hidden = true;
    onEnter();
  }, { once: true });

  if (typeof host.followAuthor !== 'function') {
    follow.disabled=true;
    notice.textContent='当前客户端暂不支持关注';
    return;
  }

  if (typeof host.getFollowStatus === 'function') {
    void Promise.resolve().then(() => host.getFollowStatus!()).then(result => {
      if (!touchedFollow && (result.follow_status === 1 || result.follow_status === 2)){
        follow.disabled=true;
        follow.textContent=result.follow_status===1?'已关注作者':'你是作者';
      }
    }).catch(() => {});
  }

  follow.addEventListener('click', async () => {
    if (pending || entry.hidden) return;
    touchedFollow = pending = true;
    follow.disabled = true;
    notice.textContent = '';
    try {
      const result = await host.followAuthor!();
      if (result.follow_status === 1 || result.follow_status === 2) {
        follow.textContent=result.follow_status===1?'已关注作者':'你是作者';
        if (result.follow_status === 1) notice.textContent = '已关注';
      } else {
        notice.textContent = '暂时无法关注';
      }
    } catch (failure) {
      const code = (failure as { errCode?: number } | null)?.errCode;
      if (code === 15404) notice.textContent = '今日关注次数已达上限';
      else if (code !== 20002 && code !== 10003) notice.textContent = '暂时无法关注';
    } finally {
      pending=false;
      follow.disabled=follow.textContent!=='关注作者';
    }
  });
}
