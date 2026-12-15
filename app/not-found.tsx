import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export default function NotFound() {
  return (
    // 앱 틀 밖에서 그려지므로 여백과 가운데 정렬을 직접 준다.
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="page-container max-w-3xl">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
            <p className="text-sm text-muted-foreground">찾는 페이지가 없어요. 주소가 바뀌었거나 삭제되었을 수 있어요.</p>
            <Button variant="outline" render={<Link href="/" />} nativeButton={false}>대시보드로 가기</Button>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
