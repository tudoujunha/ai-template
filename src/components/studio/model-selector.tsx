import type { VideoModelDef } from '@/config/ai/video-models';

export function ModelSelector({
  models,
  value,
  onChange,
  label,
  modelLabel,
}: {
  models: VideoModelDef[];
  value: string;
  onChange(id: string): void;
  label: string;
  modelLabel(m: VideoModelDef): string;
}) {
  const families = Array.from(new Set(models.map((m) => m.family)));
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        className="border-border bg-muted/40 text-foreground rounded-md border px-2 py-1 text-xs"
      >
        {families.map((fam) => (
          <optgroup key={fam} label={fam}>
            {models
              .filter((m) => m.family === fam)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {modelLabel(m)}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
