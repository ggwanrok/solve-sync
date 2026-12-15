"use client"

import { RouteError } from "@/components/route-error"

export default function SignedInError({ reset }: { reset: () => void }) {
  return <RouteError reset={reset} />
}
