import {NextRequest} from "next/server";
import {sql} from "drizzle-orm";
import {getSession,SESSION_COOKIE} from "@/server/auth/session";
import {encryptSecret,tokenDigest} from "@/server/auth/crypto";
import {withLab} from "@/server/db/tenant";
import {assertSameOrigin,fail} from "@/server/http";
const enabled=()=>process.env.MOBILE_PUSH_ENABLED==="true" && Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
async function handle(req:NextRequest,write:boolean){
 try {
  if(write)assertSameOrigin(req);
  const session=await getSession(),cookie=req.cookies.get(SESSION_COOKIE)?.value;
  if(!session?.lab || !cookie || session.impersonatedBy || session.user.mustChangePassword || session.user.labRole!=="owner")return Response.json({available:false},{status:write?403:200});
  const lab=session.lab.id,user=session.user.id,id=tokenDigest(cookie);
  if(!enabled())return Response.json({available:false},{status:write?503:200});
  if(write){
   const {token}=await req.json();
   if(token!==null && (typeof token!=="string" || token.length<20 || token.length>4096))return Response.json({error:"Invalid device"},{status:400});
   await withLab(lab,async tx=>{
    await tx.execute(sql`delete from mobile_devices where session_id=${id}`);
    if(token)await tx.execute(sql`delete from mobile_devices where token_hash=${tokenDigest(token)}`);
    if(token)await tx.execute(sql`insert into mobile_devices(session_id,lab_id,user_id,token_hash,encrypted_token) values(${id},${lab},${user},${tokenDigest(token)},${encryptSecret(token)})`);
   });
  }
  const rows=await withLab(lab,tx=>tx.select({found:sql<number>`1`}).from(sql`mobile_devices`).where(sql`session_id=${id}`));
  return Response.json({available:true,subscribed:rows.length>0},{headers:{"cache-control":"no-store"}});
 }catch(error){return fail(error)}
}
export const GET=(req:NextRequest)=>handle(req,false);
export const POST=(req:NextRequest)=>handle(req,true);
