"use client"

import { RouteError } from "@/components/route-error"

export default function AppError({ reset }: { reset: () => void }) {
  // 앱 틀 밖(로그인, 온보딩 등)에서 그려지므로 여백과 가운데 정렬을 직접 준다.
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <RouteError reset={reset} />
    </main>
  )
}
