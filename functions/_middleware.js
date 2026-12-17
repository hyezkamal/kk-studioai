export async function onRequest(context) {
  const url = new URL(context.request.url);

  if (url.hostname === "kk-studioai.pages.dev") {
    url.hostname = "kkstudioai.com";

    return Response.redirect(url.toString(), 301);
  }

  return context.next();
}
