"use client"

import { useActionTransition } from "@/lib/use-pending-action"
import { Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { removeFriend } from "@/app/actions"
import type { ContributionDay } from "@/components/contribution-graph"
import { ConfirmPopover } from "@/components/confirm-popover"
import { MemberProfileDialog } from "@/components/member-profile-dialog"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"

export type FriendCardProfile = {
  id: string
  handle: string
  nickname: string
  bio?: string | null
  avatar_url: string | null
}

export function FriendCard({ friend, contributions }: { friend: FriendCardProfile; contributions: ContributionDay[] }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useActionTransition()
  const name = friend.nickname || friend.handle

  function handleRemove() {
    startTransition(async () => {
      try {
        const result = await removeFriend(friend.id)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success(`${name}님을 친구 목록에서 삭제했어요.`)
        router.refresh()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "친구를 삭제하지 못했어요.")
      }
    })
  }

  return (
    <div className="flex items-center gap-1 rounded-lg bg-muted/45 p-2.5 transition-colors hover:bg-muted/75">
      <MemberProfileDialog
        profile={{ id: friend.id, name, handle: friend.handle, bio: friend.bio, avatarUrl: friend.avatar_url }}
        badgeLabel="친구"
        relation="friend"
        contributions={contributions}
        triggerClassName="flex min-w-0 flex-1 items-center gap-3 rounded-md p-1 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring"
        onTriggerClick={() => { if (!pending) setConfirming(false) }}
      >
        <UserAvatar name={name} imageUrl={friend.avatar_url} className="size-11" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">@{friend.handle}</span>
        </span>
      </MemberProfileDialog>

      <ConfirmPopover
        open={confirming}
        onOpenChange={setConfirming}
        trigger={
          <Button type="button" variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground hover:text-destructive" aria-label={`${name} 친구 삭제`}>
            <Trash2 />
          </Button>
        }
        title={`${name}님을 친구에서 삭제할까요?`}
        description="서로의 친구 목록에서 사라지고, 1:1 대화도 더는 주고받을 수 없어요. 다시 친구가 되려면 친구 요청을 새로 보내야 해요."
        confirmLabel="삭제"
        pending={pending}
        onConfirm={handleRemove}
      />
    </div>
  )
}
