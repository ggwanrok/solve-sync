"use client"

import { useRef, useState } from "react"
import { Globe2, LockKeyhole, Settings2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { deleteStudyRoom } from "@/app/actions"
import { transferStudyRoomOwnership, updateStudyRoomSettings } from "@/app/study-room-settings-actions"
import { ConfirmPopover } from "@/components/confirm-popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useActionTransition } from "@/lib/use-pending-action"

export function StudyRoomSettingsDialog({
  studyId,
  initialName,
  initialDescription,
  initialIsPrivate,
  otherMembers,
  memberCount,
}: {
  studyId: string
  initialName: string
  initialDescription: string
  initialIsPrivate: boolean
  // 방장을 넘길 수 있는 멤버(나를 뺀)와 전체 멤버 수(삭제 확인 문구)
  otherMembers: { userId: string; name: string }[]
  memberCount: number
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription)
  const [isPrivate, setIsPrivate] = useState(initialIsPrivate)
  const [password, setPassword] = useState("")
  const [passwordTouched, setPasswordTouched] = useState(false)
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const [savePending, runSave] = useActionTransition()
  const [managePending, runManage] = useActionTransition()
  const pending = savePending || managePending
  const [newOwnerId, setNewOwnerId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<"transfer" | "delete" | null>(null)
  const router = useRouter()
  const newOwnerName = otherMembers.find((member) => member.userId === newOwnerId)?.name
  const trimmedName = name.trim()
  const trimmedDescription = description.trim()
  const requiresPassword = !initialIsPrivate && isPrivate
  // 비공개를 유지할 때 비밀번호 칸은 선택이다. 입력하면 새 비밀번호로 바꾼다.
  const changingPassword = initialIsPrivate && isPrivate && password.length > 0
  const sendsPassword = requiresPassword || changingPassword
  const passwordLength = Array.from(password).length
  const passwordInvalid = sendsPassword && (passwordLength < 8 || passwordLength > 50)
  const showPasswordError = passwordTouched && passwordInvalid
  const changed = trimmedName !== initialName || trimmedDescription !== initialDescription || isPrivate !== initialIsPrivate || changingPassword

  function resetForm() {
    setName(initialName)
    setDescription(initialDescription)
    setIsPrivate(initialIsPrivate)
    setPassword("")
    setPasswordTouched(false)
    setNewOwnerId(null)
    setConfirming(null)
  }

  function transfer() {
    if (!newOwnerId) return
    runManage(async () => {
      try {
        const result = await transferStudyRoomOwnership(studyId, newOwnerId)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success(`${newOwnerName ?? "선택한 멤버"}님에게 방장을 넘겼어요.`)
        setConfirming(null)
        setOpen(false)
        router.refresh()
      } catch {
        toast.error("방장을 넘기지 못했어요. 잠시 후 다시 시도해 주세요.")
      }
    })
  }

  function remove() {
    runManage(async () => {
      try {
        const result = await deleteStudyRoom(studyId)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success("스터디룸을 삭제했어요.")
        setConfirming(null)
        setOpen(false)
        router.push("/study")
        router.refresh()
      } catch {
        toast.error("스터디룸을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.")
      }
    })
  }

  function save() {
    if (sendsPassword) setPasswordTouched(true)
    if (!trimmedName) {
      toast.error("스터디룸 이름을 입력해 주세요.")
      return
    }
    if (Array.from(trimmedName).length > 30) {
      toast.error("스터디룸 이름은 30자 이하로 입력해 주세요.")
      return
    }
    if (Array.from(trimmedDescription).length > 100) {
      toast.error("소개는 100자 이하로 입력해 주세요.")
      return
    }
    if (passwordInvalid) {
      passwordInputRef.current?.focus()
      return
    }

    runSave(async () => {
      try {
        const result = await updateStudyRoomSettings({
          studyId,
          name: trimmedName,
          description: trimmedDescription,
          isPrivate,
          password: sendsPassword ? password : null,
        })
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success("스터디룸 설정을 저장했어요.")
        setOpen(false)
        setPassword("")
        setPasswordTouched(false)
        router.refresh()
      } catch {
        toast.error("스터디룸 설정을 저장하지 못했어요. 다시 시도해 주세요.")
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (pending) return
        if (value) resetForm()
        setOpen(value)
      }}
    >
      <DialogTrigger className={buttonVariants({ variant: "outline", size: "sm", className: "gap-1.5" })}>
        <Settings2 className="size-4" />스터디룸 설정
      </DialogTrigger>
      <DialogContent showCloseButton={!pending} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>스터디룸 설정</DialogTitle>
          <DialogDescription>이름과 소개, 공개 여부, 입장 비밀번호를 바꿀 수 있어요. 목표와 난이도는 지난 기록을 위해 그대로 둬요.</DialogDescription>
        </DialogHeader>

        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-5 py-1">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="study-room-settings-name">스터디룸 이름</Label>
              <span className="text-xs tabular-nums text-muted-foreground">{Array.from(name).length}/30</span>
            </div>
            <Input id="study-room-settings-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={30} />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="study-room-settings-description">소개</Label>
              <span className="text-xs tabular-nums text-muted-foreground">{Array.from(description).length}/100</span>
            </div>
            <Input id="study-room-settings-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={100} placeholder="스터디를 한 줄로 소개해 주세요." />
          </div>

          <div className="flex flex-col gap-2">
            <Label>공개 설정</Label>
            <button
              type="button"
              role="switch"
              aria-checked={isPrivate}
              onClick={() => {
                setIsPrivate((value) => !value)
                setPassword("")
                setPasswordTouched(false)
              }}
              className="flex items-center justify-between gap-4 rounded-2xl bg-muted/55 p-4 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-muted-foreground">
                  {isPrivate ? <LockKeyhole className="size-4" /> : <Globe2 className="size-4" />}
                </span>
                <span>
                  <span className="block text-sm font-medium">{isPrivate ? "비공개 스터디룸" : "공개 스터디룸"}</span>
                  <span className="block text-xs text-muted-foreground">{isPrivate ? "참여할 때 비밀번호가 필요해요." : "누구나 방 정보를 보고 참여할 수 있어요."}</span>
                </span>
              </span>
              <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${isPrivate ? "bg-primary" : "bg-foreground/20"}`}>
                <span className={`absolute top-1 size-4 rounded-full bg-white transition-transform ${isPrivate ? "translate-x-6" : "translate-x-1"}`} />
              </span>
            </button>

            {isPrivate && (
              <div className="mt-1 flex flex-col gap-2">
                <Label htmlFor="study-room-settings-password">{requiresPassword ? "입장 비밀번호" : "새 입장 비밀번호"}</Label>
                <Input
                  ref={passwordInputRef}
                  id="study-room-settings-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onBlur={() => setPasswordTouched(true)}
                  aria-invalid={showPasswordError || undefined}
                  aria-describedby={showPasswordError ? "study-room-settings-password-error" : undefined}
                  className="aria-invalid:border-destructive"
                  minLength={8}
                  maxLength={50}
                  autoComplete="new-password"
                  placeholder={requiresPassword ? "8~50자" : "바꿀 때만 입력, 8~50자"}
                />
                {showPasswordError && <p id="study-room-settings-password-error" role="alert" className="text-xs text-destructive">비밀번호는 8~50자로 입력해 주세요.</p>}
              </div>
            )}
            {initialIsPrivate && isPrivate && <p className="text-xs text-muted-foreground">비워 두면 기존 비밀번호를 그대로 써요. 바꾸면 기존 비밀번호로 둘러보던 사람은 새 비밀번호를 다시 입력해야 해요.</p>}
            {initialIsPrivate && !isPrivate && <p className="text-xs text-muted-foreground">공개로 저장하면 기존 입장 비밀번호가 폐기돼요.</p>}
          </div>
        </fieldset>

        {/* 되돌리기 어려운 관리 작업은 설정 칸과 줄로 나눠 아래쪽에 둔다(저장 버튼은 설정 칸에만 적용) */}
        <section aria-labelledby="study-room-manage-title" className="flex flex-col gap-4 border-t pt-5">
          <h3 id="study-room-manage-title" className="text-sm font-semibold">관리</h3>
          <div className="flex flex-col gap-2">
            <Label>방장 넘기기</Label>
            {otherMembers.length ? (
              <div className="flex gap-2">
                <Select value={newOwnerId} onValueChange={(value) => setNewOwnerId(value as string | null)} disabled={pending}>
                  <SelectTrigger className="min-w-0 flex-1" aria-label="방장을 넘길 멤버">
                    <SelectValue>{newOwnerName ?? "멤버 고르기"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {otherMembers.map((member) => <SelectItem key={member.userId} value={member.userId}>{member.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <ConfirmPopover
                  open={confirming === "transfer"}
                  onOpenChange={(value) => setConfirming(value ? "transfer" : null)}
                  trigger={<Button type="button" variant="outline" disabled={!newOwnerId || pending}>넘기기</Button>}
                  title={`${newOwnerName ?? "선택한 멤버"}님에게 방장을 넘길까요?`}
                  description="넘기면 스터디룸 설정은 새 방장만 바꿀 수 있어요. 나는 멤버로 남고, 원하면 나갈 수 있어요."
                  confirmLabel="방장 넘기기"
                  pending={managePending}
                  onConfirm={transfer}
                />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">넘길 멤버가 없어요. 다른 멤버가 참여하면 넘길 수 있어요.</p>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">스터디룸을 삭제하면 되돌릴 수 없어요.</p>
            <ConfirmPopover
              open={confirming === "delete"}
              onOpenChange={(value) => setConfirming(value ? "delete" : null)}
              trigger={<Button type="button" variant="destructive" size="sm" disabled={pending}>스터디룸 삭제</Button>}
              title="스터디룸을 삭제할까요?"
              description={`멤버 ${memberCount}명의 풀이현황과 라운지 메시지가 함께 사라지고 되돌릴 수 없어요.`}
              confirmLabel="스터디룸 삭제"
              pending={managePending}
              onConfirm={remove}
            />
          </div>
        </section>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>취소</Button>
          <Button type="button" disabled={pending || !changed} aria-busy={savePending} onClick={save}>
            변경사항 저장
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  )
}
