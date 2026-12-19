export type StudyNotificationType = "goal_reminder" | "goal_missed" | "weekly_summary" | "period_summary" | "poke" | "mention"

export type StudyNotification = {
  id: string
  studyId: string
  type: StudyNotificationType
  title: string
  body: string
  url: string
  createdAt: string
  readAt: string | null
}

export type StudyNotificationInbox = {
  items: StudyNotification[]
  unreadCount: number
  // 불러오지 못했다. 비어 있는 알림함("아직 쌓인 알림이 없어요")과 구분한다.
  failed?: boolean
}
