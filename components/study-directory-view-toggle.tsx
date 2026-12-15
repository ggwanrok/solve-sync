"use client"

import Link, { useLinkStatus } from "next/link"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

function ViewLabel({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus()
  return (
    <span aria-busy={pending} className={cn("transition-opacity", pending && "opacity-50")}>{children}</span>
  )
}

export function StudyDirectoryViewToggle({ joinedHref, allHref, joinedOnly }: {
  joinedHref: string
  allHref: string
  joinedOnly: boolean
}) {
  return (
    <nav className="flex w-fit gap-1" aria-label="스터디룸 보기 방식">
      <Button
        render={<Link href={joinedHref} />}
        nativeButton={false}
        variant="ghost"
        className={`h-9 min-w-36 rounded-lg px-4 ${joinedOnly ? "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary dark:bg-primary/15" : "text-muted-foreground"}`}
        aria-current={joinedOnly ? "page" : undefined}
      >
        <ViewLabel>참여 중인 스터디룸</ViewLabel>
      </Button>
      <Button
        render={<Link href={allHref} />}
        nativeButton={false}
        variant="ghost"
        className={`h-9 min-w-32 rounded-lg px-4 ${!joinedOnly ? "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary dark:bg-primary/15" : "text-muted-foreground"}`}
        aria-current={!joinedOnly ? "page" : undefined}
      >
        <ViewLabel>모두 둘러보기</ViewLabel>
      </Button>
    </nav>
  )
}
