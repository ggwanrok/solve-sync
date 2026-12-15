"use client"

import { MetaSeparator } from "@/components/meta-list"
import { useState, type ReactNode } from "react"
import { toast } from "sonner"
import { sendFriendRequest } from "@/app/actions"
import { DASHBOARD_RANKING_LABELS, isPodiumRank, type DashboardRankingType } from "@/lib/dashboard"
import { BarChart3, Crown, MessageCircle, UserPlus, X } from "lucide-react"
import { ContributionGraph, type ContributionDay } from "@/components/contribution-graph"
import { DifficultyBadge } from "@/components/difficulty-badge"
import { HoloSurface } from "@/components/podium-holo"
import { bojTierRangeLabel } from "@/lib/problem-platform"
import { UserAvatar } from "@/components/user-avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { openChatWith } from "@/lib/open-chat"
import { useActionTransition } from "@/lib/use-pending-action"
import { cn } from "@/lib/utils"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

export type MemberProfile = {
  id: string
  name: string
  handle: string
  bio?: string | null
  avatarUrl: string | null
}

export type MemberRankingSummary = {
  rankingPosition: number | null
  rankingScore: number
  algorithmScore: number
  sqlScore: number
  algorithmSolved: number
  sqlSolved: number
  totalSolved: number
  levelSolved: [number, number, number, number, number, number]
  unknownSolved: number
}

type MemberProfileDialogProps = {
  profile: MemberProfile
  children: ReactNode
  triggerClassName: string
  badgeLabel?: ReactNode
  contributions?: ContributionDay[]
  ranking?: MemberRankingSummary
  rankingType?: DashboardRankingType
  // 친구면 "대화하기", 친구가 아니면 "친구 신청"을 보여 준다. 나 자신이거나 모르면 비워 둔다.
  relation?: "friend" | "other"
  onTriggerClick?: () => void
}

// 프로필 머리 칸. 1~3위면 홀로 바탕(넓은 판이라 기우는 정도는 작게), 아니면 회색 바탕.
// 닫기 버튼은 대화상자 모서리가 아니라 머리 칸 안쪽에 두어, 홀로 테두리 위에 겹치지 않게 한다.
function ProfileHeader({ podium, children }: { podium: boolean; children: ReactNode }) {
  const layout = "relative flex flex-col items-center px-5 py-7 text-center sm:flex-row sm:pr-14 sm:text-left"
  const content = (
    <div className={cn(layout, !podium && "rounded-2xl bg-muted/60")}>
      {children}
      <DialogClose render={<Button variant="ghost" size="icon-sm" className="absolute top-3 right-3" />}>
        <X />
        <span className="sr-only">닫기</span>
      </DialogClose>
    </div>
  )
  return podium ? <HoloSurface tilt={0.35}>{content}</HoloSurface> : content
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("ko-KR").format(value)
}

