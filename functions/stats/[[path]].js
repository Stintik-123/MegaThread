// Старый адрес страницы статистики: сама страница удалена, ведём на главную.
export function onRequest({ request }) {
  return Response.redirect(new URL('/', request.url).toString(), 301);
}
