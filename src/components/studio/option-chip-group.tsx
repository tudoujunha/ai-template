/**
 * OptionChipGroup — 受控单选 chip 组(纯 props,无 i18n)。
 *
 * 设计 spec §5.3:设置弹层里的 4 组(Aspect/Length/Resolution/Output)各用一组 chip;
 * 选项集来自 `capabilities`,选中即时上抛 `onChange`。
 *
 * 用纯 <button> 而非 toggle-group:本仓库 base-ui ToggleGroup 是数组型(多选语义),
 * 这里需要严格单选 + 必选(不可全部取消),纯 button 组语义更准、与 CategoryTabs 一致。
 * 装饰性,但仍是可交互控件 → 进 tab order;用 role="radiogroup"/"radio" 暴露单选语义。
 */
import { cn } from '@/lib/utils';

export type OptionChipGroupProps<T extends string | number> = {
  /** 该组的无障碍标签(如 "Aspect Ratio");容器传入(i18n 在容器层)。 */
  label: string;
  options: readonly T[];
  value: T;
  onChange(next: T): void;
  /** 选项 → 展示文案;默认 String(option)。 */
  formatOption?(option: T): string;
  className?: string;
};

export function OptionChipGroup<T extends string | number>({
  label,
  options,
  value,
  onChange,
  formatOption,
  className,
}: OptionChipGroupProps<T>) {
  const fmt = formatOption ?? ((o: T) => String(o));
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex flex-wrap gap-1.5', className)}
    >
      {options.map((option) => {
        const selected = option === value;
        return (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={selected}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
              'focus-visible:ring-ring/50 outline-none focus-visible:ring-2',
              selected
                ? 'bg-primary text-primary-foreground border-transparent'
                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
            onClick={() => onChange(option)}
          >
            {fmt(option)}
          </button>
        );
      })}
    </div>
  );
}
