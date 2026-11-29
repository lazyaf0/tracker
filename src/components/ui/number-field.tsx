import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function NumberField({
  id,
  value,
  onChange,
  min,
  max,
  step,
  required,
  invalid,
  placeholder,
  className
}: {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
  invalid?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(value ? String(value) : "");
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value ? String(value) : "");
  }, [value]);

  return (
    <Input
      id={id}
      type="text"
      inputMode={step && step < 1 ? "decimal" : "numeric"}
      value={text}
      placeholder={placeholder}
      required={required}
      aria-invalid={invalid || undefined}
      className={cn(invalid && "border-destructive focus-visible:ring-destructive", className)}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        if (!next.trim()) {
          onChange(0);
          return;
        }
        const parsed = Number(next);
        if (Number.isFinite(parsed)) onChange(parsed);
      }}
      onBlur={() => {
        focused.current = false;
        if (!text.trim()) {
          onChange(0);
          return;
        }
        const parsed = Number(text);
        if (!Number.isFinite(parsed)) {
          setText(value ? String(value) : "");
          return;
        }
        const bounded = min !== undefined ? Math.max(min, parsed) : parsed;
        const final = max !== undefined ? Math.min(max, bounded) : bounded;
        if (final !== parsed) {
          onChange(final);
          setText(String(final));
        }
      }}
    />
  );
}
