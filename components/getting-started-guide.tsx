"use client"

import { usePendingAction } from "@/lib/use-pending-action"
import { useState, useSyncExternalStore } from "react"
import { Check, Chrome, LogIn, SearchCheck } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { completeGettingStartedGuide } from "@/app/actions"
import { useExtensionConnection } from "@/components/extension-browser-connection"
import { CHROME_WEB_STORE_URL } from "@/lib/extension-browser-connection"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

const steps = [
  { icon: Chrome, title: "확장 프로그램 설치", description: "Chrome 웹 스토어에서 SolveSync를 추가해 주세요. 이미 설치했다면 다음 단계로 넘어가요." },
  { icon: LogIn, title: "계정 연결", description: "Chrome 도구 모음에서 SolveSync를 열고 ‘계정 연결’을 누른 뒤, Google로 로그인하고 이 기기 연결을 승인해 주세요." },
  { icon: SearchCheck, title: "연동 확인", description: "프로그래머스나 백준에서 문제를 맞히면 대시보드에 풀이 기록이 쌓여요. 여러 PC는 PC마다 한 번씩 연결해 주세요." },
]

// "나중에 하기"는 저장하지 않고 이 탭에서만 닫는다. 브라우저를 다시 열면 안내가 다시 뜬다.
const DEFERRED_KEY = "solvesync:getting-started-deferred"
const noSubscribe = () => () => {}
// 확장 프로그램은 PC의 Chrome에서만 설치할 수 있어, 터치 기기(휴대폰·태블릿)에서는 안내를 띄우지 않는다.
const isTouchDevice = () => window.matchMedia("(pointer: coarse)").matches

export function GettingStartedGuide({ deviceConnected }: { deviceConnected: boolean }) {
  const [open, setOpen] = useState(true)
  const deferred = useSyncExternalStore(noSubscribe, () => window.sessionStorage.getItem(DEFERRED_KEY) === "1", () => false)
  const touch = useSyncExternalStore(noSubscribe, isTouchDevice, () => false)
  const [chosenStep, setStep] = useState(deviceConnected ? 2 : 0)
  // 이 브라우저가 실제로 연결되면 버튼을 누르지 않아도 마지막 단계로 넘어간다.
  const { status } = useExtensionConnection()
  // 이미 설치돼 있으면(연결만 안 됨) 설치 단계는 건너뛴다.
  const installed = status === "disconnected" || status === "reconnect-required" || status === "different-account"
  const step = status === "connected" ? 2 : installed ? Math.max(chosenStep, 1) : chosenStep
  const { pending, start: startPending, finish: finishPending } = usePendingAction()
  const router = useRouter()

  function later() {
    window.sessionStorage.setItem(DEFERRED_KEY, "1")
    setOpen(false)
  }

  async function finish() {
    if (!startPending()) return
    try {
      const result = await completeGettingStartedGuide()
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      setOpen(false)
      router.refresh()
    } catch {
      toast.error("안내 완료 상태를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.")
    } finally {
      finishPending()
    }
  }

  if (!open || deferred || touch) return null

  return (
    // 공용 대화상자를 써서 Tab 키가 뒤 페이지로 빠지지 않고, Esc나 바깥 누르기는 "나중에 하기"와 같게 동작한다.
    <Dialog open onOpenChange={(next) => { if (!next && !pending) later() }}>
      <DialogContent showCloseButton={false} className="gap-0 break-keep sm:max-w-lg">
        <div>
          <DialogTitle className="text-lg font-semibold">SolveSync 시작하기</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">프로그래머스와 백준 풀이 기록을 가져오려면 이 브라우저의 확장 프로그램을 계정에 연결해 주세요.</DialogDescription>
        </div>
        <div className="space-y-3 py-2">
          {steps.map((item, index) => {
            const active = index === step
            const done = index < step
            return <div key={item.title} className={`flex gap-3 rounded-2xl p-4 ${active ? "bg-muted" : "bg-muted/45"}`}><div className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${done ? "bg-card text-success" : active ? "bg-card text-foreground" : "bg-card text-muted-foreground"}`}>{done ? <Check className="size-4" /> : <item.icon className="size-4" />}</div><div><p className="text-sm font-medium">{index + 1}. {item.title}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.description}</p>{index === 0 && active && <a href={CHROME_WEB_STORE_URL} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-medium text-primary underline-offset-4 hover:underline">Chrome 웹 스토어 열기</a>}</div></div>
          })}
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button type="button" variant="ghost" onClick={later} disabled={pending}>나중에 하기</Button>
          {step === 0 && <Button type="button" onClick={() => setStep(1)}>설치했어요</Button>}
          {step === 1 && <Button type="button" onClick={() => setStep(2)}>연결했어요</Button>}
          {step === 2 && <Button type="button" onClick={finish} disabled={pending} aria-busy={pending}>안내 완료</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
