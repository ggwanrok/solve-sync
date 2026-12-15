"use client"

import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react"
import { useRef, type ReactNode } from "react"
import { cn } from "@/lib/utils"

export type PodiumRank = 1 | 2 | 3

// 홀로 카드 바탕. 포인터를 따라 살짝 기울고 무지개 광택이 따라 움직인다. 스타일은 globals.css의 .holo-*.
// 순위 칸과 1~3위 프로필 창 머리가 함께 쓴다. tilt는 기우는 정도(도)로, 넓은 판은 작게 준다.
export function HoloSurface({ className, tilt = 1, children }: { className?: string; tilt?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const rotateX = useSpring(useMotionValue(0), { stiffness: 200, damping: 20 })
  const rotateY = useSpring(useMotionValue(0), { stiffness: 200, damping: 20 })

  function follow(event: React.PointerEvent<HTMLDivElement>) {
    const node = ref.current
    if (!node || reduceMotion || event.pointerType !== "mouse") return
    const rect = node.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    rotateY.set((x - 0.5) * 14 * tilt)
    rotateX.set((0.5 - y) * 10 * tilt)
    node.style.setProperty("--holo-x", `${Math.round(x * 100)}%`)
  }

  function reset() {
    rotateX.set(0)
    rotateY.set(0)
    ref.current?.style.removeProperty("--holo-x")
  }

  return (
    <motion.div
      ref={ref}
      className="holo-frame"
      style={{ rotateX, rotateY, transformPerspective: 700 }}
      onPointerMove={follow}
      onPointerLeave={reset}
    >
      <div className={cn("holo-inner", className)}>
        <div className="holo-sheen" />
        <span aria-hidden="true" className="holo-spark top-5 right-8" />
        <span aria-hidden="true" className="holo-spark top-13 right-16 [animation-delay:0.8s]" />
        <span aria-hidden="true" className="holo-spark top-18 right-5 [animation-delay:1.6s]" />
        {children}
      </div>
    </motion.div>
  )
}

// 상위 3위의 순위 칸.
export function PodiumHoloCard({ rank, label, children }: { rank: PodiumRank; label: ReactNode; children: ReactNode }) {
  return (
    <HoloSurface className="px-4.5 py-4">
      <div className="relative flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="holo-text text-[11px] font-semibold tracking-[0.12em]">TOP {rank}</span>
      </div>
      <div className="relative mt-1.5 flex items-baseline gap-1.5">{children}</div>
    </HoloSurface>
  )
}

// 랭킹 목록 1~3위의 순위 숫자
export function PodiumHoloBadge({ rank }: { rank: PodiumRank }) {
  return (
    <span className="holo-frame inline-flex size-7.5 rounded-[9px] p-[1.5px] shadow-none" role="img" aria-label={`${rank}위`}>
      <span className="holo-inner flex size-full items-center justify-center rounded-[7.5px]">
        <span className="holo-text relative text-sm font-semibold tabular-nums">{rank}</span>
      </span>
    </span>
  )
}
