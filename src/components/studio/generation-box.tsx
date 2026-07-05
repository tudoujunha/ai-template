/**
 * GenerationBox — Video 模式生成框(受控,纯 props,无 i18n)。复刻 pollo marketing-studio。
 *
 * 设计 spec §5.1 / §6.2 + pollo 真机:
 *  - 左 rail:Video(active)/ Agent(点击切到 Agent 模式,onModeChange)。
 *  - 参考区三槽:UGC(选中样例视频,自动循环播放)/ Product / Avatar(只读)。
 *  - 右上角 clear(橡皮)→ 清空回默认(onClear)。
 *  - prompt textarea(受控)。
 *  - 控制条 pills(Aspect/Length/Resolution/Output)→ 同一 GenerationSettingsPopover。
 *  - Generate(CreditBadge 显示 costLabel)。
 *
 * §6.2 GenerationBoxProps 不变;组件额外接 labels / onModeChange / onClear(展示+模式切换)。
 */
import { Bot, Eraser, Video as VideoIcon } from 'lucide-react';

import type { RefRequirement, VideoModelDef } from '@/config/ai/video-models';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

import { CreditBadge } from './credit-badge';
import {
  GenerationSettingsPopover,
  type SettingsLabels,
} from './generation-settings-popover';
import { ModelSelector } from './model-selector';
import { RefSlot } from './ref-slot';
import type { GenerationBoxProps, StudioMode } from './types';

/** 容器下传的全部展示文案(i18n 在容器层)。 */
export type GenerationBoxLabels = {
  promptPlaceholder: string;
  modeVideo: string;
  modeAgent: string;
  refUgc: string;
  refProduct: string;
  refAvatar: string;
  generate: string;
  clear: string;
  settings: SettingsLabels;
  /** T8 填充:模型选择器标签。 */
  modelLabel?: string;
};

export type GenerationBoxComponentProps = GenerationBoxProps & {
  labels: GenerationBoxLabels;
  onModeChange(mode: StudioMode): void;
  onClear(): void;
  className?: string;
  /** T8 填充:可选模型列表;未传时不渲染选择器。 */
  models?: VideoModelDef[];
  /** T8 填充:模型切换回调。 */
  onModelChange?(id: string): void;
  /** T8 填充:图片/视频参考槽的可用性状态。 */
  refState?: { image: RefRequirement; video: RefRequirement };
  /** T8 填充:图片槽不可用时的提示文案。 */
  noImageHint?: string;
  /** 是否渲染模型选择器(默认 false,T8 置为 true)。 */
  showSelector?: boolean;
  /** T8 填充:模型显示名格式化函数。 */
  modelLabel?(m: VideoModelDef): string;
};

/** pill 文案格式化(控制条短摘要)。 */
const fmtAspect = (a: string) => a;
const fmtLength = (d: number) => `${d}s`;
const fmtResolution = (r: string) => r;
const fmtOutput = (n: number) => `×${n}`;

