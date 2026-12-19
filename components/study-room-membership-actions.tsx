"use client"

import { useActionTransition } from "@/lib/use-pending-action"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { LogOut } from "lucide-react"
import { toast } from "sonner"
import { leaveStudyRoom } from "@/app/actions"
import { ConfirmPopover } from "@/components/confirm-popover"
import { Button } from "@/components/ui/button"

// 멤버의 "스터디룸 나가기". 방장은 스터디룸 설정에서 방장을 넘기거나 삭제한다(화면 맨 위에 빨간 삭제 버튼을 두지 않는다).
export function StudyRoomMembershipActions({ studyId, isOwner, isMember }: { studyId: string; isOwner: boolean; isMember: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const [pending, runAction] = useActionTransition()
  const router = useRouter()

  if (isOwner || !isMember) return null

  function execute() {
    runAction(async () => {
      try {
        const result = await leaveStudyRoom(studyId)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success("스터디룸에서 나왔어요.")
        router.push("/study")
        router.refresh()
      } catch {
        toast.error("스터디룸에서 나가지 못했어요. 잠시 후 다시 시도해 주세요.")
      }
    })
  }

  return (
    <ConfirmPopover
      open={confirming}
      onOpenChange={setConfirming}
      trigger={<Button type="button" variant="outline" size="sm" className="gap-1.5"><LogOut className="size-4" />스터디룸 나가기</Button>}
      title="스터디룸에서 나갈까요?"
      description="나가면 스터디 라운지와 멤버별 풀이현황을 더 볼 수 없어요."
      confirmLabel="나가기"
      pending={pending}
      onConfirm={execute}
    />
  )
}
