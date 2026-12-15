"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check, X } from "lucide-react"
import { toast } from "sonner"
import { respondFriendRequest } from "@/app/actions"
import { Button } from "@/components/ui/button"
import { useActionTransition } from "@/lib/use-pending-action"

export function RespondFriendRequestButtons({ requestId }: { requestId: string }) {
  const router = useRouter()
  const [pending, run] = useActionTransition()
  const [decision, setDecision] = useState<"accept" | "decline" | null>(null)
  const [completed, setCompleted] = useState(false)

  function respond(nextDecision: "accept" | "decline") {
    if (completed) return
    run(async () => {
      setDecision(nextDecision)
      try {
        const data = new FormData()
        data.set("requestId", requestId)
        data.set("decision", nextDecision)
        const result = await respondFriendRequest(data)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        setCompleted(true)
        toast.success(nextDecision === "accept" ? "친구 요청을 수락했습니다." : "친구 요청을 거절했습니다.")
        router.refresh()
      } catch {
        toast.error("친구 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.")
      }
    })
  }

  return (
    <div className="flex gap-1.5" aria-busy={pending}>
      <Button type="button" size="icon-sm" aria-label="친구 요청 수락" disabled={pending || completed} aria-busy={pending && decision === "accept"} onClick={() => respond("accept")}>
        <Check />
      </Button>
      <Button type="button" size="icon-sm" variant="outline" aria-label="친구 요청 거절" disabled={pending || completed} aria-busy={pending && decision === "decline"} onClick={() => respond("decline")}>
        <X />
      </Button>
    </div>
  )
}
