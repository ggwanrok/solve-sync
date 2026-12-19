import { NextResponse } from "next/server"
import { createRequestClient } from "@/utils/supabase/request"

export async function GET(request: Request) {
  const { supabase, accessToken } = await createRequestClient(request)
  const { data: { user } } = await supabase.auth.getUser(accessToken)
  if (!user) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 })

  const rawQuery = new URL(request.url).searchParams.get("q") || ""
  const query = rawQuery.trim().toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "").slice(0, 20)
  if (!query) return NextResponse.json({ profiles: [] })

  const escapedQuery = query.replace(/[\\%_]/g, "\\$&")
  const search = (pattern: string, limit: number) => supabase
    .from("profiles")
    .select("id,handle,nickname,avatar_url")
    .not("handle", "is", null)
    .neq("id", user.id)
    .ilike("handle", pattern)
    .order("handle")
    .limit(limit)
  // 앞부분이 같은 아이디를 먼저 받는다. 정확히 같은 아이디는 그중 맨 앞에 온다(가운데만 같은 아이디에 밀려 빠지지 않게).
  // 8개가 안 되면 가운데가 같은 아이디로 채운다.
  const prefix = await search(`${escapedQuery}%`, 8)
  const contains = !prefix.error && (prefix.data?.length ?? 0) < 8 ? await search(`%${escapedQuery}%`, 20) : null
  const error = prefix.error || contains?.error
  const data = [...(prefix.data || []), ...(contains?.data || []).filter((row) => !prefix.data?.some((first) => first.id === row.id))]
  if (error) {
    console.error("friend profile search failed", { userId: user.id, code: error.code, message: error.message })
    return NextResponse.json({ error: "아이디를 검색하지 못했어요." }, { status: 500 })
  }

  const profiles = (data || [])
    .sort((first, second) => {
      const firstStarts = first.handle?.startsWith(query) ? 0 : 1
      const secondStarts = second.handle?.startsWith(query) ? 0 : 1
      return firstStarts - secondStarts || (first.handle || "").localeCompare(second.handle || "")
    })
    .slice(0, 8)
  return NextResponse.json({ profiles })
}
