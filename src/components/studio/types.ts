/**
 * Studio 共享类型 — 唯一真相源(逐字落地 design spec §3.4 / §5.2 / §6)。
 *
 * 这些类型被 G2(展示区)、G3(生成框)、G4(集成)共同 import。
 * 纯类型文件:不引入任何运行时 / 服务端模块,组件可安全 import。
 */

// ----------------------------------------------------------------------------
// 分类(§1.1 / §3.4)
// ----------------------------------------------------------------------------

/** pollo marketing-studio 分类 code(tRPC categoryCode);见 archive.categoryTags。 */
export type CategoryCode =
  | 'marketing-studio-ugc'
  | 'marketing-studio-money-shot'
  | 'marketing-studio-try-on'
  | 'marketing-studio-tvc'
  | 'marketing-studio-unboxing'
  | 'marketing-studio-product-launch'
  | 'marketing-studio-tutorial'
  | 'marketing-studio-problem-solution'
  | 'marketing-studio-before-after'
  | 'marketing-studio-selling-points';

/** 顶部分类 tab 元数据(pollo `categoryTags`)。`name` 仅作来源参考,UI 文案走 i18n 显式映射。 */
export type CategoryTag = {
  code: CategoryCode;
  /** pollo 原始英文名(参考用,不直接渲染——渲染走 i18n)。 */
  name: string;
  id: number;
};

// ----------------------------------------------------------------------------
// 生成参数枚举(§6.1,逐字)
// ----------------------------------------------------------------------------

export type AspectRatio =
  | '16:9'
  | '4:3'
  | '1:1'
  | '3:4'
  | '9:16'
  | '21:9'
  | '4:5'
  | '5:4'
  | '9:21'
  | 'adaptive';
export type Resolution = '480p' | '720p' | '1080p';
export type Duration = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;

// ----------------------------------------------------------------------------
// 展示数据分层(§3.4)
// ----------------------------------------------------------------------------

/** 区分两类 showcase(§7 关键发现):带 prompt+refs 的示例 case vs 仅占位视频。 */
export type ShowcaseKind = 'example-case' | 'video-only';

/** showcase 卡片字段 — 进首屏(列表用,轻量)。 */
export type ShowcaseListItem = {
  id: string;
  title: string;
  categoryCode: CategoryCode;
  kind: ShowcaseKind;
  /** 海报图(webp/png),独立 <img loading=lazy>。 */
  cover: string;
  /** 预览视频(mp4),按调度挂载。 */
  coverVideo: string;
  meta: {
    width: number;
    height: number;
    aspectRatio: string;
    duration: number;
    hasAudio: boolean;
  };
};

/** showcase 参考图(选样灌入生成框的 product/avatar)。 */
export type ShowcaseRef = {
  name: 'product' | 'avatar';
  type: 'image';
  image: string;
  order: number;
};

/** showcase 详情 — 按需(选中再取);仅 example-case 携带可复现的 parameters。 */
export type ShowcaseDetail = {
  id: string;
  parameters: {
    prompt: string;
    videoModel: string;
    aspectRatio: AspectRatio;
    resolution: Resolution;
    duration: number;
    numOutputs: number;
    refs: ShowcaseRef[];
  };
};

// ----------------------------------------------------------------------------
// 生成框 value / props(§6.1 / §6.2,逐字)
// ----------------------------------------------------------------------------

/**
 * 参考图引用。`'local'` 分支为未来真实上传预留,本期不产出(§6.1)。
 */
export type GenerationRef =
  | { kind: 'remote'; name: 'product' | 'avatar'; url: string }
  | {
      kind: 'local';
      name: 'product' | 'avatar';
      file: File;
      previewUrl: string;
    }; // 'local' 预留,本期不产出

/** 可编辑 UI 值 + 所选模型 id(model);不含模板来源(§6.1)。 */
export type GenerationValue = {
  model: string;
  prompt: string;
  /** 选中样例的来源视频(UGC 槽展示其动图;无选中为 null)。复刻 pollo 第一个参考槽。 */
  source?: { cover: string; coverVideo: string } | null;
  product?: GenerationRef | null;
  avatar?: GenerationRef | null;
  aspectRatio: AspectRatio;
  duration: Duration;
  resolution: Resolution;
  outputNumber: 1 | 2 | 3 | 4;
};

