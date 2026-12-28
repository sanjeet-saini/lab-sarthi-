// Run once a minute as a trusted app worker. No patient information is sent to FCM.
import {readFile} from "node:fs/promises";
import {createSign} from "node:crypto";
import {sql} from "drizzle-orm";
import {withPlatform} from "./db/tenant";
import {decryptSecret} from "./auth/crypto";
const messages={report:"A report has been approved.",wallet:"Your lab wallet balance is low.",trial:"Your lab trial is ending soon."};
export async function dispatchMobilePush(){
 if(process.env.MOBILE_PUSH_ENABLED!=="true")return;
 const key=JSON.parse(await readFile(process.env.GOOGLE_APPLICATION_CREDENTIALS!,"utf8"));
 if(!/^[a-z0-9-]+$/.test(key.project_id))throw Error("Invalid Firebase project");
 const now=Math.floor(Date.now()/1000), audience="https://oauth2.googleapis.com/token";
 const encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
 const unsigned=encode({alg:"RS256",typ:"JWT"})+"."+encode({iss:key.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:audience,iat:now,exp:now+3600});
 const assertion=unsigned+"."+createSign("RSA-SHA256").update(unsigned).sign(key.private_key,"base64url");
 const auth=await fetch(audience,{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(15000)});
 if(!auth.ok)throw Error("Firebase authorization failed");
 const {access_token}=await auth.json();
 for(let n=0;n<50;n++){
  const delivered=await withPlatform(async tx=>{
   const [job]=await tx.select({id:sql<string>`a.id`,kind:sql<keyof typeof messages>`a.kind`,token:sql<string>`d.encrypted_token`})
    .from(sql`mobile_alerts a join mobile_devices d using(session_id) join sessions s on s.id=d.session_id join users u on u.id=s.user_id`)
    .where(sql`s.expires_at>now() and u.active and u.lab_id=a.lab_id and u.lab_role='owner' and a.created_at>now()-interval '1 day' and a.attempts<5 and a.next_attempt<=now()`)
    .orderBy(sql`a.created_at`).limit(1).for("update",{skipLocked:true});
   if(!job)return false;
   const res=await fetch("https://fcm.googleapis.com/v1/projects/"+key.project_id+"/messages:send",{method:"POST",headers:{authorization:"Bearer "+access_token,"content-type":"application/json"},body:JSON.stringify({message:{token:decryptSecret<string>(job.token),notification:{title:"Lab Sarthi",body:messages[job.kind]},android:{ttl:"3600s",notification:{visibility:"PRIVATE"}}}}),signal:AbortSignal.timeout(10000)});
   if(res.ok)await tx.execute(sql`delete from mobile_alerts where id=${job.id}`);
   else await tx.execute(sql`update mobile_alerts set attempts=attempts+1,next_attempt=now()+interval '10 minutes' where id=${job.id}`);
   return true;
  });if(!delivered)break;
 }
 await withPlatform(tx=>tx.execute(sql`delete from mobile_alerts where created_at<now()-interval '1 day'`));
}

