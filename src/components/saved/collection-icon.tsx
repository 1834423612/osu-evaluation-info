"use client";
import { Icon } from "@iconify/react";
import { collectionIconData } from "@/lib/saved/collection-icon-catalog";
export function CollectionIcon({
  icon,
  size = 16,
  className,
}: {
  icon?: string;
  size?: number;
  className?: string;
}) {
  return (
    <Icon
      className={className}
      icon={collectionIconData(icon)}
      width={size}
      height={size}
      aria-hidden="true"
    />
  );
}
