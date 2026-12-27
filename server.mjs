import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'

const port = Number(process.env.PORT ?? 4311)
const db = new DatabaseSync(process.env.DB_FILE || new URL('./data.sqlite',import.meta.url))
const page = readFileSync(new URL('./index.html',import.meta.url))
const query = sql => db.prepare(sql)
function check(value,message='Invalid request',status=400){
  if(!value) throw Object.assign(new Error(message),{status})
}
function label(value){
  check(typeof value==='string' && value.trim().length && value.length<=60,'Enter a name up to 60 characters.')
  return value.trim()
}
db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;')
db.exec(`
  CREATE TABLE IF NOT EXISTS deals(
    id INTEGER PRIMARY KEY, company TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
    stage TEXT NOT NULL, owner TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS events(
    id INTEGER PRIMARY KEY, deal INTEGER REFERENCES deals(id),
    stage TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP
  );
  INSERT OR IGNORE INTO deals VALUES
    (1,'Atlas Interiors',95000,'Enquiry','Ali'),(2,'Olive Studio',140000,'Proposal','Sara'),
    (3,'River Books',75000,'Won','Ali'),(4,'Forma Labs',210000,'Enquiry','Sara');
`)
function snapshot(){
  return {
    deals:query('SELECT * FROM deals ORDER BY id DESC').all(),
    history:query('SELECT events.stage,created,company FROM events JOIN deals ON deals.id=deal ORDER BY events.id DESC LIMIT 15').all()
  }
}
function change({action,id,company,amount,owner,stage}){
  if(action==='create'){
    check(Number.isSafeInteger(amount) && amount>0 && amount<=999999999,'Check deal value.')
    stage='Enquiry'
    id=query('INSERT INTO deals(company,amount,stage,owner) VALUES(?,?,?,?)')
      .run(label(company),amount,stage,label(owner)).lastInsertRowid
  }else{
    check(action==='move' && Number.isInteger(id) && ['Enquiry','Proposal','Won','Lost'].includes(stage))
    check(query('UPDATE deals SET stage=? WHERE id=? AND stage<>?').run(stage,id,stage).changes,'Refresh this deal.',409)
  }
  query('INSERT INTO events(deal,stage) VALUES(?,?)').run(id,stage)
}

export const server = createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  try {
    const host='127.0.0.1:'+server.address().port
    check(req.headers.host===host, 'Use the printed local URL.',403)
    if(req.url==='/' && req.method==='GET'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end(page)
    }
    res.setHeader('Content-Type','application/json')
    check(req.url==='/api','Unknown route',404)
    if(req.method==='POST'){
      check(!req.headers.origin || req.headers.origin==='http://'+host,'Invalid origin',403)
      check(req.headers['content-type']==='application/json','Expected JSON',415)
      let raw=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        raw+=chunk
        check(raw.length<=8192,'Request too large',413)
      }
      let body
      try { body=JSON.parse(raw) } catch { check(false) }
      check(body && typeof body==='object')
      db.exec('BEGIN IMMEDIATE')
      try {
        change(body)
        db.exec('COMMIT')
      } catch(error){
        db.exec('ROLLBACK')
        throw error
      }
    } else check(req.method==='GET','Unsupported method',405)
    res.end(JSON.stringify(snapshot()))
  } catch(error){
    res.statusCode=error.status || 500
    res.end(JSON.stringify({error:error.status?error.message:'Database unavailable'}))
  }
})
server.listen(port,'127.0.0.1')
await once(server,'listening')
console.log('http://127.0.0.1:'+server.address().port)
server.on('close',()=>db.close())
