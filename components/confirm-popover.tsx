"use client"

import { Popover } from "@base-ui/react/popover"
import type { ReactElement, RefObject } from "react"
import { Button } from "@/components/ui/button"

// 되돌리기 어려운 동작(삭제, 나가기, 연결 해제, 탈퇴)은 모두 이 확인 하나로 묻는다.
// 누른 버튼 아래에 떠서 주변 배치를 밀지 않고, 바깥을 누르거나 Esc를 누르면 닫힌다.
// trigger를 주면 그 요소가 여닫고, 메뉴 항목처럼 누른 요소가 사라지는 경우에는 anchor 아래에 띄운다.
export function ConfirmPopover({ open, onOpenChange, trigger, anchor, title, description, confirmLabel, pending, onConfirm }: {
  open: boolean
  onOpenChange(open: boolean): void
  trigger?: ReactElement
  anchor?: RefObject<Element | null>
  title: string
  description: string
  confirmLabel: string
  pending: boolean
  onConfirm(): void
}) {
  return (
    <Popover.Root open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next) }}>
      {trigger && <Popover.Trigger render={trigger} />}
      <Popover.Portal>
        <Popover.Positioner anchor={anchor} align="end" sideOffset={8} className="z-50">
          <Popover.Popup className="w-[min(20rem,calc(100vw-2rem))] rounded-2xl bg-popover p-4 text-popover-foreground shadow-overlay ring-1 ring-foreground/[0.065] outline-none">
            <Popover.Title className="text-sm font-semibold">{title}</Popover.Title>
            <Popover.Description className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</Popover.Description>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={pending}>취소</Button>
              <Button type="button" variant="destructive" size="sm" onClick={onConfirm} disabled={pending} aria-busy={pending}>{confirmLabel}</Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
