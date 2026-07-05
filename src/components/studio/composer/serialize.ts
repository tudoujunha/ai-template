/**
 * Composer 值模型 + 序列化契约(逐字落地 A2-composer.md §5)。
 *
 * 这是「首页 composer → 出片层 / A3 stash / /studio」三方共享的稳定接口:
 * ComposerValue 是 composer 内部富文档友好的受控值;serializeComposer 把它拍平成
 * GenerationRequest(prompt 文本 + 两角色图 R2 URL + 出片设置)。两张图恒作全能参考,
 * 故无 referenceMode 字段。纯逻辑、无 React / 无服务端依赖,可从任意层安全 import。
 */

import type {
  AspectRatio,
  Duration,
  Resolution,
} from '@/components/studio/types';

/** 两个固定角色槽(A2 §3)。 */
export type MentionRole = 'product' | 'avatar';

// Tiptap JSON 文档的最小形状(与 @tiptap/react 产出对齐;mention 由 extension-mention 驱动)。
export type RichTextNode = { type: 'text'; text: string };
export type RichMentionNode = {
  type: 'mention';
  attrs: { id: MentionRole; label: string };
};
export type RichInlineNode = RichTextNode | RichMentionNode;
export type RichBlockNode = { type: 'paragraph'; content?: RichInlineNode[] };
export type RichDoc = { type: 'doc'; content?: RichBlockNode[] };

/** 受控值(composer 内部,富文档友好)——A2 §5。 */
export type ComposerValue = {
  doc: RichDoc;
  refs: {
    product?: { url: string } | null;
    avatar?: { url: string } | null;
  };
  model: string;
  aspectRatio: AspectRatio;
  resolution: Resolution;
  duration: Duration;
};

/** 提交序列化产出 = 出片层 / A3 交接契约——A2 §5。 */
export type GenerationRequest = {
  promptText: string;
  refs: Array<{ role: MentionRole; url: string; mentions: number }>;
  model: string;
  aspectRatio: AspectRatio;
  resolution: Resolution;
  duration: Duration;
};

/** mention 节点 → promptText 里的稳定占位标记(如 「@虚拟人」)。 */
function mentionMarker(node: RichMentionNode): string {
  return `@${node.attrs.label}`;
}

/**
 * 纯函数:doc 扁平成文本(mention 落稳定标记),refs 收敛成 {role,url,mentions}。
 * 只输出「已上传图」的角色;mentions = 该角色在文中被 @ 的次数。
 */
export function serializeComposer(value: ComposerValue): GenerationRequest {
  const mentionCounts: Record<MentionRole, number> = { product: 0, avatar: 0 };
  const blocks = value.doc.content ?? [];

  const lines = blocks.map((block) => {
    const inline = block.content ?? [];
    return inline
      .map((node) => {
        if (node.type === 'mention') {
          mentionCounts[node.attrs.id] += 1;
          return mentionMarker(node);
        }
        return node.text;
      })
      .join('');
  });

  const promptText = lines.join('\n').trim();

  const roles: MentionRole[] = ['product', 'avatar'];
  const refs = roles
    .map((role) => {
      const ref = value.refs[role];
      if (!ref?.url) return null;
      return { role, url: ref.url, mentions: mentionCounts[role] };
    })
    .filter(
      (r): r is { role: MentionRole; url: string; mentions: number } =>
        r !== null
    );

  return {
    promptText,
    refs,
    model: value.model,
    aspectRatio: value.aspectRatio,
    resolution: value.resolution,
    duration: value.duration,
  };
}