// ----------------------------------------------------------------------------
// 生成框模式 + Agent(URL to Video Ads)形态 —— 复刻 pollo 左侧 rail 双模式
// ----------------------------------------------------------------------------

/** 生成框模式:Video(默认表单)/ Agent(URL → 视频广告)。 */
export type StudioMode = 'video' | 'agent';

/** Agent 模式可编辑值(纯视觉复刻;Generate → 跳注册,不真生成)。 */
export type AgentValue = {
  /** 产品 URL(Amazon / Etsy / eBay / Shopify)。 */
  url: string;
  /** 广告目标描述。 */
  goal: string;
};

/** 受控生成框 props(§6.2,逐字)。后续 goal 必须严格按此实现。 */
export type GenerationBoxProps = {
  value: GenerationValue;
  onChange(next: GenerationValue): void;

  /** 桌面视觉展开(受控)。 */
  expanded: boolean;
  /** 仅组件内用户事件。scroll / select-sample 由容器/grid 直接派给 reducer,不经本回调。 */
  onExpandedChange(next: boolean, reason: 'bar-click' | 'focus' | 'blur'): void;

  /** overlay 受控 → 容器维护 lock。 */
  settingsOpen: boolean;
  onSettingsOpenChange(open: boolean): void;
  /** 移动抽屉受控。 */
  drawerOpen: boolean;
  onDrawerOpenChange(open: boolean): void;

  capabilities: {
    aspectRatios: AspectRatio[];
    durations: Duration[];
    resolutions: Resolution[];
    outputNumbers: Array<1 | 2 | 3 | 4>;
  };

  onGenerate(value: GenerationValue): void;
  /** 本期恒 true(无禁用条件)。 */
  canGenerate: boolean;
  /** 本期恒 false。 */
  isGenerating: boolean;
  /** 本期不用。 */
  errorText?: string | null;
  /** 固定 240 / 300 / 20% OFF。 */
  costLabel: { credits: number; original?: number; discountText?: string };

  /** 预留;本期不传。 */
  onReferencePick?(name: 'product' | 'avatar', file: File): void;
};

// ----------------------------------------------------------------------------
// dock 状态机(§5.2,逐字)
// ----------------------------------------------------------------------------

/** dock reducer state(客户端,post-mount)。 */
export type DockState = {
  /** 首测量 + scroll restoration 落定后 true。 */
  measured: boolean;
  /** matchMedia,post-mount;首帧靠 CSS,不靠它。 */
  viewportMode: 'desktop' | 'mobile';
  /** 双 sentinel + hysteresis 派生。 */
  scrollZone: 'top' | 'grid';
  /** SELECT_SAMPLE 置 true。 */
  selectionPinned: boolean;
  /** BAR_CLICK(点折叠浮条)置 true。 */
  manualExpanded: boolean;
  /** box 内聚焦。 */
  focused: boolean;
  /** 设置 popover(受控)。 */
  settingsOpen: boolean;
  /** 移动抽屉(独立)。 */
  drawerOpen: boolean;
};

/** dock reducer 事件(§5.2)。 */
export type DockEvent =
  | { type: 'USER_SCROLL' }
  | { type: 'SCROLL_ENTER_GRID' }
  | { type: 'SCROLL_LEAVE_GRID' }
  | { type: 'FOCUS_ENTER' }
  | { type: 'FOCUS_LEAVE' }
  | { type: 'SELECT_SAMPLE' }
  | { type: 'BAR_CLICK' }
  | { type: 'SETTINGS_OPEN_CHANGE'; open: boolean }
  | { type: 'DRAWER_OPEN' }
  | { type: 'DRAWER_CLOSE' }
  | { type: 'INITIAL_MEASURE_COMPLETE' }
  | { type: 'VIEWPORT_MODE_CHANGE'; mode: 'desktop' | 'mobile' };
