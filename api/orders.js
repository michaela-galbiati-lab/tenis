const {Pool}=require('pg');
const {randomUUID,createHash}=require('node:crypto');
const {validate,uuid,inventory}=require('../server/domain.cjs');
const schema="CREATE TABLE IF NOT EXISTS solea_demo_orders (\n id uuid PRIMARY KEY,\n session_hash text NOT NULL,\n request_id uuid NOT NULL,\n created_at timestamptz NOT NULL DEFAULT now(),\n payload jsonb NOT NULL,\n UNIQUE(session_hash,request_id)\n);\nCREATE INDEX IF NOT EXISTS solea_demo_orders_session ON solea_demo_orders(session_hash,created_at DESC);\nCREATE INDEX IF NOT EXISTS solea_demo_orders_time ON solea_demo_orders(created_at);\n";
let pool,ready;
function getPool(){
 if(!process.env.DATABASE_URL)throw Error('DATABASE_UNAVAILABLE');
 if(!pool)pool=new Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:5000,statement_timeout:5000,allowExitOnIdle:true});
 return pool;
}
async function init(){
 if(!ready)ready=(async()=>{const c=await getPool().connect();try{
 await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(86439781)');await c.query(schema);await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}})().catch(e=>{ready=null;throw e});
 return ready;
}
const publicOrder=r=>({...r.payload,id:r.id,createdAt:r.created_at,status:'confirmado-demo'});
async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Método inválido.'});
 if(req.method==='POST'&&(!req.headers.origin||req.headers.origin!==('https://'+req.headers.host)&&req.headers.origin!==('http://'+req.headers.host)&&!(process.env.NODE_ENV==='test'&&req.headers.origin==='http://localhost')))return res.status(403).json({error:'Origem inválida.'});
 let sid=(req.headers.cookie||'').match(/(?:^|;\s*)solea_demo_session=([^;]+)/)?.[1];
 if(!uuid.test(sid||'')){
 if(req.method==='POST')return res.status(403).json({error:'Abra o checkout novamente.'});
 sid=randomUUID();res.setHeader('Set-Cookie','solea_demo_session='+sid+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800');
 }
 const hash=createHash('sha256').update(sid).digest('hex');
 let order;
 if(req.method==='POST')try{
 if(Number(req.headers['content-length'])>13000||!req.headers['content-type']?.includes('application/json'))throw Error('INVALID');
 order=validate(typeof req.body==='string'?JSON.parse(req.body):req.body);
 }catch{return res.status(400).json({error:'Revise os itens e as opções da simulação.'})}
 try{
 await init();
 if(req.method==='GET'){
 const r=await getPool().query('SELECT id,created_at,payload FROM solea_demo_orders WHERE session_hash=$1 AND created_at>now()-interval \'7 days\' ORDER BY created_at DESC LIMIT 10',[hash]);
 const orders=r.rows.map(publicOrder);return res.status(200).json({orders,stock:inventory(orders)});
 }
 const c=await getPool().connect();try{
 await c.query('BEGIN');
 // Serialize writes across demo sessions: limits and inventory remain atomic.
 await c.query('SELECT pg_advisory_xact_lock(86439782)');
 await c.query("DELETE FROM solea_demo_orders WHERE created_at < now()-interval '7 days'");
 const past=await c.query('SELECT id,created_at,payload,request_id FROM solea_demo_orders WHERE session_hash=$1 ORDER BY created_at DESC LIMIT 10',[hash]);
 const prior=past.rows.find(r=>r.request_id===order.requestId);
 if(prior){await c.query('COMMIT');return res.status(200).json({order:publicOrder(prior)})}
 const total=await c.query("SELECT count(*)::int AS n FROM solea_demo_orders WHERE created_at>now()-interval '1 day'");
 if(past.rows.length>=10||total.rows[0].n>=300){await c.query('ROLLBACK');return res.status(429).json({error:'Limite temporário da demonstração atingido.'})}
 const stock=inventory(past.rows.map(publicOrder));
 if(order.items.some(r=>stock[r.id+':'+r.size]<r.qty)){await c.query('ROLLBACK');return res.status(409).json({error:'Estoque de demonstração insuficiente. Escolha outro tamanho ou quantidade.'})}
 const {requestId,...payload}=order;
 const result=await c.query('INSERT INTO solea_demo_orders(id,session_hash,request_id,payload) VALUES($1,$2,$3,$4::jsonb) RETURNING id,created_at,payload',[randomUUID(),hash,requestId,JSON.stringify(payload)]);
 await c.query('COMMIT');return res.status(201).json({order:publicOrder(result.rows[0])});
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
 }catch{return res.status(503).json({error:'Banco de demonstração indisponível. Tente novamente mais tarde.'})}
}
module.exports=handler;
