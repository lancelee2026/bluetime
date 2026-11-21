export interface PostNoteOptions {
  title?: string;
  content?: string;
  tags?: string;
  mediaInfo: {
    image_resources: Array<{ url: string }>;
  };
}

interface MiniToolBridge {
  postNote(options: PostNoteOptions): Promise<{ errMsg?: string }>;
}

declare global {
  interface Window {
    xhs?: { miniTool?: Partial<MiniToolBridge> };
  }
}

export type PostNoteResult =
  | { status: 'opened' }
  | { status: 'unavailable' }
  | { status: 'failed'; message: string };

export async function postNote(options: PostNoteOptions): Promise<PostNoteResult> {
  if (options.title && [...options.title].length > 20) {
    return { status: 'failed', message: '发笔记标题不能超过 20 字' };
  }
  if (options.content && [...options.content].length > 1000) {
    return { status: 'failed', message: '发笔记正文不能超过 1000 字' };
  }
  if (!options.mediaInfo.image_resources.length || options.mediaInfo.image_resources.length > 18) {
    return { status: 'failed', message: '发笔记需要 1–18 张结果图' };
  }
  if (options.mediaInfo.image_resources.some(({ url }) => /^https?:\/\//i.test(url))) {
    return { status: 'failed', message: '发笔记图片必须是本地路径或 data URI' };
  }
  const bridge = window.xhs && window.xhs.miniTool && window.xhs.miniTool.postNote;
  if (!bridge) return { status: 'unavailable' };
  try {
    const response = await bridge.call(window.xhs!.miniTool, options);
    const errMsg = typeof response?.errMsg === 'string' ? response.errMsg.trim() : '';
    if (errMsg && !/(?:^|:)ok(?:$|\s)/i.test(errMsg)) {
      return { status: 'failed', message: /cancel/i.test(errMsg) ? '用户取消了发笔记' : errMsg };
    }
    return { status: 'opened' };
  } catch (error) {
    const message = error instanceof Error ? error.message : '用户取消或发布页暂时不可用';
    return { status: 'failed', message };
  }
}
