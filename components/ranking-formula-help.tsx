"use client"

import { Popover } from "@base-ui/react/popover"
import { Info } from "lucide-react"
import { bojTierRangeLabel } from "@/lib/problem-platform"
import { cn } from "@/lib/utils"
import { RANKING_DIFFICULTY_POINTS, RANKING_SOLVE_BONUS_MAX, RANKING_TOP_PROBLEM_LIMIT, tierPoints } from "@/lib/ranking"

// className은 버튼 색을 바탕에 맞출 때 쓴다(코발트 면 위에서는 흰색).
export function RankingFormulaHelp({ className }: { className?: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="랭킹 점수 산출 방식 보기"
        title="랭킹 점수 산출 방식 보기"
        className={cn("-m-1.5 inline-flex size-8 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-popup-open:bg-accent data-popup-open:text-accent-foreground", className)}
      >
        <Info className="size-3.5" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={8} className="isolate z-50">
          <Popover.Popup className="w-[min(22rem,calc(100vw-2rem))] origin-(--transform-origin) rounded-2xl bg-popover p-4 text-popover-foreground shadow-overlay ring-1 ring-foreground/[0.065] outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
            <Popover.Title className="text-sm font-semibold">랭킹 점수 산출 방식</Popover.Title>
            <Popover.Description className="mt-1.5 text-xs leading-5 text-muted-foreground">
              알고리즘과 SQL에 같은 산식을 각각 적용하고, 유형별 점수로 순위를 따로 계산해요.
            </Popover.Description>
            <div className="my-3 h-px bg-border" />
            <div className="space-y-2 text-xs leading-5">
              <p>
                <span className="font-medium">난이도 점수</span>
                <span className="ml-2 text-muted-foreground">프로그래머스 Lv.0부터 Lv.5까지 {RANKING_DIFFICULTY_POINTS.join(", ")}점</span>
              </p>
              <p className="text-muted-foreground">
                백준은 solved.ac 티어로 계산해요. 브론즈5 {tierPoints(1)}점부터 루비1 {tierPoints(30)}점까지 티어마다 약 13%씩 올라가며, 프로그래머스 Lv과 같은 척도예요.
              </p>
              <ul className="grid grid-cols-3 gap-x-3 gap-y-1 rounded-lg bg-muted/55 px-3 py-2 font-mono text-[11px] text-muted-foreground">
                {RANKING_DIFFICULTY_POINTS.map((_, level) => <li key={level}>Lv.{level} {bojTierRangeLabel(level)}</li>)}
              </ul>
              <p>
                <span className="font-medium">풀이 보너스</span>
                <span className="ml-2 text-muted-foreground">유형별 최대 {RANKING_SOLVE_BONUS_MAX}점</span>
              </p>
              <p className="text-muted-foreground">유형별 난이도 상위 {RANKING_TOP_PROBLEM_LIMIT}문제까지 반영</p>
              <p className="rounded-lg bg-muted/55 px-3 py-2 font-mono text-[11px]">
                풀이 보너스 = 반올림[200 × (1 − 0.997<sup>총 풀이 수</sup>)]
              </p>
              <p className="rounded-lg bg-muted px-3 py-2 font-mono text-[11px]">
                유형별 점수 = 난이도 점수 + 풀이 보너스
              </p>
              <p className="text-[11px] text-muted-foreground">점수가 같으면 해당 유형의 풀이 수, 핸들 순으로 정렬해요.</p>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
