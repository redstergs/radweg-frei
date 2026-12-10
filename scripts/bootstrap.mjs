import {randomBytes,randomUUID,createHash} from "node:crypto";
const [email,name,origin="https://radweg.stein.fun"]=process.argv.slice(2);
if(!email||!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!origin.startsWith("https://"))throw Error("Usage: node scripts/bootstrap.mjs EMAIL NAME HTTPS_ORIGIN");
const id=randomUUID(),token=randomBytes(32).toString("hex"),hash=createHash("sha256").update(token).digest("hex"),sql=s=>"'"+s.replaceAll("'","''")+"'";
console.log("BEGIN;\nINSERT INTO users(id,email,name,role) SELECT "+[id,email.toLowerCase(),name,"admin"].map(sql).join(",")+" WHERE NOT EXISTS(SELECT 1 FROM users);\nINSERT INTO invitations SELECT "+sql(hash)+","+sql(id)+","+ (Date.now()+86400000)+" WHERE EXISTS(SELECT 1 FROM users WHERE id="+sql(id)+");\nCOMMIT;");
console.error("Private one-time invitation: "+origin+"/#invite="+token);
