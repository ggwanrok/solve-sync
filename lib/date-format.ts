// 화면의 날짜와 시각은 이 형식만 쓴다. 모두 한국 시간 기준(lib/calendar의 APP_TIME_ZONE과 같은 값).
// node --test가 경로 별칭을 풀지 못해 값을 직접 적는다.
const APP_TIME_ZONE = "Asia/Seoul"
// 날짜 "2026. 12. 15.", 시각은 24시간제 "15:07", 올해 안의 가까운 기록은 연도를 뺀 "12. 15. 15:07".
const dateFormatter = new Intl.DateTimeFormat("ko-KR", { timeZone: APP_TIME_ZONE, year: "numeric", month: "numeric", day: "numeric" })
const monthDayFormatter = new Intl.DateTimeFormat("ko-KR", { timeZone: APP_TIME_ZONE, month: "numeric", day: "numeric" })
const timeFormatter = new Intl.DateTimeFormat("ko-KR", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

type DateInput = string | number | Date

export const formatDate = (value: DateInput) => dateFormatter.format(new Date(value))
export const formatMonthDay = (value: DateInput) => monthDayFormatter.format(new Date(value))
export const formatTime = (value: DateInput) => timeFormatter.format(new Date(value))
export const formatDateTime = (value: DateInput) => `${formatDate(value)} ${formatTime(value)}`
export const formatMonthDayTime = (value: DateInput) => `${formatMonthDay(value)} ${formatTime(value)}`
