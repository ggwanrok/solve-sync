"use client"

import { useActionTransition } from "@/lib/use-pending-action"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { LogOut, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteStudyRoom, leaveStudyRoom } from "@/app/actions"
import { ConfirmPopover } from "@/components/confirm-popover"
import { Button } from "@/components/ui/button"

export function StudyRoomMembershipActions({ studyId, isOwner, isMember }: { studyId: string; isOwner: boolean; isMember: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const [pending, runAction] = useActionTransition()
  const router = useRouter()

  if (!isOwner && !isMember) return null

  const label = isOwner ? "스터디룸 삭제" : "방 나가기"
  const description = isOwner
    ? "방과 라운지 메시지 등 모든 스터디 데이터가 삭제되며 복구할 수 없어요."
    : "나가면 스터디 라운지와 멤버별 풀이현황을 더 볼 수 없어요."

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

  return (
    <ConfirmPopover
      open={confirming}
      onOpenChange={setConfirming}
      trigger={<Button type="button" variant={isOwner ? "destructive" : "outline"} size="sm" className="gap-1.5">{isOwner ? <Trash2 className="size-4" /> : <LogOut className="size-4" />}{label}</Button>}
      title={isOwner ? "스터디룸을 삭제할까요?" : "방을 나갈까요?"}
      description={description}
      confirmLabel={label}
      pending={pending}
      onConfirm={execute}
    />
  )
}
