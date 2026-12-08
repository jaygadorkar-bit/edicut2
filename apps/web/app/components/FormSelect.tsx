import type { ReactNode } from "react";
import { Select } from "./Select";

export type FormSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  icon?: ReactNode;
};

/** Compatibility API for project forms; menus share the same accessible control. */
export function FormSelect({
  id,
  name,
  value,
  options,
  onChange,
  required,
  disabled,
  invalid,
  describedBy,
  className,
}: {
  id: string;
  name: string;
  value: string;
  options: FormSelectOption[];
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
}) {
  const hasIcons = options.some((option) => option.icon !== undefined);
  const iconByValue = hasIcons
    ? new Map(options.map((option) => [option.value, option.icon]))
    : null;
  return (
    <Select
      id={id}
      name={name}
      value={value}
      disabled={disabled}
      required={required}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      aria-labelledby={`${id}-label`}
      className={className}
      renderOption={
        iconByValue
          ? (option) => {
              const icon = iconByValue.get(option.value);
              return (
                <span className="inline-flex items-center gap-2.5">
                  {icon ? (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true">
                      {icon}
                    </span>
                  ) : null}
                  <span>{option.label}</span>
                </span>
              );
            }
          : undefined
      }
      onChange={(event) => onChange(event.currentTarget.value)}
    >
      {options.map((option) => (
        <option
          key={option.value}
          value={option.value}
          disabled={option.disabled}
        >
          {option.label}
        </option>
      ))}
    </Select>
  );
}
