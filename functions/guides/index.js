// Гайды временно убраны с сайта: старые ссылки ведут на полный гайд «С чего начать».
export async function onRequestGet({ request }) {
  return Response.redirect(new URL('/start/', request.url).toString(), 301);
}
