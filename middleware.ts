import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

// 로그인 필수 라우트만 보호.
// 공개 (통합계약 E): /, /c/*, /u/*, /r/*, /pricing, /report, /api/events, /api/jobs/process
// 익명 생성 경로: /create, /api/cards, /api/upload/presign
const isProtectedRoute = createRouteMatcher(['/dashboard(.*)']);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
