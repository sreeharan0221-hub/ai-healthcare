import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

export function proxy(req: any, event: any) {
  try {
    if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !process.env.CLERK_SECRET_KEY) {
      return NextResponse.next();
    }
    return clerkMiddleware()(req, event);
  } catch (error) {
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html|css|js|gif|svg|png|webp|jpg|jpeg|zip|images|txt|ico|xml|json|txt|woff2?|otf|ttf|woff|map|map\\.js|json|css\\.map|js\\.map)).*)',
    '/(api|trpc)(.*)',
  ],
};
