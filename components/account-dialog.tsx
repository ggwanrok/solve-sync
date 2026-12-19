"use client"

import { Camera, LoaderCircle, LogOut, MonitorSmartphone, NotebookPen, Save, Trash2, Unplug } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useRef, useState } from "react"
import { toast } from "sonner"
import { usePendingActions } from "@/lib/use-pending-action"
import { authenticatedFetch } from "@/lib/authenticated-fetch"
import { ConfirmPopover } from "@/components/confirm-popover"
import { ExtensionBrowserStatusPanel, useExtensionConnection } from "@/components/extension-browser-connection"
import { ProfileImageCropDialog } from "@/components/profile-image-crop-dialog"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAX_EXTENSION_CONNECTIONS } from "@/lib/extension-connect"
import { registeredExtensionDevicesLabel, type ExtensionDevice } from "@/lib/extension-browser-connection"
import { isSupportedProfileImage, NICKNAME_MAX_LENGTH, PROFILE_BIO_MAX_LENGTH, PROFILE_IMAGE_INPUT_MAX_BYTES } from "@/lib/profile"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"
import { formatDateTime } from "@/lib/date-format"

export type AccountUser = {
  id: string
  name: string
  handle: string
  bio: string
  problemMemoPromptEnabled: boolean
  avatarUrl: string | null
  extensionDevices: ExtensionDevice[] | null
}


