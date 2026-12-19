import { Crown } from "lucide-react"
import { UserAvatar } from "@/components/user-avatar"
import type { StudyDailyChampion } from "@/lib/study-room-data"
import { cn } from "@/lib/utils"

function championName(champion: StudyDailyChampion) {
  return champion.nickname?.trim() || champion.handle || "멤버"
}

// 방 상세 코발트 첫 판의 오른쪽에 놓인다. 흰색 농도로만 칠한다.
export function StudyDailyChampionBanner({ champions, className }: { champions: StudyDailyChampion[]; className?: string }) {
  if (!champions.length) return null

  const primaryChampion = champions[0]
  const names = champions.map(championName)
  const nameLabel = names.length === 1 ? names[0] : `${names[0]} 외 ${names.length - 1}명`
  const visibleChampions = champions.slice(0, 2)

  return (
    <div className={cn("flex max-w-md items-center gap-3.5 overflow-hidden rounded-xl bg-white/10 px-4 py-3.5", className)}>
      <div className="flex shrink-0 -space-x-2">
        {visibleChampions.map((champion) => (
          <UserAvatar
            key={champion.userId}
            name={championName(champion)}
            imageUrl={champion.avatarUrl}
            className="size-11 border-2 border-hero"
          />
        ))}
        {champions.length > 2 && (
          <span className="relative flex size-11 items-center justify-center rounded-full border-2 border-hero bg-white/20 text-[11px] font-semibold text-hero-foreground">
            +{champions.length - 2}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-hero-foreground/80"><Crown className="size-3 text-warning" />오늘의 풀이왕 · 난이도 무관</span>
        <p className="mt-1 truncate text-base font-semibold leading-tight tracking-tight">{nameLabel}</p>
      </div>
      <div className="shrink-0 rounded-xl bg-white/15 px-3 py-2 text-center">
        <p className="text-xl font-semibold leading-none tabular-nums">{primaryChampion.solvedCount}</p>
        <p className="mt-1 text-[11px] font-semibold text-hero-foreground/80">문제</p>
      </div>
    </div>
  )
}
