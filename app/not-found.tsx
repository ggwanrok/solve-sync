import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export default function NotFound() {
  return (
    <div className="page-container max-w-3xl">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <p className="text-sm text-muted-foreground">찾는 페이지가 없어요. 주소가 바뀌었거나 삭제되었을 수 있어요.</p>
          <Button variant="outline" render={<Link href="/" />} nativeButton={false}>대시보드로 가기</Button>
        </CardContent>
      </Card>
    </div>
  )
}
