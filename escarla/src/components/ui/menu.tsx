"use client";

import { DropdownMenu } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Menu({
  trigger, align = "end", children, tone = "paper",
}: {
  trigger: ReactNode;
  align?: "start" | "end";
  children: ReactNode;
  tone?: "paper" | "ink";
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          data-tone={tone}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className="z-50 min-w-56 animate-fade-in rounded-md border border-line bg-raised py-2 text-ink shadow-float"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const item =
  "flex min-h-11 w-full cursor-pointer select-none items-center gap-3 px-4 text-start text-[0.9375rem] outline-none data-highlighted:bg-ink/[0.06] data-disabled:opacity-45 [&_svg]:size-[1.125rem] [&_svg]:text-muted";

export function MenuItem({ className, tone, ...props }: ComponentProps<typeof DropdownMenu.Item> & { tone?: "danger" }) {
  return <DropdownMenu.Item className={cn(item, tone === "danger" && "text-danger [&_svg]:text-danger", className)} {...props} />;
}

export const MenuSeparator = () => <DropdownMenu.Separator className="my-2 h-px bg-line" />;
