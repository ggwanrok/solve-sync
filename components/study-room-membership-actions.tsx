"use client"

import { useActionTransition } from "@/lib/use-pending-action"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Popover } from "@base-ui/react/popover"
import { LogOut, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteStudyRoom, leaveStudyRoom } from "@/app/actions"
import { Button } from "@/components/ui/button"

export function StudyRoomMembershipActions({ studyId, isOwner, isMember }: { studyId: string; isOwner: boolean; isMember: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const [pending, runAction] = useActionTransition()
  const router = useRouter()

  if (!isOwner && !isMember) return null

  const label = isOwner ? "스터디룸 삭제" : "방 나가기"
  const description = isOwner
    ? "방과 라운지 메시지 등 모든 스터디 데이터가 삭제되며 복구할 수 없습니다."
    : "방을 나가면 스터디 라운지에 더 이상 접근할 수 없습니다."

  function execute() {
    runAction(async () => {
      try {
        const result = isOwner ? await deleteStudyRoom(studyId) : await leaveStudyRoom(studyId)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success(isOwner ? "스터디룸을 삭제했습니다." : "스터디룸에서 나왔습니다.")
        router.push("/study")
        router.refresh()
      } catch {
        toast.error(`${label}에 실패했습니다. 잠시 후 다시 시도해 주세요.`)
      }
    })
  }

  // 확인 내용은 버튼 아래에 띄워, 펼칠 때 위쪽 도구 줄이 커지며 화면이 밀리지 않게 한다.
  return (
    <Popover.Root open={confirming} onOpenChange={(open) => { if (!pending) setConfirming(open) }}>
      <Popover.Trigger render={<Button type="button" variant={isOwner ? "destructive" : "outline"} size="sm" className="gap-1.5" />}>
        {isOwner ? <Trash2 className="size-4" /> : <LogOut className="size-4" />}{label}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} className="z-50">
          <Popover.Popup className="w-[min(20rem,calc(100vw-2rem))] rounded-2xl bg-popover p-4 text-popover-foreground shadow-overlay ring-1 ring-foreground/[0.065] outline-none">
            <Popover.Title className="text-sm font-semibold">{isOwner ? "스터디룸을 삭제할까요?" : "방을 나갈까요?"}</Popover.Title>
            <Popover.Description className="mt-1 text-xs leading-relaxed text-destructive">{description}</Popover.Description>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(false)} disabled={pending}>취소</Button>
              <Button type="button" variant="destructive" size="sm" onClick={execute} disabled={pending} aria-busy={pending}>
                {label}
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
