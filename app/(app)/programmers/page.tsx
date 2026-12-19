import type { Metadata } from "next"
import Link from "next/link"
import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ExtensionBrowserStatusPanel } from "@/components/extension-browser-connection"

export const metadata: Metadata = {
  title: "연동 방법 | SolveSync",
  description: "SolveSync Chrome 확장 프로그램을 설치하고 프로그래머스와 백준 풀이를 자동으로 기록하는 방법이에요.",
}

const CHROME_WEB_STORE_URL = "https://chromewebstore.google.com/detail/solvesync/dgghaooaokpafdhjgieajelgbilacmkd?hl=ko&utm_source=ext_sidebar"

// 웹 스토어와 확장 프로그램 화면이 이미 알려 주는 클릭은 다시 풀어 쓰지 않는다. 사용자가 헷갈리는 곳만 적는다.
const installSteps = [
  { title: "웹 스토어에서 추가", description: "위 ‘Chrome 웹 스토어에서 설치’를 눌러 웹 스토어를 열고 ‘Chrome에 추가’를 눌러 주세요." },
  { title: "SolveSync 고정하기", description: "Chrome 오른쪽 위 퍼즐 아이콘을 누르고 SolveSync 옆 고정 아이콘을 눌러 주세요. 도구 모음에서 바로 열 수 있어요." },
]

const connectSteps = [
  { title: "‘계정 연결’ 누르기", description: "도구 모음의 SolveSync 아이콘을 눌러 열고 ‘계정 연결’을 눌러 주세요." },
  { title: "로그인하고 이 기기 승인", description: "열린 창에서 Google로 로그인한 뒤 ‘이 기기 연결 승인’을 눌러 주세요. 확장 프로그램을 다시 열었을 때 ‘연결됨’이 보이면 끝난 거예요." },
]

function StepList({ steps }: { steps: typeof installSteps }) {
  return (
    <ol className="grid gap-3 sm:grid-cols-2">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-3 rounded-xl bg-muted/55 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-sm font-semibold text-foreground">
            {index + 1}
          </div>
          <div className="min-w-0">
            <p className="font-medium">{step.title}</p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{step.description}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

export default function ProgrammersGuidePage() {
  return (
    <div className="page-container max-w-4xl">
      <section className="overflow-hidden panel">
        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-[-0.035em] text-balance sm:text-3xl">프로그래머스와 백준 풀이 자동 기록 연결하기</h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                데스크톱 Chrome 확장 프로그램이 프로그래머스와 백준의 정답 제출을 감지해 SolveSync로 보내요.
              </p>
            </div>
            <Button
              render={<a href={CHROME_WEB_STORE_URL} target="_blank" rel="noreferrer" />}
              nativeButton={false}
              size="lg"
              className="shrink-0"
            >
              <ExternalLink />
              Chrome 웹 스토어에서 설치
            </Button>
          </div>
          <div className="mt-5 rounded-xl bg-muted/45 p-3">
            <ExtensionBrowserStatusPanel />
          </div>
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>1. Chrome 웹 스토어에서 설치</CardTitle>
          <CardDescription>이미 설치했다면 2번 계정 연결부터 하면 돼요.</CardDescription>
        </CardHeader>
        <CardContent>
          <StepList steps={installSteps} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. SolveSync 계정 연결</CardTitle>
          <CardDescription>이 Chrome에서 수집한 풀이를 현재 계정으로 보낼 수 있도록 승인해요.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <StepList steps={connectSteps} />
          <p className="text-xs leading-relaxed text-muted-foreground">기기마다 따로 연결되고, Google 비밀번호는 확장 프로그램에 전달되지 않아요. 여러 PC를 쓴다면 PC마다 한 번씩 연결해 주세요.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. 첫 풀이로 동작 확인</CardTitle>
          <CardDescription>설치와 연결이 끝났다면 실제 정답 기록이 들어오는지 확인해요.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-3">
            <li className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">1</span><p className="text-sm leading-relaxed">Chrome에서 프로그래머스나 백준에 로그인하고 문제를 하나 제출해 <strong className="font-medium">정답</strong> 판정을 받아 주세요.</p></li>
            <li className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">2</span><p className="text-sm leading-relaxed">SolveSync 확장 프로그램을 열어 <strong className="font-medium">마지막 동기화</strong> 시각이 방금으로 바뀌었는지 확인해 주세요.</p></li>
            <li className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">3</span><p className="text-sm leading-relaxed">SolveSync 대시보드로 돌아오면 풀이 기록과 잔디에 반영돼요.</p></li>
          </ol>
          <Button render={<Link href="/" />} nativeButton={false} variant="outline" className="mt-5">
            대시보드에서 확인하기
          </Button>
        </CardContent>
      </Card>

      <div className="panel p-5">
        <p className="text-sm font-medium">연결한 기기는 마이페이지에서 관리할 수 있어요.</p>
        <p className="mt-1 text-xs text-muted-foreground">오른쪽 위 프로필 사진 → 마이페이지에서 기기마다 마지막 동기화 시각을 보거나 연결을 해제할 수 있어요.</p>
      </div>
    </div>
  )
}
