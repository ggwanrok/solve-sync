// 프로필 창처럼 채팅 독 밖에서 친구와의 1:1 대화를 여는 신호. 채팅 독이 받아서 방을 만들거나 기존 방을 연다.
export type OpenChatTarget = { id: string; handle: string; nickname: string | null; avatar_url: string | null }

const OPEN_CHAT_EVENT = "solvesync:open-chat"

export function openChatWith(target: OpenChatTarget) {
  window.dispatchEvent(new CustomEvent<OpenChatTarget>(OPEN_CHAT_EVENT, { detail: target }))
}

export function onOpenChat(handler: (target: OpenChatTarget) => void) {
  const listener = (event: Event) => handler((event as CustomEvent<OpenChatTarget>).detail)
  window.addEventListener(OPEN_CHAT_EVENT, listener)
  return () => window.removeEventListener(OPEN_CHAT_EVENT, listener)
}
