"use client"

import { useActionTransition } from "@/lib/use-pending-action"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { LockKeyhole } from "lucide-react"
import { toast } from "sonner"
import { verifyStudyRoomPassword } from "@/app/actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

export function StudyRoomPasswordForm({ studyId, roomName }: { studyId: string; roomName: string }) {
  const [password, setPassword] = useState("")
  const [pending, runAction] = useActionTransition()
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardContent className="flex flex-col items-center p-6 text-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><LockKeyhole className="size-5" /></div>
        <h1 className="text-lg font-semibold">비공개 스터디룸</h1>
        <p className="mt-1 text-sm break-keep text-muted-foreground">‘{roomName}’에 들어가려면 입장 비밀번호를 입력해 주세요.</p>
        <form className="mt-6 flex w-full flex-col gap-3" onSubmit={(event) => {
          event.preventDefault()
          if (!password || pending) return
          runAction(async () => {
            try {
              const result = await verifyStudyRoomPassword(studyId, password)
              // 틀리면 칸을 비우고 커서를 칸으로 돌려, 칸 바로 아래에 이유를 보여 준다.
              if (!result.ok) {
                setError(result.message)
                setPassword("")
                window.requestAnimationFrame(() => inputRef.current?.focus())
                return
              }
              toast.success("비밀번호가 확인되었어요.")
              router.refresh()
            } catch {
              toast.error("비밀번호를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.")
            }
          })
        }}>
          <Input
            ref={inputRef}
            type="password"
            value={password}
            onChange={(event) => { setPassword(event.target.value); setError(null) }}
            placeholder="입장 비밀번호"
            aria-label="입장 비밀번호"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "study-room-password-error" : undefined}
            autoFocus
            disabled={pending}
            aria-busy={pending}
          />
          {error && <p id="study-room-password-error" role="alert" className="text-left text-xs text-destructive">{error}</p>}
          <Button type="submit" disabled={pending || !password} aria-busy={pending}>확인하고 둘러보기</Button>
        </form>
      </CardContent>
    </Card>
  )
}