export function MemberProfileDialog({
  profile,
  children,
  triggerClassName,
  badgeLabel,
  contributions,
  ranking,
  rankingType = "algorithm",
  relation,
  onTriggerClick,
}: MemberProfileDialogProps) {
  const [open, setOpen] = useState(false)
  const [requested, setRequested] = useState(false)
  const [requesting, runRequest] = useActionTransition()
  const activeDays = contributions?.filter((day) => day.problems.length > 0).length || 0
  const solvedCount = contributions?.reduce((total, day) => total + day.problems.length, 0) || 0

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            className={triggerClassName}
            onClick={onTriggerClick}
          />
        }
      >
        {/* 이름표로 덮어쓰면 순위와 점수가 들리지 않으므로, 행 내용을 그대로 읽히게 하고 끝에 할 일만 덧붙인다. */}
        {children}
        <span className="sr-only">프로필 보기</span>
      </DialogTrigger>

      <DialogContent showCloseButton={false} className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>{profile.name} 멤버 자세히 보기</DialogTitle>
          <DialogDescription>{profile.name}님의 프로필과 풀이 현황이에요.</DialogDescription>
        </DialogHeader>

        {/* 1~3위는 나의 기록의 순위 칸처럼 머리를 홀로 카드로 보여 준다. */}
        <ProfileHeader podium={isPodiumRank(ranking?.rankingPosition)}>
          <UserAvatar name={profile.name} imageUrl={profile.avatarUrl} className="size-24 ring-4 ring-background" />
          <div className="mt-4 min-w-0 sm:ml-5 sm:mt-0">
            <p className="truncate text-2xl font-semibold tracking-tight">{profile.name}</p>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">@{profile.handle}</p>
            {badgeLabel && <Badge variant="secondary" className="mt-3">{badgeLabel}</Badge>}
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              {profile.bio || "아직 한 줄 소개가 없어요."}
            </p>
            {relation === "friend" && (
              <Button
                type="button"
                size="sm"
                className="mt-4 gap-1.5"
                onClick={() => {
                  // 대화창이 대화상자 뒤에 깔리지 않게 먼저 닫는다.
                  setOpen(false)
                  openChatWith({ id: profile.id, handle: profile.handle, nickname: profile.name, avatar_url: profile.avatarUrl })
                }}
              >
                <MessageCircle />대화하기
              </Button>
            )}
            {relation === "other" && (
              <Button
                type="button"
                size="sm"
                className="mt-4 gap-1.5"
                disabled={requested || requesting}
                aria-busy={requesting}
                onClick={() => runRequest(async () => {
                  const formData = new FormData()
                  formData.set("handle", profile.handle)
                  try {
                    const result = await sendFriendRequest(formData)
                    if (result.status === "sent") toast.success(result.message)
                    else if (result.status === "error" || result.status === "not_found" || result.status === "invalid") toast.error(result.message)
                    else toast.info(result.message)
                    if (result.status === "sent" || result.status === "already_sent") setRequested(true)
                  } catch {
                    toast.error("친구 요청을 보내지 못했어요. 잠시 후 다시 시도해 주세요.")
                  }
                })}
              >
                <UserPlus />{requested ? "요청 보냄" : "친구 신청"}
              </Button>
            )}
          </div>
        </ProfileHeader>

        {ranking && (
          <div className="rounded-2xl bg-muted/45 p-4">
            <div className="mb-4 flex items-center gap-2.5">
              <div>
                <p className="font-medium">랭킹 현황</p>
                <p className="text-xs text-muted-foreground">{DASHBOARD_RANKING_LABELS[rankingType]} 풀이 기록을 바탕으로 한 점수</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-card p-4 shadow-sm">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Crown className="size-3.5" />{DASHBOARD_RANKING_LABELS[rankingType]} 순위</p>
                <p className="mt-1 text-2xl font-semibold tracking-tight">
                  {ranking.rankingPosition ? `${formatNumber(ranking.rankingPosition)}위` : "집계 전"}
                </p>
              </div>
              <div className="rounded-xl bg-card p-4 shadow-sm">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><BarChart3 className="size-3.5" />랭킹 점수</p>
                <p className="mt-1 text-2xl font-semibold tracking-tight">{formatNumber(ranking.rankingScore)}점</p>
              </div>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-card px-4 py-3 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium">알고리즘</p>
                  <p className="text-sm font-semibold tabular-nums">{formatNumber(ranking.algorithmScore)}점</p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{formatNumber(ranking.algorithmSolved)}문제 해결</p>
              </div>
              <div className="rounded-xl bg-card px-4 py-3 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium">SQL</p>
                  <p className="text-sm font-semibold tabular-nums">{formatNumber(ranking.sqlScore)}점</p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{formatNumber(ranking.sqlSolved)}문제 해결</p>
              </div>
            </div>

            <div className="mt-4 border-t border-border/60 pt-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-sm font-medium">{DASHBOARD_RANKING_LABELS[rankingType]} 단계별 풀이</p>
                <p className="text-xs text-muted-foreground">총 {formatNumber(ranking.totalSolved)}문제</p>
              </div>
              <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
                {ranking.levelSolved.map((count, level) => (
                  <div key={level} className="flex items-center justify-between gap-2">
                    <span className="flex flex-col items-start gap-0.5">
                      <DifficultyBadge level={`Lv.${level}` as `Lv.${0 | 1 | 2 | 3 | 4 | 5}`} />
                      {rankingType === "algorithm" && <span className="font-mono text-[11px] text-muted-foreground">{bojTierRangeLabel(level)}</span>}
                    </span>
                    <p className="text-sm font-semibold tabular-nums">{formatNumber(count)}<span className="ml-0.5 text-[11px] font-normal text-muted-foreground">문제</span></p>
                  </div>
                ))}
              </div>
              {ranking.unknownSolved > 0 && (
                <p className="mt-3 text-right text-[11px] text-muted-foreground">난이도 미확인 {formatNumber(ranking.unknownSolved)}문제</p>
              )}
            </div>
          </div>
        )}

        {contributions && (
          <div className="rounded-2xl bg-muted/45 p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div>
                  <p className="font-medium">잔디 현황</p>
                  <p className="text-xs text-muted-foreground">최근 16주 학습 강도</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                활동 <span className="font-medium text-foreground">{activeDays}일</span>
                <MetaSeparator />
                풀이 <span className="font-medium text-foreground">{solvedCount}문제</span>
              </p>
            </div>
            <ContributionGraph data={contributions} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
