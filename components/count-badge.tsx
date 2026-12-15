import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

// 안 읽은 메시지, 알림, 받은 친구 요청 수는 모두 이 배지 하나로 보여 준다. 99개가 넘으면 99+.
// 아이콘 위에 겹칠 때는 className으로 위치와 바깥 테두리(ring)만 더한다.
export function CountBadge({ count, className, ...props }: { count: number } & Omit<ComponentProps<"span">, "children">) {
  return (
    <span
      className={cn("inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none tabular-nums text-primary-foreground", className)}
      {...props}
    >
      {count > 99 ? "99+" : count}
    </span>
  )
}
