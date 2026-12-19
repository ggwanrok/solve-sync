"use client"

import { useActionTransition } from "@/lib/use-pending-action"
import { useRouter } from "next/navigation"
import { UserPlus } from "lucide-react"
import { toast } from "sonner"
import { joinStudyRoom } from "@/app/actions"
import { Button } from "@/components/ui/button"

export function JoinStudyRoomButton({ studyId }: { studyId: string }) {
  const [pending, runAction] = useActionTransition()
  const router = useRouter()

  return (
    // 코발트 첫 판 위에 놓이므로 흰 바탕에 코발트 글자로 뒤집는다.
    <Button type="button" className="gap-2 bg-white text-hero [--busy-ink:var(--hero)] hover:bg-white/90" disabled={pending} aria-busy={pending} onClick={() => runAction(async () => {
        try {
          const result = await joinStudyRoom(studyId)
          // 비밀번호 확인 기한이 지났으면 새로고침해야 비밀번호 화면이 다시 나온다.
          if (!result.ok) {
            toast.error(result.message)
            router.refresh()
            return
          }
          toast.success("스터디룸에 참여했어요.")
          router.refresh()
        } catch {
          toast.error("스터디룸에 참여하지 못했어요. 잠시 후 다시 시도해 주세요.")
        }
      })}><UserPlus className="size-4" />참여하기</Button>
  )
}
