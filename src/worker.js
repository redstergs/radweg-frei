import {connect} from "cloudflare:sockets";
import { reports } from "./reports.js";
import { auth } from "./auth.js";
export default { async fetch(request, env) {
  const url = new URL(request.url);
  // No report data is accepted by this prototype. Production must add authentication.
  if (url.pathname === "/health") return Response.json({status:"ok",stage:"prototype"});
  if (url.pathname.startsWith("/api/reports/")) return reports(request,env,connect);
  if (url.pathname.startsWith("/api/auth/")) return auth(request,env,connect);
  if (url.pathname.startsWith("/api/")) return Response.json({error:"Not implemented"},{status:501});
  if (!["GET","HEAD"].includes(request.method)) return new Response("Method not allowed",{status:405});
  const response = await env.ASSETS.fetch(request);
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options","nosniff");
  headers.set("Referrer-Policy","strict-origin-when-cross-origin");
  headers.set("Content-Security-Policy","default-src 'self'; img-src 'self' blob: data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  return new Response(response.body,{status:response.status,headers});
}};