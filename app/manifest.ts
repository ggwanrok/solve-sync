import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SolveSync",
    short_name: "SolveSync",
    description: "프로그래머스와 백준 풀이를 자동으로 모아 진행도를 보고, 친구들과 스터디룸에서 함께 목표를 채우는 알고리즘 스터디",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#285cc2",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
