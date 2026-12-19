// 화면에 띄울 오류 문구. 서버와 DB 문구는 한국어로 맞춰 두었고, 그 밖의 원문(네트워크·브라우저 오류 등 영어)은 정해 둔 문구로 바꾼다.
export function koreanMessage(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : ""
  return /[가-힣]/.test(message) ? message : fallback
}
