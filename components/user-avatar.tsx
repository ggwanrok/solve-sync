import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { profileImageUrl } from "@/lib/profile"
import { cn } from "@/lib/utils"

// 사진이 없으면 이름 첫 글자를 보여 준다. 모두 같은 사람 그림이면 목록에서 누가 누군지 구분되지 않고,
// 흰 바탕 기본 사진은 어두운 화면에서 흰 동그라미로 튄다. 글자 크기는 동그라미 크기를 따라간다(@container).
// 이름은 늘 옆에 함께 보이거나 버튼 이름으로 붙어 있어서, 사진은 화면 낭독기에 다시 읽히지 않게 alt를 비운다.
export function UserAvatar({
  name,
  imageUrl,
  className,
}: {
  name: string
  imageUrl?: string | null
  className?: string
}) {
  const src = profileImageUrl(imageUrl)
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? ""
  return (
    <Avatar className={cn("@container size-9", className)}>
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback aria-hidden="true" className="bg-muted text-[42cqw] font-semibold text-muted-foreground">
        {initial}
      </AvatarFallback>
    </Avatar>
  )
}
