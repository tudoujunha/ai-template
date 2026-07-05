/**
 * CreditBadge — Generate 按钮里的积分价(纯 props,无 i18n)。
 *
 * 设计 spec §1.2 / §5.7:固定形如 `240 (300)` + `20% OFF`。
 * 数据来自 GenerationBoxProps.costLabel(`{ credits, original?, discountText? }`)。
 * 纯展示,不可交互。
 */
import { cn } from '@/lib/utils';

export type CreditBadgeProps = {
  credits: number;
  /** 原价(划线);省略则不显示。 */
  original?: number;
  /** 折扣文案(如 "20% OFF");省略则不显示。 */
  discountText?: string;
  className?: string;
};

export function CreditBadge({
  credits,
  original,
  discountText,
  className,
}: CreditBadgeProps) {
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {/* ✦ 钻石符号:与 pollo 一致的积分视觉提示 */}
      <span aria-hidden="true" className="opacity-90">
        ✦
      </span>
      <span className="font-semibold tabular-nums">{credits}</span>
      {original != null ? (
        <span className="text-xs tabular-nums line-through opacity-60">
          ({original})
        </span>
      ) : null}
      {discountText ? (
        <span className="rounded-sm bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase">
          {discountText}
        </span>
      ) : null}
    </span>
  );
}
