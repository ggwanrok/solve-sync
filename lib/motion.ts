"use client"

import { useState } from "react"

// globals.css의 --ease-app, --dur-* 와 같은 값. motion/react(JS)에서 쓸 때 여기서 가져온다.
export const EASE = [0.22, 1, 0.36, 1] as const
export const DURATION = { fast: 0.15, move: 0.2, enter: 0.4 } as const

// 순서가 바뀌면 새 자리로 미끄러진다. 순서 편집 줄처럼 들고 남이 없는 목록에 쓴다.
export const layoutMove = { layout: true, transition: { duration: DURATION.move, ease: EASE } } as const

// 목록이 바뀔 때(삭제, 거르기) 카드 하나에 붙인다.
// 남는 카드는 새 자리로 미끄러지고, 빠지는 카드는 흐려지며 작아지고, 새 카드는 작게 시작해 선명해진다.
// 부모는 position: relative 와 <AnimatePresence mode="popLayout" initial={false}>.
export const listItemMotion = {
  ...layoutMove,
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96, transition: { duration: DURATION.fast, ease: EASE } },
} as const

// 같은 목록(group) 안에서 페이지가 바뀌면 넘긴 방향의 클래스를 준다. 목록 자체가 바뀌면(탭 등) 움직이지 않는다.
// 클래스를 붙인 요소에 key={`${group}-${page}`}를 주어 페이지마다 애니메이션을 다시 시작한다.
export function usePageTurn(group: string, page: number) {
  const [seen, setSeen] = useState({ group, page, className: "" })
  if (seen.group !== group || seen.page !== page) {
    const className = seen.group !== group ? "" : page > seen.page ? "page-in-next" : "page-in-prev"
    setSeen({ group, page, className })
    return className
  }
  return seen.className
}
