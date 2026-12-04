import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * 배포 경로. GitHub Pages 프로젝트 사이트 https://webgame-kr.github.io/nursing-step/ 에 맞춘다.
 * 다른 주소(사용자 지정 도메인 등)로 올릴 때는 VITE_BASE=/ 처럼 바꿔서 빌드한다.
 * 개발 서버는 루트(/)에서 연다. 라우팅은 해시(#/...)라 새로고침·직접 접근에 서버 설정이 필요 없다.
 */
const PAGES_BASE = process.env.VITE_BASE ?? '/nursing-step/';

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), tailwindcss()],
  // 빌드와 미리보기(vite preview)는 배포와 같은 하위 경로, 개발 서버만 루트
  base: command === 'build' || isPreview ? PAGES_BASE : '/',
  preview: {
    port: 4173,
    strictPort: true,
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}));
