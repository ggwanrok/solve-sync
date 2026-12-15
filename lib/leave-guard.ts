// 링크가 아닌 코드 이동(router.push)도 저장하지 않은 내용을 확인하게 하는 공용 경고.
let warning: string | null = null

export function setLeaveWarning(message: string | null) {
  warning = message
}

export function confirmLeave() {
  return !warning || window.confirm(warning)
}
