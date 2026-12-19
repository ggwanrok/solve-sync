import { Fragment, type ReactNode } from "react"

// 화면 글자에 가운뎃점을 쓰지 않는다. 짧은 항목 나열은 얇은 세로선으로 나누고, 화면 낭독기에는 쉼표로 읽힌다.
// 줄은 항목 사이에서만 바뀐다(날짜가 "2026. 12." / "15."로 쪼개지지 않게).
export function MetaSeparator() {
  return <><span aria-hidden="true" className="mx-1.5 inline-block h-2.5 w-px bg-border align-[-1px]" /><span className="sr-only">, </span></>
}

export function MetaList({ items }: { items: ReactNode[] }) {
  return items.filter((item) => item !== null && item !== undefined && item !== false && item !== "").map((item, index) => (
    <Fragment key={index}>{index > 0 && <MetaSeparator />}<span className="whitespace-nowrap">{item}</span></Fragment>
  ))
}
