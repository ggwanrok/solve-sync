import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export default function StudyRoomNotFound() {
  return (
    <div className="page-container max-w-3xl">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <p className="text-sm text-muted-foreground">스터디룸을 찾을 수 없어요. 삭제되었거나 주소가 바뀌었을 수 있어요.</p>
          <Button variant="outline" render={<Link href="/study" />} nativeButton={false}>스터디룸 목록으로</Button>
        </CardContent>
      </Card>
    </div>
  )
}