export function AccountDialog({ user, open, onOpenChange }: { user: AccountUser; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter()
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const { devices, recheck, currentInstallationId } = useExtensionConnection()
  const actions = usePendingActions()
  const loggingOut = actions.keys.has("logout")
  const [nickname, setNickname] = useState(user.name)
  const [bio, setBio] = useState(user.bio)
  const [savedProfile, setSavedProfile] = useState({ nickname: user.name, bio: user.bio })
  const [problemMemoPromptEnabled, setProblemMemoPromptEnabled] = useState(user.problemMemoPromptEnabled)
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl)
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null)
  const savingProfile = actions.keys.has("profile")
  const savingPreferences = actions.keys.has("preferences")
  const uploadingAvatar = actions.keys.has("avatar")
  const [revokedDevices, setRevokedDevices] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmDevice, setConfirmDevice] = useState<string | null>(null)
  const deleting = actions.keys.has("delete")

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!actions.start("profile")) return
    try {
      const response = await authenticatedFetch("/api/account", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nickname, bio }),
      })
      const result = await response.json() as { error?: string; nickname?: string; bio?: string }
      if (!response.ok || !result.nickname) return toast.error(result.error || "프로필을 변경하지 못했어요.")
      setSavedProfile({ nickname: result.nickname, bio: result.bio || "" })
      setNickname(result.nickname)
      setBio(result.bio || "")
      toast.success("프로필을 변경했어요.")
      router.refresh()
    } catch {
      toast.error("프로필을 변경하지 못했어요.")
    } finally {
      actions.finish("profile")
    }
  }

  const toggleProblemMemoPrompt = async () => {
    const nextEnabled = !problemMemoPromptEnabled
    if (!actions.start("preferences")) return
    try {
      const response = await authenticatedFetch("/api/account/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ problemMemoPromptEnabled: nextEnabled }),
      })
      const result = await response.json() as { error?: string; problemMemoPromptEnabled?: boolean }
      if (!response.ok || typeof result.problemMemoPromptEnabled !== "boolean") {
        return toast.error(result.error || "개인 설정을 변경하지 못했어요.")
      }
      setProblemMemoPromptEnabled(result.problemMemoPromptEnabled)
      toast.success(result.problemMemoPromptEnabled ? "풀이 성공 후 문제 메모를 열어요." : "문제 메모 자동 열기를 껐어요.")
      router.refresh()
    } catch {
      toast.error("개인 설정을 변경하지 못했어요.")
    } finally {
      actions.finish("preferences")
    }
  }

  const selectAvatar = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!isSupportedProfileImage(file, PROFILE_IMAGE_INPUT_MAX_BYTES)) {
      event.target.value = ""
      return toast.error("JPG, PNG, WebP 형식의 5MB 이하 이미지를 선택해 주세요.")
    }
    setAvatarCropFile(file)
  }

  const uploadAvatar = async (optimizedFile: File) => {
    if (!actions.start("avatar")) return false
    try {
      const formData = new FormData()
      formData.set("avatar", optimizedFile)
      const response = await authenticatedFetch("/api/account/avatar", { method: "POST", body: formData })
      const result = await response.json() as { error?: string; avatarUrl?: string }
      if (!response.ok || !result.avatarUrl) {
        toast.error(result.error || "프로필 사진을 업로드하지 못했어요.")
        return false
      }
      setAvatarUrl(result.avatarUrl)
      toast.success("프로필 사진을 변경했어요.")
      router.refresh()
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "프로필 사진을 업로드하지 못했어요.")
      return false
    } finally {
      actions.finish("avatar")
    }
  }

  const closeAvatarCrop = useCallback(() => {
    setAvatarCropFile(null)
    if (avatarInputRef.current) avatarInputRef.current.value = ""
  }, [])

  const revokeDevice = async (installationId: string) => {
    if (!actions.start(`device:${installationId}`)) return
    try {
      const response = await authenticatedFetch("/api/extension/devices", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ installationId }),
      })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "기기 연결을 해제하지 못했어요.")
      const device = devices?.find((device) => device.installationId === installationId)
      if (device) setRevokedDevices((current) => ({ ...current, [installationId]: device.connectedAt }))
      setConfirmDevice(null)
      toast.success("선택한 기기의 연결을 해제했어요.")
      recheck()
    } catch {
      toast.error("기기 연결을 해제하지 못했어요.")
    } finally {
      actions.finish(`device:${installationId}`)
    }
  }

  const deleteAccount = async () => {
    if (actions.getSnapshot().size > 0) return
    if (!actions.start("delete")) return
    try {
      const response = await authenticatedFetch("/api/account", { method: "DELETE" })
      const body = await response.text()
      let result: { error?: string } = {}
      try { result = body ? JSON.parse(body) : {} } catch { /* Vercel timeout/error page */ }
      if (!response.ok) return toast.error(result.error || "탈퇴 처리에 실패했어요.")
      await createClient().auth.signOut({ scope: "local" })
      window.location.replace("/login")
    } catch {
      toast.error("탈퇴 요청을 완료하지 못했어요. 네트워크 상태를 확인해 주세요.")
    } finally {
      actions.finish("delete")
    }
  }

  const logout = async () => {
    if (actions.getSnapshot().size > 0 || !actions.start("logout")) return
    try {
      const { error } = await createClient().auth.signOut({ scope: "local" })
      if (error) throw error
      window.location.replace("/auth/signout")
    } catch {
      toast.error("로그아웃하지 못했어요. 다시 시도해 주세요.")
      actions.finish("logout")
    }
  }

  // 최근에 쓴 기기가 위로(목록 옆 글자가 마지막 동기화 시각이라, 연결한 순서로 두면 뒤섞여 보인다)
  const visibleDevices = devices
    ?.filter((device) => revokedDevices[device.installationId] !== device.connectedAt)
    .sort((a, b) => Date.parse(b.lastSeenAt ?? b.connectedAt) - Date.parse(a.lastSeenAt ?? a.connectedAt)) ?? null

  return (
    <Dialog open={open} onOpenChange={(next) => {
      // 저장하지 않은 표시 이름과 소개는 닫을 때 되돌린다(다시 열거나 위쪽 이름에 저장 안 된 값이 남지 않게).
      if (!next) {
        setNickname(savedProfile.nickname)
        setBio(savedProfile.bio)
      }
      onOpenChange(next)
    }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>마이페이지</DialogTitle></DialogHeader>

        <fieldset disabled={deleting || loggingOut} className="min-w-0 space-y-5">
        <div className="rounded-2xl bg-muted/45 p-4">
          <div className="flex items-center gap-4">
            <UserAvatar name={nickname} imageUrl={avatarUrl} className="size-16" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{nickname}</p>
              <p className="truncate text-xs text-muted-foreground">@{user.handle}</p>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={selectAvatar}
                disabled={uploadingAvatar}
                aria-label="프로필 사진 파일 선택"
              />
              <Button type="button" variant="outline" size="xs" className="mt-2" onClick={() => avatarInputRef.current?.click()} disabled={uploadingAvatar} aria-busy={uploadingAvatar}>
                <Camera />
                사진 변경
              </Button>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">원본 최대 5MB</p>

          <form className="mt-4 space-y-4" onSubmit={saveProfile}>
            <div className="space-y-2">
              <Label htmlFor="account-nickname">표시 이름</Label>
              <Input
                id="account-nickname"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                minLength={2}
                maxLength={NICKNAME_MAX_LENGTH}
                disabled={savingProfile}
                required
              />
              <p className="text-[11px] text-muted-foreground">친구와 스터디룸에 표시되는 2~20자의 이름이에요.</p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="account-bio">한 줄 소개</Label>
                <span className="text-[11px] tabular-nums text-muted-foreground">{Array.from(bio).length}/{PROFILE_BIO_MAX_LENGTH}</span>
              </div>
              <Input
                id="account-bio"
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={PROFILE_BIO_MAX_LENGTH}
                placeholder="나를 한 줄로 소개해 주세요."
                disabled={savingProfile}
              />
              <p className="text-[11px] text-muted-foreground">작성한 소개는 랭킹에서 표시 이름 아래에 보여요.</p>
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={savingProfile || (nickname.trim() === savedProfile.nickname && bio.trim() === savedProfile.bio)}
                aria-busy={savingProfile}
              >
                <Save />
                저장
              </Button>
            </div>
          </form>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <NotebookPen className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">풀이 성공 시 문제 메모 열기</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={problemMemoPromptEnabled}
              aria-label="풀이 성공 시 문제 메모 열기"
              onClick={toggleProblemMemoPrompt}
              disabled={savingPreferences}
              className={cn(
                "relative h-7 w-12 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-wait disabled:opacity-60",
                problemMemoPromptEnabled ? "bg-primary" : "bg-muted-foreground/30",
              )}
            >
              {savingPreferences ? (
                <LoaderCircle className={cn(
                  "absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 animate-spin",
                  problemMemoPromptEnabled ? "text-primary-foreground" : "text-foreground",
                )} />
              ) : (
                <span className={cn(
                  "absolute top-1 left-1 size-5 rounded-full bg-white shadow-sm transition-transform",
                  problemMemoPromptEnabled && "translate-x-5",
                )} />
              )}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">{registeredExtensionDevicesLabel(visibleDevices?.length ?? null)}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">다른 브라우저에서 연결한 기기도 포함돼요. 계정당 최대 {MAX_EXTENSION_CONNECTIONS}대까지 연결할 수 있어요.</p>
            </div>
            <MonitorSmartphone className="size-5 shrink-0 text-muted-foreground" />
          </div>

          <ExtensionBrowserStatusPanel className="mt-3" />

          {devices === null ? (
            <p className="mt-3 rounded-xl bg-card p-3 text-xs text-muted-foreground">등록된 기기를 불러오지 못했어요. 다시 확인을 눌러 주세요.</p>
          ) : visibleDevices?.length ? (
            <div className="mt-3 space-y-2">
              {visibleDevices.map((device) => (
                <div key={device.installationId} className="flex items-center gap-3 rounded-xl bg-card p-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                      <span className="truncate">{device.deviceName}</span>
                      {/* 이름이 같은 기기(같은 OS의 두 PC 등)를 구분할 수 있게 지금 브라우저를 표시한다 */}
                      {device.installationId === currentInstallationId && <span className="shrink-0 text-[11px] font-normal text-primary">이 브라우저</span>}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {device.lastSeenAt ? `마지막 동기화 ${formatDateTime(device.lastSeenAt)}` : `연결 ${formatDateTime(device.connectedAt)}`}
                    </p>
                  </div>
                  <ConfirmPopover
                    open={confirmDevice === device.installationId}
                    onOpenChange={(open) => setConfirmDevice(open ? device.installationId : null)}
                    trigger={
                      <Button type="button" variant="ghost" size="icon-sm" className="shrink-0 text-destructive hover:text-destructive" aria-label={`${device.deviceName} 연결 해제`}>
                        <Unplug className="size-4" />
                      </Button>
                    }
                    title={`${device.deviceName} 연결을 해제할까요?`}
                    description="이 기기의 확장 프로그램은 더 이상 풀이를 보내지 않아요. 다시 쓰려면 확장 프로그램에서 계정을 다시 연결해야 해요."
                    confirmLabel="연결 해제"
                    pending={actions.keys.has(`device:${device.installationId}`)}
                    onConfirm={() => void revokeDevice(device.installationId)}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-card p-3 text-center text-xs text-muted-foreground">계정에 등록된 기기가 없어요.</p>
          )}
        </div>

        </fieldset>
        <Button type="button" variant="outline" className="w-full" onClick={logout} disabled={actions.keys.size > 0} aria-busy={loggingOut}><LogOut className="size-4" />로그아웃</Button>
        <ConfirmPopover
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          trigger={<Button type="button" variant="destructive" className="w-full" disabled={actions.keys.size > 0}><Trash2 className="size-4" />회원 탈퇴</Button>}
          title="정말 탈퇴할까요?"
          description="계정과 풀이, 메모, 친구 관계가 삭제되며 복구할 수 없어요. 내가 방장인 스터디룸은 다른 멤버에게 넘어가고, 보낸 채팅 메시지는 보낸 사람 없이 대화방에 남아요."
          confirmLabel="영구 삭제"
          pending={deleting}
          onConfirm={() => void deleteAccount()}
        />
        {avatarCropFile && <ProfileImageCropDialog file={avatarCropFile} onCancel={closeAvatarCrop} onApply={uploadAvatar} />}
      </DialogContent>
    </Dialog>
  )
}
