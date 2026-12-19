"use client"

import { RouteError } from "@/components/route-error"

// 다시 시도는 RouteError처럼 서버 데이터부터 새로 받는다(reset만으로는 같은 오류가 다시 난다).
export default function ProblemNotesError({ reset }: { reset: () => void }) {
  return <RouteError reset={reset} message="문제 메모와 북마크를 불러오지 못했어요. 잠시 후 다시 시도해 주세요." />
}
