"use client"

import { useEffect } from "react"

// 저장하지 않은 내용이 있을 때 페이지를 떠나기 전에 한 번 묻는 공용 경고.
// 링크, 코드 이동(router.push), 새로고침과 창 닫기, 브라우저 뒤로 가기를 모두 같은 문구로 확인한다.
let warning: string | null = null

export function confirmLeave() {
  return !warning || window.confirm(warning)
}

// 이미 확인을 받은 이동(새로고침 버튼 등)에서 브라우저의 떠나기 경고가 한 번 더 뜨지 않게 푼다.
export function allowLeave() {
  warning = null
}

// message가 있는 동안 경고를 건다. 없으면(저장했거나 되돌렸으면) 푼다.
export function useLeaveGuard(message: string | null) {
  useEffect(() => {
    if (!message) return
    warning = message

    function warnUnload(event: BeforeUnloadEvent) {
      if (!warning) return
      event.preventDefault()
      event.returnValue = ""
    }

    function confirmLinkLeave(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!link || link.target === "_blank") return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      if (confirmLeave()) return
      event.preventDefault()
      event.stopPropagation()
    }

    // 브라우저 뒤로 가기는 막을 수 없으므로, 같은 주소의 기록을 하나 더 쌓아 두고 그 기록에서 물러날 때 확인한다.
    // 취소하면 다시 쌓고, 확인하면 한 번 더 뒤로 가 실제 이전 페이지로 간다.
    // 채팅 대화창이 쌓은 기록 표시(__chatWindow)는 옮겨 오지 않는다. 서로의 기록을 자기 것으로 착각하지 않게.
    const { __chatWindow: _chatWindow, ...currentState } = window.history.state ?? {}
    const guardState = { ...currentState, __leaveGuard: true }
    window.history.pushState(guardState, "", window.location.href)
    let leaving = false
    function confirmBack() {
      // 위에 쌓인 다른 기록(휴대폰 채팅 대화창)이 물러나 이 가드 기록으로 돌아온 것이면 페이지를 떠나는 게 아니다.
      if (leaving || !warning || window.history.state?.__leaveGuard) return
      if (window.confirm(warning)) {
        leaving = true
        warning = null
        window.history.back()
      } else {
        window.history.pushState(guardState, "", window.location.href)
      }
    }

    window.addEventListener("beforeunload", warnUnload)
    document.addEventListener("click", confirmLinkLeave, true)
    window.addEventListener("popstate", confirmBack)
    return () => {
      warning = null
      window.removeEventListener("beforeunload", warnUnload)
      document.removeEventListener("click", confirmLinkLeave, true)
      window.removeEventListener("popstate", confirmBack)
      // 저장해서 경고가 풀리면 쌓아 둔 기록을 걷어 낸다. 다른 페이지로 옮겨 가며 풀릴 때는 이미 지난 기록이라 두지 않는다.
      if (!leaving && window.history.state?.__leaveGuard) window.history.back()
    }
  }, [message])
}
