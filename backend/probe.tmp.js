require("dotenv").config();
const m=require("mongoose");
(async()=>{
  await m.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:15000});
  const cols=await m.connection.db.listCollections().toArray();
  for(const c of cols){console.log(c.name, await m.connection.db.collection(c.name).estimatedDocumentCount());}
  const cand=await m.connection.db.collection("candidates").findOne({"stage3":{$exists:true}});
  console.log(JSON.stringify(cand&&cand.stage3,null,1).slice(0,1200));
  process.exit(0);
})().catch(e=>{console.log("ERR",e.message);process.exit(1)});
