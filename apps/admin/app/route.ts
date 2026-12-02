export function GET(request: Request) {
  return Response.redirect(new URL('/ar', request.url), 307);
}
