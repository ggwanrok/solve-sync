"use client"

import Link from "next/link"
import { useState } from "react"

export type JoinedRoomProgress = { id: string; name: string; period: "daily" | "weekly"; goal: number; solved: number | null; isOwner: boolean }

const COLLAPSED_COUNT = 3

// 스터디룸 첫 판 오른쪽: 참여 중인 방마다 이번 주기 진행 막대. 누르면 그 방으로 간다.
// 처음엔 세 곳만 보이고, 나머지는 이 자리에서 펼친다(아래 목록은 진행도를 보여 주지 않으므로).
export function StudyHeroRooms({ rooms }: { rooms: JoinedRoomProgress[] }) {
  const [expanded, setExpanded] = useState(false)
  const hiddenCount = rooms.length - COLLAPSED_COUNT
  const visibleRooms = expanded ? rooms : rooms.slice(0, COLLAPSED_COUNT)

  return (
    <div className="-mx-3 lg:w-80">
      <ul id="study-hero-rooms" className="space-y-0.5">
        {visibleRooms.map((room) => (
          <li key={room.id}>
            <Link href={`/study/${room.id}`} className="block rounded-lg px-3 py-1.5 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{room.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-hero-foreground/80">{room.period === "daily" ? "오늘" : "이번 주"} {room.solved ?? "—"}/{room.goal}</span>
              </span>
              <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/15">
                <span className="block h-full rounded-full bg-white" style={{ width: `${Math.min((room.solved ?? 0) / room.goal, 1) * 100}%` }} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="study-hero-rooms"
          onClick={() => setExpanded((value) => !value)}
          className="mt-1 rounded-md px-3 py-1 text-xs text-hero-foreground/80 underline-offset-4 hover:text-hero-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? "접기" : `나머지 ${hiddenCount}곳 더 보기`}
        </button>
      )}
    </div>
  )
}
