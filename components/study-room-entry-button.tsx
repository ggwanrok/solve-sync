"use client"

import Link, { useLinkStatus } from "next/link"
import { ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

function EntryLabel({ joined }: { joined: boolean }) {
  const { pending } = useLinkStatus()
  return (
    <span className={cn("inline-flex items-center gap-1.5 transition-opacity", pending && "opacity-50")} aria-busy={pending}>
      {joined ? "입장" : "둘러보기"}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </span>
  )
}

export function StudyRoomEntryButton({ studyId, joined }: { studyId: string; joined: boolean }) {
  return (
    // after가 카드 전체를 덮어, 마우스를 올리면 바뀌는 카드 어디를 눌러도 입장한다. 카드에 relative가 있어야 한다.
    <Link href={`/study/${studyId}`} prefetch={joined || "auto"} className={buttonVariants({ variant: "ghost", size: "sm", className: "h-9 min-w-24 text-xs after:absolute after:inset-0" })}>
      <EntryLabel joined={joined} />
    </Link>
  )
}
