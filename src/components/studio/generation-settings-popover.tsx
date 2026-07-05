/**
 * GenerationSettingsPopover — 单弹层 4 组生成设置(纯 props,无 i18n)。
 *
 * 设计 spec §5.3 / §1.2:控制条上任一 pill(Aspect/Length/Resolution/Output)点开**同一弹层**;
 * 弹层内 4 组用 OptionChipGroup 渲染,选项集来自 `capabilities`;选中即时上抛 `onChange`。
 * 开合**受控**(`open`/`onOpenChange`)→ 容器据此进 lock(spec §6.2)。
 *
 * trigger 由调用方(GenerationBox)经 `trigger` 注入(控制条 pills 即 trigger 内容)。
 */
import { cn } from '@/lib/utils';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

import { OptionChipGroup } from './option-chip-group';
import type {
  AspectRatio,
  Duration,
  GenerationValue,
  Resolution,
} from './types';

export type SettingsLabels = {
  aspectRatio: string;
  videoLength: string;
  resolution: string;
  outputNumber: string;
};

export type GenerationSettingsPopoverProps = {
  value: GenerationValue;
  onChange(next: GenerationValue): void;

  capabilities: {
    aspectRatios: AspectRatio[];
    durations: Duration[];
    resolutions: Resolution[];
    outputNumbers: Array<1 | 2 | 3 | 4>;
  };

  /** 受控开合(spec §6.2:overlay 受控 → 容器维护 lock)。 */
  open: boolean;
  onOpenChange(open: boolean): void;

  /** 4 组的无障碍/标题文案(i18n 在容器层)。 */
  labels: SettingsLabels;

  /** 触发器内容(控制条 pills);点击即开弹层。 */
  trigger: React.ReactNode;

  className?: string;
};

/** 时长格式化:`15` → `15s`。 */
const formatDuration = (d: Duration) => `${d}s`;
/** 输出数量:直接数字。 */
const formatOutput = (n: 1 | 2 | 3 | 4) => String(n);

export function GenerationSettingsPopover({
  value,
  onChange,
  capabilities,
  open,
  onOpenChange,
  labels,
  trigger,
  className,
}: GenerationSettingsPopoverProps) {
  return (
    <Popover
      open={open}
      // base-ui onOpenChange 第二参为 eventDetails,这里只透传布尔。
      onOpenChange={(next) => onOpenChange(next)}
    >
      <PopoverTrigger
        // 触发器是控制条 pills 容器;render 注入为子元素。
        className={cn('outline-none', className)}
      >
        {trigger}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        sideOffset={8}
        className="w-80 gap-3.5"
      >
        {capabilities.aspectRatios.length > 0 && (
          <SettingsGroup label={labels.aspectRatio}>
            <OptionChipGroup<AspectRatio>
              label={labels.aspectRatio}
              options={capabilities.aspectRatios}
              value={value.aspectRatio}
              onChange={(aspectRatio) => onChange({ ...value, aspectRatio })}
            />
          </SettingsGroup>
        )}

        <SettingsGroup label={labels.videoLength}>
          <OptionChipGroup<Duration>
            label={labels.videoLength}
            options={capabilities.durations}
            value={value.duration}
            onChange={(duration) => onChange({ ...value, duration })}
            formatOption={formatDuration}
          />
        </SettingsGroup>

        {capabilities.resolutions.length > 0 && (
          <SettingsGroup label={labels.resolution}>
            <OptionChipGroup<Resolution>
              label={labels.resolution}
              options={capabilities.resolutions}
              value={value.resolution}
              onChange={(resolution) => onChange({ ...value, resolution })}
            />
          </SettingsGroup>
        )}

        {capabilities.outputNumbers.length > 0 && (
          <SettingsGroup label={labels.outputNumber}>
            <OptionChipGroup<1 | 2 | 3 | 4>
              label={labels.outputNumber}
              options={capabilities.outputNumbers}
              value={value.outputNumber}
              onChange={(outputNumber) => onChange({ ...value, outputNumber })}
              formatOption={formatOutput}
            />
          </SettingsGroup>
        )}
      </PopoverContent>
    </Popover>
  );
}

function SettingsGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted-foreground text-xs font-medium">{label}</span>
      {children}
    </div>
  );
}
