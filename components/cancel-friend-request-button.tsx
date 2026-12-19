"use client"

import { useActionTransition } from "@/lib/use-pending-action"
import { X } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cancelFriendRequest } from "@/app/actions"
import { koreanMessage } from "@/lib/korean-message"
import { Button } from "@/components/ui/button"

export function CancelFriendRequestButton({ requestId, memberName }: { requestId: string; memberName: string }) {
  const router = useRouter()
  const [pending, startTransition] = useActionTransition()

  function cancelRequest() {
    startTransition(async () => {
      try {
        const result = await cancelFriendRequest(requestId)
        if (!result.ok) {
          toast.error(result.message)
          router.refresh()
          return
        }
        toast.success(`${memberName}님에게 보낸 친구 요청을 취소했어요.`)
      } catch (error) {
        toast.error(koreanMessage(error, "친구 요청을 취소하지 못했어요."))
      }
    })
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      className="text-muted-foreground hover:text-destructive"
      onClick={cancelRequest}
      disabled={pending} aria-busy={pending}
      aria-label={`${memberName}님에게 보낸 친구 요청 취소`}
    >
      <X />
      취소
    </Button>
  )
}