/** UGC 槽:选中样例的来源视频(自动静音循环播放);无选中为占位。 */
function SourceSlot({
  label,
  source,
}: {
  label: string;
  source?: { cover: string; coverVideo: string } | null;
}) {
  return (
    <div className="flex shrink-0 flex-col items-center gap-1 text-center select-none">
      <div className="border-border bg-muted relative size-12 overflow-hidden rounded-lg border">
        {source ? (
          <video
            src={source.coverVideo}
            poster={source.cover}
            muted
            loop
            autoPlay
            playsInline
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

export function GenerationBox({
  value,
  onChange,
  expanded,
  onExpandedChange,
  settingsOpen,
  onSettingsOpenChange,
  drawerOpen: _drawerOpen,
  onDrawerOpenChange: _onDrawerOpenChange,
  capabilities,
  onGenerate,
  canGenerate,
  isGenerating,
  costLabel,
  labels,
  onModeChange,
  onClear,
  className,
  models,
  onModelChange,
  refState,
  noImageHint,
  showSelector = false,
  modelLabel,
}: GenerationBoxComponentProps) {
  const handleBarClick = () => {
    if (!expanded) onExpandedChange(true, 'bar-click');
  };

  return (
    <div
      data-expanded={expanded}
      className={cn(
        'border-border bg-card text-card-foreground rounded-2xl border shadow-lg',
        'transition-all duration-200',
        className
      )}
      onClick={handleBarClick}
    >
      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-stretch">
        {/* 左 rail:Video(active)/ Agent(切模式) */}
        <div
          className="flex shrink-0 flex-row gap-1.5 sm:flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-pressed="true"
            className={cn(
              'flex flex-col items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
              'bg-primary text-primary-foreground border-transparent'
            )}
          >
            <VideoIcon className="size-4" aria-hidden="true" />
            {labels.modeVideo}
          </button>
          <button
            type="button"
            aria-pressed="false"
            onClick={() => onModeChange('agent')}
            className={cn(
              'flex flex-col items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
              'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <Bot className="size-4" aria-hidden="true" />
            {labels.modeAgent}
          </button>
        </div>

        {/* 主体:参考区 + prompt + 控制条 */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* 模型选择器(T8 传 showSelector=true 才渲染) */}
          {showSelector && models && onModelChange && (
            <div onClick={(e) => e.stopPropagation()}>
              <ModelSelector
                models={models}
                value={value.model}
                onChange={onModelChange}
                label={labels.modelLabel ?? ''}
                modelLabel={modelLabel ?? ((mm) => mm.id)}
              />
            </div>
          )}

          {/* 顶行:三参考槽(UGC 视频 / Product / Avatar)+ 右上 clear */}
          <div
            className="flex items-start gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={cn(
                'flex items-start gap-3',
                refState?.image.mode === 'none' &&
                  'pointer-events-none opacity-40'
              )}
            >
              <SourceSlot label={labels.refUgc} source={value.source} />
              <RefSlot
                name="product"
                label={labels.refProduct}
                reference={value.product}
              />
              <RefSlot
                name="avatar"
                label={labels.refAvatar}
                reference={value.avatar}
              />
            </div>
            {refState?.image.mode === 'none' && noImageHint && (
              <span className="text-muted-foreground self-center text-[11px]">
                {noImageHint}
              </span>
            )}
            <button
              type="button"
              aria-label={labels.clear}
              title={labels.clear}
              onClick={onClear}
              className="text-muted-foreground hover:bg-muted hover:text-foreground ml-auto rounded-md p-1.5 transition-colors"
            >
              <Eraser className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* prompt:受控,自适应高度 */}
          <Textarea
            value={value.prompt}
            placeholder={labels.promptPlaceholder}
            // 固定高 + 内部滚动:打字不改变框高 → motion layout 只在展开/折叠时形变。
            className="h-24 resize-none overflow-y-auto border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            onChange={(e) => onChange({ ...value, prompt: e.target.value })}
            onFocus={() => onExpandedChange(true, 'focus')}
            onBlur={() => onExpandedChange(false, 'blur')}
            onClick={(e) => e.stopPropagation()}
          />

          {/* 控制条:+ 装饰 | 4 pills(同一弹层) | Generate */}
          <div
            className="flex flex-wrap items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <span
              aria-hidden="true"
              className="border-border text-muted-foreground inline-flex size-8 items-center justify-center rounded-full border text-lg select-none"
            >
              +
            </span>

            <GenerationSettingsPopover
              value={value}
              onChange={onChange}
              capabilities={capabilities}
              open={settingsOpen}
              onOpenChange={onSettingsOpenChange}
              labels={labels.settings}
              trigger={
                <span className="flex flex-wrap items-center gap-1.5">
                  {capabilities.aspectRatios.length > 0 && (
                    <SettingPill text={fmtAspect(value.aspectRatio)} />
                  )}
                  <SettingPill text={fmtLength(value.duration)} />
                  {capabilities.resolutions.length > 0 && (
                    <SettingPill text={fmtResolution(value.resolution)} />
                  )}
                  {capabilities.outputNumbers.length > 0 && (
                    <SettingPill text={fmtOutput(value.outputNumber)} />
                  )}
                </span>
              }
            />

            <div className="ml-auto">
              <Button
                type="button"
                disabled={!canGenerate || isGenerating}
                onClick={(e) => {
                  e.stopPropagation();
                  onGenerate(value);
                }}
              >
                <span className="flex items-center gap-2">
                  {labels.generate}
                  <CreditBadge
                    credits={costLabel.credits}
                    original={costLabel.original}
                    discountText={costLabel.discountText}
                  />
                </span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 控制条上的设置 pill(纯视觉摘要;点击由外层 PopoverTrigger 接管)。 */
function SettingPill({ text }: { text: string }) {
  return (
    <span className="border-border bg-muted/40 text-foreground inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium">
      {text}
    </span>
  );
}
