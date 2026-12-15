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
    <Link href={`/study/${studyId}`} className={buttonVariants({ variant: "ghost", size: "sm", className: "h-9 min-w-24 text-xs" })}>
      <EntryLabel joined={joined} />
    </Link>
  )
}
