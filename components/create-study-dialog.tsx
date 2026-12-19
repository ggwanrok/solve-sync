"use client"

import { usePendingAction } from "@/lib/use-pending-action"
import { Plus, Minus } from "lucide-react"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { createStudyRoom } from "@/app/actions"
import { DIFFICULTY_LEVELS, type DifficultyLevel } from "@/lib/difficulty"
import { bojMinTierLabel, studyDifficultyLabel } from "@/lib/problem-platform"

export function CreateStudyDialog() {
  const [open, setOpen] = useState(false)
  const [unit, setUnit] = useState<"일" | "주">("주")
  const [count, setCount] = useState(5)
  const [minDifficulty, setMinDifficulty] = useState<DifficultyLevel>(0)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [isPrivate, setIsPrivate] = useState(false)
  const [password, setPassword] = useState("")
  const [passwordTouched, setPasswordTouched] = useState(false)
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const passwordLength = Array.from(password).length
  const passwordInvalid = isPrivate && (passwordLength < 8 || passwordLength > 50)
  const showPasswordError = passwordTouched && passwordInvalid
  const { pending, start: startPending, finish: finishPending } = usePendingAction()
  const router = useRouter()

  const handleCreate = async () => {
    if (isPrivate) setPasswordTouched(true)
    if (!name.trim()) {
      toast.error("스터디룸 이름을 입력해 주세요.")
      return
    }
    if (passwordInvalid) {
      passwordInputRef.current?.focus()
      return
    }
    if (!startPending()) return
    try {
      const result = await createStudyRoom({
        name: name.trim(),
        description: description.trim(),
        goalPeriod: unit === "일" ? "daily" : "weekly",
        goalCount: count,
        minDifficulty,
        password: isPrivate ? password : null,
      })
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(`'${name.trim()}' 스터디룸을 만들었어요.`)
      setOpen(false); setName(""); setDescription(""); setCount(5); setMinDifficulty(0); setUnit("주"); setIsPrivate(false); setPassword(""); setPasswordTouched(false)
      // 만든 방으로 들어가 주소를 바로 공유할 수 있게 한다.
      if (result.id) router.push(`/study/${result.id}`)
    } catch {
      toast.error("스터디룸을 만들지 못했어요. 잠시 후 다시 시도해 주세요.")
    } finally { finishPending() }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!pending) { setOpen(value); setPasswordTouched(false) } }}>
      <DialogTrigger className={buttonVariants({ className: "gap-2" })}>
        <Plus className="size-4" />
        스터디룸 만들기
      </DialogTrigger>
      <DialogContent showCloseButton={!pending} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>새 스터디룸 만들기</DialogTitle>
        </DialogHeader>

        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-5 py-2">
          {/* 이름과 소개 칸은 방 설정 창과 같은 이름, 글자 수 제한, 글자 수 표시를 쓴다. */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="create-study-name">스터디룸 이름</Label>
              <span className="text-xs tabular-nums text-muted-foreground">{Array.from(name).length}/30</span>
            </div>
            <Input id="create-study-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={30} placeholder="예: 코테 마스터" />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="create-study-description">소개</Label>
              <span className="text-xs tabular-nums text-muted-foreground">{Array.from(description).length}/100</span>
            </div>
            <Input id="create-study-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={100} placeholder="스터디를 한 줄로 소개해 주세요." />
          </div>

          {/* Rule selector */}
          <div className="flex flex-col gap-2">
            <Label>스터디 규칙</Label>
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted/55 p-3">
              <Select disabled={pending} value={unit} onValueChange={(v) => setUnit(v as "일" | "주")}>
                <SelectTrigger className="w-24 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="일">매일</SelectItem>
                  <SelectItem value="주">매주</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center rounded-xl bg-card ring-1 ring-foreground/10">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 rounded-r-none"
                  aria-label="목표 문제 수 줄이기"
                  onClick={() => setCount((c) => Math.max(1, c - 1))}
                >
                  <Minus className="size-4" />
                </Button>
                <span aria-live="polite" aria-label={`목표 ${count}문제`} className="w-10 text-center font-mono text-sm font-medium">{count}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 rounded-l-none"
                  aria-label="목표 문제 수 늘리기"
                  onClick={() => setCount((c) => Math.min(50, c + 1))}
                >
                  <Plus className="size-4" />
                </Button>
              </div>
              <span className="text-sm text-muted-foreground">문제씩</span>
            </div>
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{unit === "일" ? "매일" : "매주"}</span> 최소{" "}
              <span className="font-medium text-primary">{count}문제</span>를 풀어야 해요.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="min-difficulty">난이도 수준</Label>
            <Select disabled={pending} value={String(minDifficulty)} onValueChange={(value) => setMinDifficulty(Number(value) as DifficultyLevel)}>
              <SelectTrigger id="min-difficulty" className="w-full bg-background">
                <SelectValue>{studyDifficultyLabel(minDifficulty)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {DIFFICULTY_LEVELS.map((level) => (
                  <SelectItem key={level} value={String(level)}>{studyDifficultyLabel(level)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">
              {minDifficulty === 0 ? "모든 난이도의 문제가 목표에 반영돼요." : <>프로그래머스 <span className="font-medium text-foreground">Lv.{minDifficulty} 이상</span>, <span className="font-medium text-foreground">{bojMinTierLabel(minDifficulty)}</span> 문제만 목표에 반영돼요.</>}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label>공개 설정</Label>
            <button type="button" role="switch" aria-checked={isPrivate} onClick={() => { setIsPrivate((value) => !value); setPassword(""); setPasswordTouched(false) }} className="flex items-center justify-between rounded-2xl bg-muted/55 p-4 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <div><p className="text-sm font-medium">비공개 스터디룸</p><p className="text-xs text-muted-foreground">참여할 때 비밀번호가 필요해요.</p></div>
              <span aria-hidden="true" className={`relative h-6 w-11 rounded-full transition-colors ${isPrivate ? "bg-primary" : "bg-foreground/20"}`}><span className={`absolute top-1 size-4 rounded-full bg-white transition-transform ${isPrivate ? "translate-x-6" : "translate-x-1"}`} /></span>
            </button>
            {isPrivate && (
              <div className="mt-1 flex flex-col gap-2">
                <Label htmlFor="create-study-password">입장 비밀번호</Label>
                <Input
                  ref={passwordInputRef}
                  id="create-study-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onBlur={() => setPasswordTouched(true)}
                  aria-invalid={showPasswordError || undefined}
                  aria-describedby={showPasswordError ? "create-study-password-error" : undefined}
                  className="aria-invalid:border-destructive"
                  placeholder="8~50자"
                  minLength={8}
                  maxLength={50}
                  autoComplete="new-password"
                />
                {showPasswordError && <p id="create-study-password-error" role="alert" className="text-xs text-destructive">비밀번호는 8~50자로 입력해 주세요.</p>}
              </div>
            )}
          </div>
        </fieldset>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            취소
          </Button>
          <Button onClick={handleCreate} disabled={pending} aria-busy={pending}>스터디룸 만들기</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
