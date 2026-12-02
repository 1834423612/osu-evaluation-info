"use client";
import {
  Children,
  isValidElement,
  useState,
  useCallback,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";
import { cn } from "@/lib/utils";
import { useRef } from "react";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { analyticsPath } from "@/lib/analytics/privacy";
type Props = Omit<
  ComponentProps<"button">,
  "value" | "defaultValue" | "onChange" | "children"
> & {
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  required?: boolean;
  valueClassName?: string;
  renderOption?: (value: string) => ReactNode;
  optionIcon?: (value: string) => ReactNode;
  children: ReactNode;
};
/** Shared styled choices with native form submission and Radix keyboard navigation. */
export function ChoiceSelect({
  value,
  defaultValue,
  onValueChange,
  name,
  required,
  disabled,
  children,
  className,
  valueClassName,
  optionIcon,
  renderOption,
  ...props
}: Props) {
  const emptyValue = "__choice_empty__";
  const encode = (value: string | number | readonly string[] | undefined) =>
    value == null ? undefined : String(value) || emptyValue;
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [privateOptions, setPrivateOptions] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const bindTrigger = useCallback((node: HTMLButtonElement | null) => {
    trigger.current = node;
    setPortal(node?.closest<HTMLElement>("[data-debug-tools]") ?? null);
    setPrivateOptions(
      Boolean(node?.closest("[data-telemetry-private], .rr-block")),
    );
  }, []);
  const options = Children.toArray(children).filter(
    isValidElement<ComponentProps<"option">>,
  );
  return (
    <Select
      key={defaultValue == null ? undefined : encode(defaultValue)}
      name={name}
      required={required}
      disabled={disabled}
      value={value == null ? undefined : encode(value)}
      defaultValue={defaultValue == null ? undefined : encode(defaultValue)}
      onValueChange={(value) => {
        onValueChange?.(value === emptyValue ? "" : value);
        trackUmamiEvent("ui_interaction", {
          action: "select_change",
          control: "choice_select",
          area:
            trigger.current
              ?.closest("[data-analytics-area]")
              ?.getAttribute("data-analytics-area") ?? "selection",
          path: analyticsPath(window.location.pathname),
        });
      }}
    >
      <SelectTrigger
        {...props}
        disabled={disabled}
        data-choice-select
        className={cn(
          "w-fit max-w-full min-w-0 justify-self-start bg-card text-left text-foreground [box-shadow:none] hover:border-muted-foreground/50",
          className,
        )}
        ref={bindTrigger}
      >
        <SelectValue
          className={cn(
            "overflow-hidden text-ellipsis whitespace-nowrap",
            valueClassName,
          )}
        />
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="start"
        portalContainer={portal}
        className={cn(
          "z-[8510] w-max max-w-[calc(100vw-24px)] min-w-32 rounded-lg border-border bg-card shadow-popover [&_[data-highlighted]]:bg-muted [&_[data-slot=select-item]]:min-h-10 max-sm:[&_[data-slot=select-item]]:min-h-9 max-sm:[&_[data-slot=select-item]]:text-[0.8125rem] [&_[data-slot=select-item]]:text-control [&_[data-slot=select-item]]:whitespace-normal [&_[data-state=checked]]:font-medium [&_[data-state=checked]]:text-primary",
          privateOptions && "rr-block",
        )}
        collisionPadding={10}
      >
        {options.map((option, index) => {
          const label = option.props.children;
          const optionValue = String(option.props.value ?? label);
          return (
            <SelectItem
              key={option.key ?? index}
              value={encode(optionValue)!}
              textValue={option.props.label}
              leadingIcon={optionIcon?.(optionValue)}
              disabled={option.props.disabled}
              data-choice-value={optionValue}
            >
              {renderOption ? renderOption(optionValue) : label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
