"use client"

import { animate, motion, useMotionValue, useTransform } from "motion/react"
import { useEffect } from "react"
import { DURATION, EASE } from "@/lib/motion"

const numberFormat = new Intl.NumberFormat("ko-KR")

// 값이 바뀔 때만 짧게 tween한다. 첫 렌더는 그대로 보여준다.
export function AnimatedNumber({ value, suffix = "" }: { value: number; suffix?: string }) {
  const motionValue = useMotionValue(value)
  const text = useTransform(motionValue, (latest) => `${numberFormat.format(Math.round(latest))}${suffix}`)

  useEffect(() => {
    const controls = animate(motionValue, value, { duration: DURATION.enter, ease: EASE })
    return () => controls.stop()
  }, [motionValue, value])

  return <motion.span className="tabular-nums">{text}</motion.span>
}
