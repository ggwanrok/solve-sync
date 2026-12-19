"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

// 화면 오류 경계(error.tsx)가 함께 쓰는 안내. 서버에서 받은 데이터가 실패했을 수 있으므로 다시 시도는 새로 받아 온다.
export function RouteError({ reset, message = "화면을 불러오지 못했어요. 잠시 후 다시 시도해 주세요." }: { reset: () => void; message?: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <div className="page-container max-w-3xl">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <p role="alert" className="text-sm text-muted-foreground">{message}</p>
          <Button type="button" variant="outline" disabled={pending} aria-busy={pending} onClick={() => startTransition(() => { router.refresh(); reset() })}>다시 시도</Button>
        </CardContent>
      </Card>
    </div>
  )
}
