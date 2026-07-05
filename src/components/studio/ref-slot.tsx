/**
 * RefSlot — 参考图槽(只读展示,纯 props,无 i18n)。
 *
 * 设计 spec §5.1 / §6:本期参考槽**只读**(砍上传),展示选中样例的 product/avatar 图;
 * 无图时显示占位。非交互 → **不进 tab order**(spec §5.7)。
 *
 * 接缝(spec §6.2):预留 `onReferencePick(name, file)`;本期不挂逻辑(D2/D4 文档化分歧)。
 * 真实上传(replace/remove/uploading/error)未来扩展本组件,不在零改动承诺内。
 */
import { cn } from '@/lib/utils';

import type { GenerationRef } from './types';

export type RefSlotProps = {
  name: 'product' | 'avatar';
  /** 展示标签(如 "Product");容器传入(i18n 在容器层)。 */
  label: string;
  /** 当前参考图;null = 空槽(占位)。 */
  reference?: GenerationRef | null;
  /**
   * 预留:未来真实上传的回调。本期不传 → 槽保持纯展示、不可交互。
   * 传入时也仅作接缝声明,本组件不渲染交互控件(扩展时再加)。
   */
  onReferencePick?(name: 'product' | 'avatar', file: File): void;
  className?: string;
};

/** GenerationRef 取可显示的图片 URL(remote.url / local.previewUrl)。 */
function refImageUrl(ref?: GenerationRef | null): string | null {
  if (!ref) return null;
  return ref.kind === 'remote' ? ref.url : ref.previewUrl;
}

export function RefSlot({ name, label, reference, className }: RefSlotProps) {
  const imageUrl = refImageUrl(reference);
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-1 text-center select-none',
        className
      )}
    >
      <div
        // 只读 → 非交互、不进 tab order。有图时让内层 <img alt> 承担 image 语义
        // (避免外层 role=img+aria-label 与内层 alt 双重命名);无图时整槽对 AT 隐藏。
        aria-hidden={imageUrl ? undefined : true}
        className={cn(
          'border-border bg-muted relative size-12 overflow-hidden rounded-lg border',
          !imageUrl && 'border-dashed'
        )}
      >
        {imageUrl ? (
          // 只读展示,直接 <img>(非 next/image;站点为 TanStack Start)。
          <img
            src={imageUrl}
            alt={label}
            loading="lazy"
            decoding="async"
            className="size-full object-cover"
          />
        ) : (
          <span className="text-muted-foreground/50 absolute inset-0 flex items-center justify-center text-lg">
            +
          </span>
        )}
      </div>
      <span className="text-muted-foreground text-[11px]">{label}</span>
    </div>
  );
}
